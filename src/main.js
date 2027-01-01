"use strict";
const { app, BrowserWindow, utilityProcess, Tray, Menu, clipboard, globalShortcut, dialog, ipcMain, nativeImage, screen } = require("electron");
const fs = require("fs");
const path = require("path");
const { parseItem } = require("./item");
const { judge, inspect, sameItem } = require("./judge");
const { PLACES, PAIR, mergeWorn, mark, unmark, swap, cleanMarks, active } = require("./wear");
const { remember, clean, rank } = require("./seen");
const { createExact, findEngine, gain } = require("./exact");
const { toEnglish } = require("./english");
const { isFlask, charmHint } = require("./flasks");
const { copyItem, ERRORS } = require("./copy");
const { parseBuild, listBuilds, buildFolders, savePath, pickBuild } = require("./pob");
const { options, variants, potential } = require("./potential");
const { adviseTree } = require("./tree");
const { roomPlan, bestFind } = require("./room");
const { candidates, search, HOLD } = require("./optimizer");
const GEMS = require("./data/gems.json"), UNIQUES = require("./data/uniques.json");
const { FOCUS, COMFORT, DEFAULT_PROFILE, STAGES, ready } = require("./build");

const GAME = "Path of Exile 2";
const SELF_TEST = process.argv.includes("--self-test");
const win = process.platform === "win32" ? require("./win") : null;

// Всё хранится рядом с программой, чтобы папку можно было просто перенести.
const home = app.isPackaged ? path.dirname(process.execPath) : path.join(__dirname, "..");
if (app.isPackaged) app.setPath("userData", path.join(home, "data"));
const profilePath = path.join(home, "profile.json");
const seenPath = path.join(home, "seen.json");
const marksPath = path.join(home, "worn.json");

const ELEMENTS = ["fire", "cold", "lightning"];
const LIMITS = { level: [1, 100], str: [0, 2000], dex: [0, 2000], int: [0, 2000], fire: [-200, 90], cold: [-200, 90], lightning: [-200, 90], chaos: [-200, 90] };
// F1 и F8 заняты самой игрой: показатели и снимок экрана.
const HOTKEYS = Array.from({ length: 12 }, (_, i) => `F${i + 1}`).filter((k) => k !== "F1" && k !== "F8");

