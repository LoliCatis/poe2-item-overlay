"use strict";
const { app, BrowserWindow, Tray, Menu, clipboard, globalShortcut, dialog, ipcMain, nativeImage, screen } = require("electron");
const fs = require("fs");
const path = require("path");
const { isItem, parseItem } = require("./item");
const { judge, inspect } = require("./judge");
const { remember, clean, rank } = require("./seen");
const { parseBuild, listBuilds } = require("./pob");
const { DEFAULT_PROFILE } = require("./build");

const GAME = "Path of Exile 2";
const SELF_TEST = process.argv.includes("--self-test");
const win = process.platform === "win32" ? require("./win") : null;

// Всё хранится рядом с программой, чтобы папку можно было просто перенести.
const home = app.isPackaged ? path.dirname(process.execPath) : path.join(__dirname, "..");
if (app.isPackaged) app.setPath("userData", path.join(home, "data"));
const profilePath = path.join(home, "profile.json");
const seenPath = path.join(home, "seen.json");

const LIMITS = { level: [1, 100], str: [0, 2000], dex: [0, 2000], int: [0, 2000], fire: [-200, 90], cold: [-200, 90], lightning: [-200, 90], chaos: [-200, 90] };
const HOTKEYS = Array.from({ length: 12 }, (_, i) => `F${i + 1}`);

function cleanProfile(raw) {
  const out = { ...DEFAULT_PROFILE };
  for (const [key, [min, max]] of Object.entries(LIMITS)) {
    const v = raw && raw[key];
    if (Number.isFinite(v)) out[key] = Math.max(min, Math.min(max, Math.round(v)));
  }
  if (raw && HOTKEYS.includes(raw.hotkey)) out.hotkey = raw.hotkey;
  out.manual = raw?.manual === true;
  for (const key of ["pobFile", "pobFolder"]) out[key] = typeof raw?.[key] === "string" ? raw[key] : "";
  const bow = raw?.bow;
  out.bow = bow && typeof bow.name === "string" && [bow.phys, bow.ele, bow.aps].every(Number.isFinite) ? bow : null;
  return out;
}
function loadProfile() {
  try { return cleanProfile(JSON.parse(fs.readFileSync(profilePath, "utf8"))); }
  catch { return cleanProfile(null); }
}

let profile = loadProfile();
let seen = [], latest = null;
try { seen = clean(JSON.parse(fs.readFileSync(seenPath, "utf8"))); } catch { /* ещё ничего не смотрели */ }
function setSeen(next) {
  seen = next;
  try { fs.writeFileSync(seenPath, JSON.stringify(seen)); } catch (e) { console.error(e); }
  pushCharacter();
}
let overlay, settings, tray;
let armed = false, busy = false, shownAt = null, hotkeyFailed = false;

// --- Персонаж из Path of Building ---
const folders = () => [
  profile.pobFolder, path.join(home, "..", "Builds"),
  path.join(app.getPath("documents"), "Path of Building (PoE2)", "Builds"),
].filter(Boolean);
const parsed = new Map();
let build = null, builds = [], lastState = "";

function readBuild(entry) {
  const key = `${entry.file}|${entry.time}`;
  if (!parsed.has(key)) {
    let b = null;
    try { b = parseBuild(fs.readFileSync(entry.file, "utf8")); } catch (e) { console.error(e); }
    if (!b) return null; // возможно, PoB ещё пишет файл: попробуем в следующий раз
    if (parsed.size > 50) parsed.clear();
    parsed.set(key, { ...b, file: entry.file, name: entry.name, time: entry.time });
  }
  return parsed.get(key);
}
function refreshBuild() {
  const found = listBuilds(folders());
  const chosen = found.find((b) => b.file === profile.pobFile);
  builds = found.slice(0, 30);
  if (chosen && !builds.includes(chosen)) builds.push(chosen); // выбранный руками не теряем
  // Без выбора берём свежего импортированного персонажа, а не чужой гайд.
  const all = chosen ? [] : builds.map(readBuild).filter(Boolean);
  const next = chosen ? readBuild(chosen) : all.find((b) => b.imported) || all[0] || null;
  if (next || !chosen) build = next;
  const state = JSON.stringify([build?.file, build?.time, builds.map((b) => b.file)]);
  if (state !== lastState) { lastState = state; pushCharacter(); }
}
function current() {
  const out = { ...profile };
  if (build && !profile.manual) {
    for (const key of Object.keys(LIMITS)) if (build[key] !== null) out[key] = build[key];
  }
  return out;
}
// Урон своего лука в файле PoB не записан: помним его с последней проверки в игре.
const worn = () => (build?.worn || []).map((w) =>
  w.slot === "bow" && profile.bow?.name === w.name ? { ...w, props: { ...w.props, ...profile.bow } } : w);

