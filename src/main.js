"use strict";
const { app, BrowserWindow, Tray, Menu, clipboard, globalShortcut, dialog, ipcMain, nativeImage, screen } = require("electron");
const fs = require("fs");
const path = require("path");
const { parseItem } = require("./item");
const { judge, inspect } = require("./judge");
const { mergeWorn, mark, swap, cleanMarks, active } = require("./wear");
const { remember, clean, rank } = require("./seen");
const { copyItem, ERRORS } = require("./copy");
const { parseBuild, listBuilds, buildFolders, savePath, pickBuild } = require("./pob");
const { DEFAULT_PROFILE } = require("./build");

const GAME = "Path of Exile 2";
const SELF_TEST = process.argv.includes("--self-test");
const win = process.platform === "win32" ? require("./win") : null;

// Всё хранится рядом с программой, чтобы папку можно было просто перенести.
const home = app.isPackaged ? path.dirname(process.execPath) : path.join(__dirname, "..");
if (app.isPackaged) app.setPath("userData", path.join(home, "data"));
const profilePath = path.join(home, "profile.json");
const seenPath = path.join(home, "seen.json");
const marksPath = path.join(home, "worn.json");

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
let marks = {}, shown = null;
try { marks = cleanMarks(JSON.parse(fs.readFileSync(marksPath, "utf8"))); } catch { /* ещё ничего не отмечено */ }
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
function folders() {
  const root = path.join(home, ".."), pob = path.join(app.getPath("documents"), "Path of Building (PoE2)");
  return [...new Set([profile.pobFolder, path.join(root, "Builds"), path.join(pob, "Builds"), ...savePath(pob), ...(app.isPackaged ? buildFolders(root) : [])].filter(Boolean))];
}
const parsed = new Map();
let build = null, emptyBuild = "", builds = [], lastState = "";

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
  const next = pickBuild(builds, readBuild, chosen?.file);
  // Пока PoB дописывает выбранный файл, держим прежние данные.
  if (next.build || next.empty || !chosen) { build = next.build; emptyBuild = next.empty; }
  // Без персонажа и так работают вписанные цифры. Когда он появится, возьмём его данные.
  if (!build && profile.manual) { profile.manual = false; store(); }
  const state = JSON.stringify([emptyBuild, build?.file, build?.time, builds.map((b) => b.file)]);
  if (state !== lastState) { lastState = state; pushCharacter(); }
}
function current() {
  const out = { ...profile };
  if (build && !profile.manual) {
    for (const key of Object.keys(LIMITS)) if (build[key] !== null) out[key] = build[key];
    // В файле цифры со старой вещью, а на персонаже уже отмеченная.
    for (const [place, m] of active(marks, build.worn)) Object.assign(out, swap(resists(out), build.worn.find((w) => w.place === place), m.item));
  }
  return out;
}
const resists = ({ fire, cold, lightning, chaos }) => ({ fire, cold, lightning, chaos });

// Урон своего лука в файле PoB не записан: помним его с последней проверки в игре.
const worn = () => mergeWorn(build?.worn || [], marks).map((w) =>
  w.slot === "bow" && !w.props.aps && profile.bow?.name === w.name ? { ...w, props: { ...w.props, ...profile.bow } } : w);

function character() {
  const p = current();
  return {
    profile, now: p, hotkeys: HOTKEYS, folder: path.join(home, "..", "Builds"),
    emptyBuild, builds: builds.map(({ file, name }) => ({ file, name })),
    build: build && { file: build.file, name: build.name, time: build.time, className: build.className, imported: build.imported, life: build.life, mana: build.mana, spirit: build.spirit, evade: build.evade },
    worn: inspect(worn(), p), marked: active(marks, build?.worn || []).map(([place]) => place), seen: rank(seen, p, worn()), latest,
  };
}
const pushCharacter = () => { if (settings) settings.webContents.send("character", character()); };
function setMarks(next, numbers) {
  marks = next;
  if (numbers) { profile = cleanProfile({ ...profile, ...numbers }); store(); }
  saveText("worn.json", JSON.stringify(marks));
  pushCharacter();
}
// Отмечаем вещь надетой. Цифры, вписанные руками, меняем только если знаем, какую вещь она сменила.
function wear(item) {
  const r = mark(marks, item, build?.worn || [], current());
  if (!r) return false;
  const byHand = !build || profile.manual;
  setMarks(r.marks, byHand && r.old ? swap(resists(profile), r.old, item) : null);
  return true;
}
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
  shown = null;
  if (overlay.isVisible()) overlay.hide();
}