function cleanProfile(raw) {
  const out = { ...DEFAULT_PROFILE };
  for (const [key, [min, max]] of Object.entries(LIMITS)) {
    const v = raw && raw[key];
    if (Number.isFinite(v)) out[key] = Math.max(min, Math.min(max, Math.round(v)));
  }
  // Каждой клавише своё действие: при совпадении поздняя уходит на свободную.
  const used = [];
  for (const id of ["hotkey", "wearKey", "viewKey"]) {
    if (raw && HOTKEYS.includes(raw[id])) out[id] = raw[id];
    if (used.includes(out[id])) out[id] = HOTKEYS.find((k) => !used.includes(k) && k !== DEFAULT_PROFILE.viewKey);
    used.push(out[id]);
  }
  out.stage = STAGES[raw?.stage] ? raw.stage : DEFAULT_PROFILE.stage;
  out.brief = raw?.brief === true;
  out.focus = FOCUS[raw?.focus] ? raw.focus : DEFAULT_PROFILE.focus;
  // Вид карточки и строгость советов.
  for (const [key, [lo, hi]] of Object.entries({ scale: [80, 160], opacity: [60, 100], min: [1, 10], risk: [3, 50] })) if (Number.isFinite(raw?.[key])) out[key] = Math.max(lo, Math.min(hi, Math.round(raw[key])));
  out.keep = Array.isArray(raw?.keep) ? COMFORT.map((c) => c.id).filter((id) => raw.keep.includes(id)) : DEFAULT_PROFILE.keep;
  // Подбор комплекта: какие места не менять и чего не терять.
  out.pins = Array.isArray(raw?.pins) ? Object.values(PLACES).flat().filter((p) => raw.pins.includes(p)) : [];
  out.hold = Object.keys(HOLD).filter((id) => Array.isArray(raw?.hold) && raw.hold.includes(id));
  out.skill = typeof raw?.skill === "string" ? raw.skill.slice(0, 80) : "";
  out.saveUnknown = raw?.saveUnknown === true;
  // Профиль старой версии даты не знает: другие цифры считаем непроверенными.
  const untouched = Object.keys(LIMITS).every((k) => out[k] === DEFAULT_PROFILE[k]);
  out.numbersAt = Number.isFinite(raw?.numbersAt) ? raw.numbersAt : untouched ? DEFAULT_PROFILE.numbersAt : 0;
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
let marks = {};
try { marks = cleanMarks(JSON.parse(fs.readFileSync(marksPath, "utf8"))); } catch { /* ещё ничего не отмечено */ }
let seen = [], latest = null;
try { seen = clean(JSON.parse(fs.readFileSync(seenPath, "utf8"))); } catch { /* ещё ничего не смотрели */ }
function setSeen(next) {
  seen = next;
  try { fs.writeFileSync(seenPath, JSON.stringify(seen)); } catch (e) { console.error(e); }
  pushCharacter();
}
let overlay, settings, tray;
let armed = [], busy = false, shownAt = null, last = null;
const failed = new Set();

// --- Персонаж из Path of Building ---
function folders() {
  const root = path.join(home, ".."), pob = path.join(app.getPath("documents"), "Path of Building (PoE2)");
  return [...new Set([profile.pobFolder, path.join(root, "Builds"), path.join(pob, "Builds"), ...savePath(pob), ...(app.isPackaged ? buildFolders(root) : [])].filter(Boolean))];
}
const parsed = new Map();
let build = null, emptyBuild = "", foreignBuild = "", builds = [], lastState = "";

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
  // Повторный импорт PoB мог сохранить рядом под почти тем же именем: берём свежий файл того же персонажа.
  const pinned = found.find((b) => b.file === profile.pobFile);
  const chosen = pinned && found.find((b) => b === pinned || (path.dirname(b.file) === path.dirname(pinned.file) && b.name.trim() === pinned.name.trim() && readBuild(b)?.worn.length));
  builds = found.slice(0, 30);
  if (chosen && !builds.includes(chosen)) builds.push(chosen); // выбранный руками не теряем
  // Без выбора берём свежего импортированного персонажа, а не чужой гайд.
  const next = pickBuild(builds, readBuild, chosen?.file);
  // Пока PoB дописывает выбранный файл, держим прежние данные.
  if (next.build || next.empty || !chosen) {
    build = next.build; emptyBuild = next.empty; foreignBuild = next.foreign;
    // Закрепляем найденного персонажа, чтобы новый файл его не подменил.
    if (build && !chosen) { profile.pobFile = build.file; store(); }
  }
  // Без персонажа и так работают вписанные цифры. Когда он появится, возьмём его данные.
  if (!build && profile.manual) { profile.manual = false; store(); }
  const state = JSON.stringify([emptyBuild, foreignBuild, build?.file, build?.time, builds.map((b) => b.file)]);
  if (state !== lastState) { lastState = state; pushCharacter(); }
}
function current() {
  const out = { ...profile };
  if (build && !profile.manual) {
    // Движок уже посчитал персонажа со всеми отметками. Пока он считает, прикидываем сами.
    const e = exact.state().base;
    if (e?.FireResistTotal != null) {
      return { ...out, life: e.Life, mana: e.Mana, level: build.level ?? out.level, str: e.Str, dex: e.Dex, int: e.Int, fire: e.FireResistTotal, cold: e.ColdResistTotal, lightning: e.LightningResistTotal, chaos: e.ChaosResistTotal };
    }
    Object.assign(out, { life: build.life, mana: build.mana });
    for (const key of Object.keys(LIMITS)) if (build[key] !== null) out[key] = build[key];
    // PoB сам ставит штраф −60%, а в шестой главе он ещё −50%.
    for (const key of ELEMENTS) if (build[key] !== null) out[key] += STAGES[profile.stage].penalty - build.penalty;
    // В файле цифры со старой вещью, а на персонаже уже отмеченная.
    for (const [place, m] of active(marks, build.worn)) Object.assign(out, swap(gear(out), build.worn.find((w) => w.place === place), m.item));
  }
  return out;
}
// Совет не точнее данных, поэтому карточка и окно всегда говорят, откуда они и насколько свежие.
const STALE = 3 * 24 * 3600e3;
function freshness() {
  const fromBuild = build && !profile.manual;
  const time = fromBuild ? build.time : profile.numbersAt;
  const day = time && new Date(time).toLocaleDateString("ru", { day: "numeric", month: "long" });
  const old = !time || Date.now() - time > STALE;
  const what = fromBuild ? `Персонаж из Path of Building от ${day}` : day ? `Цифры вписаны вручную ${day}` : "Цифры персонажа не сверены с игрой";
  return { old, text: old && time ? `${what}. Могли устареть, сверь с игрой` : what };
}
const gear = ({ fire, cold, lightning, chaos, str, dex, int }) => ({ fire, cold, lightning, chaos, str, dex, int }); // что меняют вещи