function character() {
  const p = current();
  return {
    profile, now: p, hotkeys: HOTKEYS, folder: path.join(home, "..", "Builds"),
    builds: builds.map(({ file, name }) => ({ file, name })),
    build: build && { file: build.file, name: build.name, time: build.time, className: build.className, imported: build.imported, life: build.life, mana: build.mana, spirit: build.spirit, evade: build.evade },
    worn: inspect(build?.worn || [], p), seen: rank(seen, p, worn()), latest,
  };
}
const pushCharacter = () => { if (settings) settings.webContents.send("character", character()); };
function store() {
  try { fs.writeFileSync(profilePath, JSON.stringify(profile, null, 2)); return { ok: true }; }
  catch (e) { return { ok: false, error: e.code || "ошибка записи" }; }
}

const webPreferences = { preload: path.join(__dirname, "preload.js"), contextIsolation: true, sandbox: true };

function createOverlay() {
  overlay = new BrowserWindow({
    width: 400, height: 300, show: false, frame: false, transparent: true, resizable: false,
    focusable: false, skipTaskbar: true, hasShadow: false, webPreferences,
  });
  overlay.setAlwaysOnTop(true, "screen-saver");
  overlay.setIgnoreMouseEvents(true);
  overlay.loadFile(path.join(__dirname, "overlay.html"));
}

function openSettings() {
  if (settings) return settings.focus();
  settings = new BrowserWindow({ width: 960, height: Math.min(770, screen.getPrimaryDisplay().workArea.height), minWidth: 420, title: "Мой персонаж", autoHideMenuBar: true, backgroundColor: "#0f0c0a", webPreferences });
  settings.loadFile(path.join(__dirname, "settings.html"));
  settings.on("closed", () => { settings = null; });
}

function show(result) {
  shownAt = screen.getCursorScreenPoint();
  overlay.webContents.send("result", result);
}
function hide() {
  shownAt = null;
  if (overlay.isVisible()) overlay.hide();
}

// Окно встаёт сбоку от подсказки игры: она рисуется по центру над курсором.
function place(height) {
  if (!shownAt) return;
  const area = screen.getDisplayNearestPoint(shownAt).workArea;
  const w = 400, h = Math.min(height, area.height);
  const gap = Math.round(area.height * 0.3);
  const onRight = shownAt.x > area.x + area.width / 2;
  const x = onRight ? shownAt.x - gap - w : shownAt.x + gap;
  const y = shownAt.y - h / 2;
  const clamp = (v, lo, hi) => Math.round(Math.max(lo, Math.min(hi, v)));
  overlay.setBounds({ x: clamp(x, area.x, area.x + area.width - w), y: clamp(y, area.y, area.y + area.height - h), width: w, height: h });
  overlay.showInactive();
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Одно нажатие игрока: одно Ctrl+C и одно чтение буфера.
async function onHotkey() {
  if (busy) return;
  if (shownAt) return hide();
  busy = true;
  try {
    const before = win.clipboardStamp();
    win.pressCopy();
    for (let i = 0; i < 25 && win.clipboardStamp() === before; i++) await sleep(20);
    if (win.clipboardStamp() === before) return show({ error: "Вещь не скопировалась. Наведи курсор на вещь и нажми ещё раз" });
    await sleep(30);
    judgeClipboard();
  } finally { busy = false; }
}
function judgeClipboard() {
  const text = clipboard.readText();
  if (!isItem(text)) return show({ error: "В буфере не вещь из игры" });
  try {
    const item = parseItem(text);
    const result = judge(item, current(), worn());
    if (item?.slot === "bow" && item.props.aps && result.compare?.text === "Это сейчас на тебе") {
      const { phys = 0, ele = 0, aps } = item.props;
      profile.bow = { name: item.name, phys, ele, aps };
      store();
    }
    if (!result.error) {
      const next = remember(seen, item);
      const id = next[next.length - 1].id;
      result.advice = rank(next, current(), worn()).find((x) => x.id === id)?.advice;
      if (result.advice) { latest = id; setSeen(next); } else pushCharacter();
    }
    show(result);
  }
  catch (e) { console.error(e); show({ error: "Не смог разобрать эту вещь" }); }
}

function disarm() {
  if (armed) globalShortcut.unregister(profile.hotkey);
  armed = false;
}
function watchGame() {
  const active = win.activeTitle() === GAME;
  if (active && !armed && !hotkeyFailed) {
    armed = globalShortcut.register(profile.hotkey, onHotkey);
    if (!armed) {
      hotkeyFailed = true;
      tray.displayBalloon({ title: "Клавиша занята", content: `${profile.hotkey} уже использует другая программа. Выбери другую в настройках.` });
    }
  }
  if (!active) { disarm(); hide(); }
  if (shownAt) {
    const p = screen.getCursorScreenPoint();
    if (Math.hypot(p.x - shownAt.x, p.y - shownAt.y) > 40) hide();
  }
}

function createTray() {
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, "icon.png")));
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: "Мой персонаж и клавиша", click: openSettings },
    { type: "separator" },
    { label: "Выход", click: () => app.quit() },
  ]));
  tray.on("click", openSettings);
  tray.setToolTip("Оценка вещей PoE 2");
}

