"use strict";
const { app, BrowserWindow, Tray, Menu, clipboard, globalShortcut, ipcMain, nativeImage, screen } = require("electron");
const fs = require("fs");
const path = require("path");
const { isItem, parseItem } = require("./item");
const { judge } = require("./judge");
const { DEFAULT_PROFILE } = require("./build");

const GAME = "Path of Exile 2";
const SELF_TEST = process.argv.includes("--self-test");
const win = process.platform === "win32" ? require("./win") : null;

// Всё хранится рядом с программой, чтобы папку можно было просто перенести.
const home = app.isPackaged ? path.dirname(process.execPath) : path.join(__dirname, "..");
if (app.isPackaged) app.setPath("userData", path.join(home, "data"));
const profilePath = path.join(home, "profile.json");

const LIMITS = { level: [1, 100], str: [0, 2000], dex: [0, 2000], int: [0, 2000], fire: [-200, 90], cold: [-200, 90], lightning: [-200, 90], chaos: [-200, 90] };
const HOTKEYS = Array.from({ length: 12 }, (_, i) => `F${i + 1}`);

function cleanProfile(raw) {
  const out = { ...DEFAULT_PROFILE };
  for (const [key, [min, max]] of Object.entries(LIMITS)) {
    const v = raw && raw[key];
    if (Number.isFinite(v)) out[key] = Math.max(min, Math.min(max, Math.round(v)));
  }
  if (raw && HOTKEYS.includes(raw.hotkey)) out.hotkey = raw.hotkey;
  return out;
}
function loadProfile() {
  try { return cleanProfile(JSON.parse(fs.readFileSync(profilePath, "utf8"))); }
  catch { return { ...DEFAULT_PROFILE }; }
}

let profile = loadProfile();
let overlay, settings, tray;
let armed = false, busy = false, shownAt = null, hotkeyFailed = false;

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
  settings = new BrowserWindow({ width: 460, height: 720, title: "Мой персонаж", autoHideMenuBar: true, backgroundColor: "#14171c", webPreferences });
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
  try { show(judge(parseItem(text), profile)); }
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
ipcMain.handle("profile", () => ({ profile, hotkeys: HOTKEYS }));
ipcMain.handle("save", (_, raw) => {
  disarm();
  hotkeyFailed = false;
  profile = cleanProfile(raw);
  try { fs.writeFileSync(profilePath, JSON.stringify(profile, null, 2)); return { ok: true, profile }; }
  catch (e) { return { ok: false, error: e.code || "ошибка записи" }; }
});

async function selfTest() {
  const { chestRu } = require("./sample");
  const result = judge(parseItem(chestRu), profile);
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
    openSettings();
    if (win) setInterval(watchGame, 150);
  });
}