// Урон своего лука в файле PoB не записан: помним его с последней проверки в игре.
const worn = () => mergeWorn(build?.worn || [], marks).map((w) =>
  w.slot === "bow" && !w.props.aps && profile.bow?.name === w.name ? { ...w, props: { ...w.props, phys: profile.bow.phys, ele: profile.bow.ele, aps: profile.bow.aps } } : w);
// Имена в билде английские. Если вещь уже смотрели в игре, показываем её русское имя.
// Русские названия уникальных вещей и камней известны заранее.
const gem = (name) => GEMS[name] || name;
const named = (list) => list.map((w) => ({ ...w, pobName: w.pobName || w.name, name: seen.find((s) => sameItem(s.item, w))?.item.name || (w.rarity === "unique" && UNIQUES[w.pobName || w.name]) || w.name }));

// Какой билд стоит за советом. Своих важностей у этапа может не быть, и об этом говорим прямо.
function guide() {
  const { name, title, author } = STAGES[profile.stage];
  return { stage: name, title, author, skill: gem(exact.state().skill || ""), borrowed: !ready(profile.stage), focus: FOCUS[profile.focus].name };
}
// Билд знает всё надетое, поэтому место без вещи в нём действительно свободно.
const known = () => (build ? { unread: build.unread.filter((p) => !marks[p]), charms: exact.state().base?.CharmLimit } : false);
const pending = (item) => { if (isFlask(item.slot)) return false; const s = exact.state(); return s.busy || (s.ready && !exact.get(item)); };
// Пока движок считает, вывода нет: иначе на миг показался бы один совет, а потом другой.
function judged(list, p = current()) {
  return rank(list, p, named(worn()), known(), exact.get).map((r) => (pending(list.find((s) => s.id === r.id).item) ? { ...r, advice: { label: "Считаю…", why: "сравниваю урон и живучесть", tone: "unknown" }, waiting: true } : r));
}
// Долгие вопросы движку: что слабее всего. Нужны только открытому окну.
function askMore(p) {
  if (!settings || !exact.settled()) return;
  const focus = profile.focus;
  exact.askRoom(roomPlan(worn(), p), (plan, each) => bestFind(plan, each, focus), focus);
}
// Комплекты ищем, только когда открыта их вкладка: это несколько секунд работы процессора.
function askSets() {
  if (!exact.settled()) return;
  const { keep, hold, pins, risk } = profile, { list, skipped, early } = candidates(judged(seen), pins);
  // Записи могут пропасть, пока идёт подбор, поэтому вещи берём сейчас.
  const items = new Map(list.map((x) => [x.id, seen.find((s) => s.id === x.id).item]));
  exact.askSets(JSON.stringify([list.map((x) => [x.id, x.place]), skipped, early, keep, hold, pins, risk]), { start: () => search(list, { keep, hold, risk }), item: (id) => items.get(id) }, { skipped, early });
}
function setsShown() {
  const r = exact.sets();
  return r?.list?.some((x) => x.items.some((i) => !seen.some((s) => s.id === i.id))) ? null : r;
}
function character() {
  const p = current(), found = judged(seen, p);
  askMore(p);
  const room = (exact.room() || []).map((r) => ({ ...r, gain: gain(r, profile.focus) })).sort((a, b) => b.gain - a.gain);
  return {
    guide: guide(), charm: charmHint(worn(), p), comforts: COMFORT.map(({ id, name }) => ({ id, name })), room: exact.room() && room, sets: setsShown(), holds: Object.entries(HOLD).map(([id, name]) => ({ id, name })),
    profile, now: p, stages: Object.keys(STAGES).map((id) => ({ id, name: STAGES[id].name })), noGuide: !ready(profile.stage), focuses: Object.keys(FOCUS).map((id) => ({ id, name: FOCUS[id].name })), hotkeys: HOTKEYS, folder: path.join(home, "..", "Builds"),
    fresh: freshness(), emptyBuild, foreignBuild, builds: builds.map(({ file, name }) => ({ file, name })),
    build: build && { file: build.file, name: build.name, time: build.time, className: build.className, imported: build.imported, setTitle: build.setTitle, ...(({ Life, Mana, Spirit }) => ({ life: Life ?? build.life, mana: Mana ?? build.mana, spirit: Spirit ?? build.spirit }))(exact.state().base || {}) },
    worn: inspect(named(worn()), p), marked: active(marks, build?.worn || []).map(([place]) => place), seen: found, latest,
    exact: (({ ready: on, base, detail, busy, skill, skills, problem }) => ({ on, damage: base?.CombinedDPS ?? null, busy, skill, skills, problem, skillName: gem(skill), names: Object.fromEntries((skills || []).map((s) => [s, gem(s)])),
      detail: detail && { ...detail, effects: Array.isArray(detail.effects) ? detail.effects.map((e) => ({ ...e, name: gem(e.name) })) : [], parts: Array.isArray(detail.parts) ? detail.parts : [] } }))(exact.state()), evade: exact.state().base?.EvadeChance ?? null, tree: adviseTree(exact.tree(), profile.focus, p.level),
  };
}
const pushCharacter = () => {
  updateExact();
  if (settings) settings.webContents.send("character", character());
};