ipcMain.on("size", (_, h) => { if (Number.isFinite(h)) place(Math.ceil(h)); });
ipcMain.handle("character", () => character());
ipcMain.handle("save", (_, raw) => {
  disarm();
  hotkeyFailed = false;
  profile = cleanProfile({ ...profile, ...raw });
  const r = store();
  refreshBuild();
  pushCharacter();
  return r;
});
ipcMain.handle("forget", (_, id) => setSeen(id === "all" ? [] : seen.filter((s) => s.id !== id)));
ipcMain.handle("folder", async () => {
  const r = await dialog.showOpenDialog(settings, { title: "Папка с билдами Path of Building", properties: ["openDirectory"] });
  if (r.canceled) return;
  profile.pobFolder = r.filePaths[0];
  profile.pobFile = "";
  store();
  refreshBuild();
  pushCharacter();
});

async function selfTest() {
  const { chestRu } = require("./sample");
  // С настоящим файлом PoB проверяем весь путь: поиск, чтение, сравнение.
  const sample = process.env.SELF_TEST_POB;
  if (sample) { profile = cleanProfile({ pobFolder: path.dirname(sample), pobFile: sample }); refreshBuild(); }
  const result = judge(parseItem(chestRu), current(), worn());
  if (sample && result.compare?.verdict !== "better") throw new Error("Сравнение с PoB не сработало");
  if (win) { win.activeTitle(); win.clipboardStamp(); }
  await new Promise((r) => (overlay.webContents.isLoading() ? overlay.webContents.once("did-finish-load", r) : r()));
  show(result);
  await sleep(1500);
  const ok = overlay.isVisible() && overlay.getBounds().height > 150 && result.stats.length === 5;
  const out = process.env.SELF_TEST_PNG;
  if (out) fs.writeFileSync(out, (await overlay.webContents.capturePage()).toPNG());
  console.log(ok ? "SELF-TEST OK" : "SELF-TEST FAIL", JSON.stringify({ grade: result.grade, score: result.score, bounds: overlay.getBounds() }));
  app.exit(ok ? 0 : 1);
}

if (!SELF_TEST && !app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", openSettings);
  app.on("window-all-closed", () => {});
  app.on("will-quit", () => globalShortcut.unregisterAll());
  app.whenReady().then(() => {
    createOverlay();
    if (SELF_TEST) return selfTest().catch((e) => { console.error(e); app.exit(1); });
    createTray();
    refreshBuild();
    openSettings();
    setInterval(refreshBuild, 3000);
    if (win) setInterval(watchGame, 150);
  });
}