// Подсказка игры шириной до 700 точек и рисуется рядом с курсором.
// Окно встаёт к дальнему краю экрана, чтобы её не закрывать.
function place(height) {
  if (!shownAt) return;
  const area = screen.getDisplayNearestPoint(shownAt).workArea;
  const w = 400, h = Math.min(height, area.height);
  const onRight = shownAt.x > area.x + area.width / 2;
  const x = onRight ? area.x + 12 : area.x + area.width - w - 12;
  const y = shownAt.y - h / 2;
  const clamp = (v, lo, hi) => Math.round(Math.max(lo, Math.min(hi, v)));
  overlay.setBounds({ x: clamp(x, area.x, area.x + area.width - w), y: clamp(y, area.y, area.y + area.height - h), width: w, height: h });
  overlay.showInactive();
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Одно нажатие игрока: одно Ctrl+C и одно чтение буфера.
async function onHotkey() {
  if (busy) return;
  if (shownAt) return shown ? toggleWorn() : hide();
  busy = true;
  try {
    const r = await copyItem({ press: win.pressCopy, stamp: win.clipboardStamp, hasText: win.clipboardHasText, read: () => clipboard.readText(), sleep });
    journal({ reason: r.reason, ...r.log });
    // Чужой текст из буфера на диск не попадает, только вещи.
    if (r.reason === "item" || r.reason === "unknown") saveText("last-item.txt", r.text);
    if (r.reason !== "item") return show({ error: ERRORS[r.reason] });
    judgeText(r.text);
  } finally { busy = false; }
}
// Второе нажатие на той же вещи: «она на мне», третье отменяет. К игре оно не обращается.
function toggleWorn() {
  if (shown.undo) {
    setMarks(shown.undo.marks, shown.undo.numbers);
    shown.undo = null;
    return show({ ...shown.result, key: profile.hotkey });
  }
  const undo = { marks, numbers: resists(profile) };
  if (!wear(shown.item)) return hide();
  shown.undo = undo;
  const now = judge(shown.item, current(), worn());
  show({ ...now, worn: true, key: profile.hotkey });
}
function saveText(name, text) {
  try { fs.writeFileSync(path.join(home, name), text); } catch (e) { console.error(e); }
}
// Журнал нажатий без содержимого буфера, хранит последние 200 строк.
const history = [];
function journal(entry) {
  history.push(`${new Date().toISOString()} ${app.getVersion()} ${JSON.stringify(entry)}`);
  saveText("log.txt", `${history.slice(-200).join("\n")}\n`);
}
function judgeText(text) {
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
    shown = !result.error && result.compare?.text !== "Это сейчас на тебе" ? { item, result, undo: null } : null;
    show(shown ? { ...result, key: profile.hotkey } : result);
  }
  catch (e) { journal({ error: String(e.stack || e) }); show({ error: "Не смог разобрать эту вещь. Сохранил её текст в last-item.txt рядом с программой" }); }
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
ipcMain.handle("wear", (_, id) => { const s = seen.find((x) => x.id === id); if (s) wear(s.item); });
ipcMain.handle("unwear", (_, place) => { const { [place]: gone, ...rest } = marks; if (gone) setMarks(rest); });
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
  if (win) {
    win.activeTitle();
    // Настоящий буфер Windows: пишем вещь с задержкой, как игра, и читаем тем же кодом.
    const press = () => { clipboard.clear(); setTimeout(() => clipboard.writeText(chestRu).catch(console.error), 200); };
    const r = await copyItem({ press, stamp: win.clipboardStamp, hasText: win.clipboardHasText, read: () => clipboard.readText(), sleep });
    console.log("COPY", JSON.stringify({ reason: r.reason, ...r.log }));
    if (r.reason !== "item") throw new Error("Чтение буфера не сработало");
  }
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