// --- Точный расчёт движком Path of Building ---
const exact = createExact({
  spawn: () => utilityProcess.fork(path.join(__dirname, "engine-worker.js"), [], { serviceName: "Расчёт билда" }),
  log: (entry) => journal(entry),
  changed: (item) => {
    if (settings) settings.webContents.send("character", character());
    // Карточка ещё на экране: дописываем в неё точные числа.
    if (shownAt && last?.source && (!item || item === last.source)) draw(last.source);
  },
});
let engine = null, engineAt = 0;
function updateExact() {
  if (!build || profile.manual) return exact.update(null);
  // Ищем PoB не чаще раза в минуту: его могли поставить, пока окно открыто.
  if (!engine && Date.now() - engineAt > 60e3) { engineAt = Date.now(); engine = findEngine(engineFolders()); }
  const { file, time } = build, put = {};
  for (const [place, m] of active(marks, build.worn)) {
    if (isFlask(m.item.slot)) continue;
    put[place] = toEnglish(m.item);
    if (!put[place]) return exact.update(null);
  }
  exact.update(engine, { file, time, penalty: STAGES[profile.stage].penalty, worn: put, skills: [profile.skill, STAGES[profile.stage].skill].filter(Boolean), read: () => fs.readFileSync(file, "utf8") }, seen.map((s) => s.item).filter((i) => !isFlask(i.slot)));
}
function engineFolders() {
  if (process.env.POB_ENGINE) return [process.env.POB_ENGINE];
  const inside = (dir) => { try { return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => path.join(dir, e.name)); } catch { return []; } };
  return [...inside(path.join(home, "..")), ...inside(app.getPath("appData")).filter((d) => /Path of Building/i.test(d)),
    ...[process.env.ProgramFiles, process.env["ProgramFiles(x86)"]].filter(Boolean).flatMap(inside).filter((d) => /Path of Building/i.test(d))];
}
function setMarks(next, numbers) {
  marks = next;
  if (numbers) { profile = cleanProfile({ ...profile, ...numbers }); store(); }
  saveText("worn.json", JSON.stringify(marks));
  pushCharacter();
}
// Отмечаем вещь надетой. Цифры, вписанные руками, меняем только если знаем, какую вещь она сменила.
// Место берём то же, что показала карточка: быстрая оценка и точный расчёт могут назвать разные кольца.
function wear(item, place = null) {
  // Точный расчёт хранится у той записи, которую считали, а F5 читает вещь заново.
  item = seen.find((s) => sameItem(s.item, item))?.item || item;
  if (item.slot === "jewel" && !worn().some((w) => sameItem(w, item))) {
    const r = rank([{ id: 1, item }], current(), named(worn()), known(), exact.get)[0];
    if (!r?.compare?.exact && !r?.noSocket) return { why: "Сначала нажми " + profile.hotkey + " на этом самоцвете и дождись расчёта, тогда я пойму, в каком он гнезде" };
    if (r.noSocket || r.compare.points) return { why: "В Path of Building нет открытого гнезда под него. Импортируй персонажа ещё раз, и я его увижу" };
    place ||= r.compare.place;
  }
  const now = worn(), busyBoth = (PLACES[item.slot] || []).every((p) => now.some((w) => w.place === p));
  const shown = busyBoth && !place ? rank([{ id: 1, item }], current(), now, known(), exact.get)[0]?.compare?.place : null;
  const r = mark(marks, item, build?.worn || [], current(), place || shown);
  journal({ worn: r ? r.place : "уже отмечена", both: r?.both ? true : undefined });
  if (!r) return false;
  const byHand = !build || profile.manual;
  setMarks(r.marks, byHand && r.old ? swap(gear(profile), r.old, item) : null);
  return r;
}
function unwear(place) {
  const r = unmark(marks, place);
  if (!r) return;
  // Цифры возвращаем, только если при отметке их меняли.
  setMarks(r.marks, (!build || profile.manual) && r.old ? swap(gear(profile), r.item, r.old) : null);
}
function store() {
  try { fs.writeFileSync(profilePath, JSON.stringify(profile, null, 2)); return { ok: true }; }
  catch (e) { return { ok: false, error: e.code || "ошибка записи" }; }
}

const webPreferences = { preload: path.join(__dirname, "preload.js"), contextIsolation: true, sandbox: true };

function createOverlay() {
  overlay = new BrowserWindow({
    width: 440, height: 300, show: false, frame: false, transparent: true, resizable: false,
    focusable: false, skipTaskbar: true, hasShadow: false, webPreferences,
  });
  overlay.setAlwaysOnTop(true, "screen-saver");
  overlay.setIgnoreMouseEvents(true);
  overlay.loadFile(path.join(__dirname, "overlay.html"));
}

function openSettings() {
  if (settings) return settings.focus();
  settings = new BrowserWindow({ width: Math.min(1280, screen.getPrimaryDisplay().workArea.width), height: Math.min(860, screen.getPrimaryDisplay().workArea.height), minWidth: 560, minHeight: 480, title: "Мой персонаж", autoHideMenuBar: true, backgroundColor: "#131519", webPreferences });
  settings.loadFile(path.join(__dirname, "settings.html"));
  settings.on("closed", () => { settings = null; });
}

function show(result, at) {
  last = result;
  shownAt = at || screen.getCursorScreenPoint();
  send();
}
const send = () => overlay.webContents.send("result", { ...last, source: undefined, guide: guide(), viewKey: profile.viewKey, brief: profile.brief, scale: profile.scale, opacity: profile.opacity });
function hide() {
  shownAt = null;
  if (overlay.isVisible()) overlay.hide();
}

// Подсказка игры шириной до 700 точек и рисуется рядом с курсором.
// Окно встаёт к дальнему краю экрана, чтобы её не закрывать.
function place(width, height) {
  if (!shownAt) return;
  const area = screen.getDisplayNearestPoint(shownAt).workArea;
  const w = Math.min(width, area.width - 24), h = Math.min(height, area.height);
  const onRight = shownAt.x > area.x + area.width / 2;
  const x = onRight ? area.x + 12 : area.x + area.width - w - 12;
  const y = shownAt.y - h / 2;
  const clamp = (v, lo, hi) => Math.round(Math.max(lo, Math.min(hi, v)));
  overlay.setBounds({ x: clamp(x, area.x, area.x + area.width - w), y: clamp(y, area.y, area.y + area.height - h), width: w, height: h });
  overlay.showInactive();
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Одно нажатие игрока: одно Ctrl+C и одно чтение буфера. Обе клавиши берут вещь под курсором заново,
// поэтому отметить прошлую вещь вместо этой нельзя.
async function copyUnderCursor(key) {
  const r = await copyItem({ active: gameActive, press: win.pressCopy, stamp: win.clipboardStamp, hasText: win.clipboardHasText, read: () => clipboard.readText(), sleep });
  journal({ key, reason: r.reason, ...r.log });
  // Посторонний текст на диск не попадает, нераспознанная вещь только с разрешения.
  if (r.reason === "item" || (r.reason === "unknown" && profile.saveUnknown)) saveText("last-item.txt", r.text);
  return r;
}
const onKey = (use, key) => async () => {
  if (busy) return;
  busy = true;
  try {
    const r = await copyUnderCursor(key);
    if (r.reason === "away") return hide();
    if (r.reason !== "item") return show({ error: ERRORS[r.reason] });
    try { use(parseItem(r.text)); }
    catch (e) { journal({ error: String(e.stack || e) }); show({ error: "Не смог разобрать эту вещь. Её текст лежит в last-item.txt рядом с программой" }); }
  } finally { busy = false; }
};
const gameActive = () => win.activeTitle() === GAME;
function saveText(name, text) {
  try { fs.writeFileSync(path.join(home, name), text); } catch (e) { console.error(e); }
}
// Журнал нажатий без содержимого буфера, хранит последние 200 строк.
const history = [];
function journal(entry) {
  history.push(`${new Date().toISOString()} ${app.getVersion()} ${JSON.stringify(entry)}`);
  saveText("log.txt", `${history.slice(-200).join("\n")}\n`);
}
function judgeItem(item) {
  const result = judge(item, current(), named(worn()));
  if (item?.slot === "bow" && item.props.aps && result.compare?.text === "Это сейчас на тебе") {
    const { phys = 0, ele = 0, aps } = item.props;
    profile.bow = { name: (worn().find((w) => sameItem(w, item)) || item).name, phys, ele, aps };
    store();
  }
  if (!result.error) {
    const next = remember(seen, item);
    const id = next[next.length - 1].id;
    if (rank([next[next.length - 1]], current(), worn()).length) latest = id;
    setSeen(next); // надетую тоже помним: по ней узнаём русское имя
  }
  if (result.error) return show(result);
  shownAt = screen.getCursorScreenPoint();
  draw(item);
}
// Карточка вещи из списка просмотренных. Когда готов точный расчёт, рисуем её ещё раз.
function draw(item) {
  const found = judged(seen).find((x) => seen.find((s) => s.id === x.id)?.item === item);
  const result = found ? { ...found, wearKey: profile.wearKey, fresh: freshness() } : judge(item, current(), named(worn()));
  const place = result.compare?.place || worn().find((w) => sameItem(w, item))?.place;
  show({ ...result, potential: result.error ? null : upgrade(item, result, place), source: item }, shownAt);
}
// Строка о том, стоит ли вкладываться. Точные числа приходят чуть позже и обновляют карточку.
function upgrade(item, r, place) {
  const p = current(), o = options(item, p), sure = exact.get(item);
  const jewel = item.slot === "jewel";
  if ((jewel || (o && !o.stop)) && place && sure?.exact && !sure.missed.length) {
    const list = variants(item, o);
    if (list) exact.askUpgrade(item, place, list, jewel ? item.mods.length : 0);
  }
  return potential(item, r, p, exact.upgrade(item));
}
function upgradeFor(id) {
  const s = seen.find((x) => x.id === id), r = s && rank(seen, current(), named(worn()), known(), exact.get).find((x) => x.id === id);
  return r ? upgrade(s.item, r, r.compare?.place) : null;
}
// Меняет вид уже показанной карточки. Игру и буфер не трогает.
function toggleView() {
  if (!shownAt || busy) return;
  profile.brief = !profile.brief;
  store();
  pushCharacter();
  send();
}
function wearItem(item) {
  const result = judge(item, current(), named(worn()));
  if (result.error) return show(result);
  const before = named(worn()), done = wear(item);
  if (done?.why) return show({ error: done.why });
  // Имя снятой вещи русское, если её уже видели в игре.
  const gone = done && !done.both && before.find((w) => w.place === done.place);
  show({ ...judge(item, current(), named(worn())), wearKey: profile.wearKey, worn: done ? "new" : "already", both: done?.both?.name, instead: gone?.name,
    left: done && PAIR[done.place] && named(worn()).find((w) => w.place === PAIR[done.place])?.name });
}

function disarm() {
  armed.forEach((k) => globalShortcut.unregister(k));
  armed = [];
}
function arm() {
  for (const [key, run] of [[profile.hotkey, onKey(judgeItem, profile.hotkey)], [profile.wearKey, onKey(wearItem, profile.wearKey)], [profile.viewKey, toggleView]]) {
    if (armed.includes(key) || failed.has(key)) continue;
    if (globalShortcut.register(key, run)) { armed.push(key); continue; }
    failed.add(key);
    tray.displayBalloon({ title: "Клавиша занята", content: `${key} уже использует другая программа. Выбери другую в настройках.` });
  }
}
function watchGame() {
  const active = gameActive();
  if (active) arm();
  if (!active) { if (armed.length) disarm(); if (shownAt) hide(); }
  if (shownAt) {
    const p = screen.getCursorScreenPoint();
    if (Math.hypot(p.x - shownAt.x, p.y - shownAt.y) > 40) hide();
  }
}

// Всё, что окно делает само, без нажатий. Полный обход папок дорогой, поэтому он редкий,
// а за выбранным файлом следим по времени изменения.
let scannedAt = 0;
function checkBuild() {
  let time = 0;
  try { time = build && fs.statSync(build.file).mtimeMs; } catch { /* файл убрали: обойдём папки */ }
  if (build && time === build.time && Date.now() - scannedAt < 60e3) return;
  if (!build && Date.now() - scannedAt < 10e3) return;
  scannedAt = Date.now();
  refreshBuild();
}
function watch() {
  setInterval(checkBuild, 3000);
  if (!win) return;
  // Часто смотрим, только пока карточка на экране: её надо убрать, когда курсор ушёл с вещи.
  const step = () => { watchGame(); setTimeout(step, shownAt ? 150 : 500); };
  step();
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

ipcMain.on("size", (_, s) => { if (Number.isFinite(s?.w) && Number.isFinite(s?.h)) place(Math.ceil(s.w), Math.ceil(s.h)); });
ipcMain.handle("character", () => character());
ipcMain.handle("save", (_, raw) => {
  disarm();
  failed.clear();
  // Сохранил цифры, значит сверил их.
  const checked = raw && Object.keys(LIMITS).some((k) => k in raw) ? { numbersAt: Date.now() } : null;
  const before = profile.stage;
  profile = cleanProfile({ ...profile, ...raw, ...checked });
  // После кампании игра снимает ещё 10% стихий. Вписанные руками цифры сдвигаем, билд из PoB сдвигает current().
  if (profile.stage !== before && !checked) for (const key of ELEMENTS) profile[key] += STAGES[profile.stage].penalty - STAGES[before].penalty;
  const r = store();
  refreshBuild();
  pushCharacter();
  return r;
});
ipcMain.handle("wear", (_, id, place) => { const s = seen.find((x) => x.id === id); if (s) wear(s.item, place); });
// Отметили кольцо не на той руке: снимаем отметку и ставим на другую.
ipcMain.handle("switchRing", (_, place) => {
  const item = marks[place]?.item, to = PAIR[place];
  if (!item || !to) return;
  unwear(place);
  wear(item, to);
});
ipcMain.handle("upgrade", (_, id) => upgradeFor(id));
ipcMain.handle("sets", () => askSets());
ipcMain.handle("tree", () => exact.askTree());
ipcMain.handle("unwear", (_, place) => unwear(place));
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
  const { chestRu, bowEn } = require("./sample");
  // С настоящим файлом PoB проверяем весь путь: поиск, чтение, сравнение.
  const sample = process.env.SELF_TEST_POB;
  if (sample) { profile = cleanProfile({ pobFolder: path.dirname(sample), pobFile: sample }); refreshBuild(); }
  const result = judge(parseItem(chestRu), current(), worn());
  if (sample && result.compare?.verdict !== "better") throw new Error("Сравнение с PoB не сработало");
  // Настоящий движок Path of Building: запуск, персонаж и замена лука.
  if (process.env.POB_ENGINE) {
    // Строку о пробивании выпущенный Path of Building сам не понимает, см. engine.lua.
    const quiver = parseItem("Item Class: Quivers\nRarity: Rare\nTest\nBroadhead Quiver\n--------\nItem Level: 70\n--------\n+100% Surpassing chance to Pierce a target");
    const item = parseItem(bowEn), from = Date.now();
    setSeen([{ id: 1, time: from, item }, { id: 2, time: from, item: quiver }]);
    while (!(exact.get(item) && exact.get(quiver)) && !exact.state().problem && Date.now() - from < 90e3) await sleep(50);
    const r = exact.get(item);
    console.log("ENGINE", JSON.stringify({ ms: Date.now() - from, state: exact.state(), r }));
    if (!r?.exact || r.missed.length || !(r.places[0].damage > 0)) throw new Error("Точный расчёт не сработал");
    if (!exact.get(quiver) || exact.get(quiver).error || exact.get(quiver).missed.length) throw new Error("Пробивание не понято");
  }
  if (win) {
    win.activeTitle();
    // Настоящий буфер Windows: пишем вещь с задержкой, как игра, и читаем тем же кодом.
    const press = () => { clipboard.clear(); setTimeout(() => clipboard.writeText(chestRu).catch(console.error), 200); };
    const r = await copyItem({ active: () => true, press, stamp: win.clipboardStamp, hasText: win.clipboardHasText, read: () => clipboard.readText(), sleep });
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
  // Сколько процессора окно тратит, когда его никто не трогает. Слежение за игрой прячет карточку, поэтому замер в конце.
  if (win) {
    openSettings();
    watch();
    await sleep(4000);
    const before = app.getAppMetrics();
    await sleep(10000);
    console.log("IDLE", JSON.stringify(app.getAppMetrics().map((p) => {
      const was = before.find((b) => b.pid === p.pid);
      return [p.name || p.type, was && `${((p.cpu.cumulativeCPUUsage - was.cpu.cumulativeCPUUsage) * 10).toFixed(1)}%`];
    })));
  }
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
    watch();
  });
}
