"use strict";
const { app, net, BrowserWindow, utilityProcess, Tray, Menu, clipboard, globalShortcut, dialog, ipcMain, nativeImage, screen, shell } = require("electron");
const fs = require("fs");
const path = require("path");
const { parseItem, isItem } = require("./item");
const { judge, inspect, sameItem, asksOf } = require("./judge");
const { PLACES, PAIR, mergeWorn, mark, unmark, renew, swap, cleanMarks, active, peakOf, levelled } = require("./wear");
const stock = require("./stock");
const { nextSteps, aboutFind } = require("./next");
const trade = require("./trade");
const { isPage, pageItems } = require("./page");
const { pickBest, hiddenLosses } = require("./pick");
const { own: linesOf, bar } = require("./advice");
const outfit = require("./outfit");
const mixes = require("./mixes"), snaps = require("./snaps");
const basket = require("./basket");
const forge = require("./forge");
const death = require("./death");
const { REASONS, report } = require("./disagree");
const { openCalc } = require("./calc");
const { remember: recall, clean, rank, sameBody, surely, altered: changedIn, reforged, twins, merge, GO, LOSES } = require("./seen");
const { createExact, findEngine, gain, idOf } = require("./exact");
const { toEnglish, russianName } = require("./english");
const { isFlask, charmHint, baseOf } = require("./flasks");
const { copyItem, ERRORS } = require("./copy");
const { parseBuild, listBuilds, buildFolders, savePath, pickBuild } = require("./pob");
const { options, variants, potential, print } = require("./potential");
const { adviseTree } = require("./tree");
const route = require("./route");
const { cleanTalents, activeTalents, treeKey, planView, drawing } = require("./talents");
const fresh = require("./fresh");
const panels = require("./panels");
const { roomPlan, bestFind, worthOf } = require("./room");
const builder = require("./builds");
const { adviseGems } = require("./gems");
const { readLoot, judgeLoot } = require("./loot");
const waystone = require("./waystone");
const { SPOTS, spotOf, cleanPin } = require("./spot");
const { wornView } = require("./worn");
const { goalOf } = require("./goals");
const sync = require("./sync");
const { createLog, findLog, cleanGrown } = require("./gamelog");
const { REWARDS, rewards, cleanTold, forEngine, resistOf } = require("./rewards");
const runes = require("./runes");
const fullplan = require("./upgrade");
const farmer = require("./farmer");
const pricing = require("./market");
const { createLens } = require("./lens");
const { priceList, example: listExample } = require("./lists");
const { appraise, appraiseLoot } = require("./appraise");
const { candidates, search, HOLD } = require("./optimizer");
const GEMS = require("./data/gems.json"), UNIQUES = require("./data/uniques.json");
const aims = require("./aims");
const { wantsOf, guideRows, guideShare, brief, locksOf, cleanLocks } = require("./wants");
const { viewsOf } = require("./views");
const { WISHES, wishOf, seekOf } = require("./wish");
const { slotsOf, colsOf, rankOf, reachOf, isStrong } = require("./slots");
const { sheetOf, afterCampaign, alertsOf, nextOne } = require("./board");
const { COMFORT, DEFAULT_PROFILE, STAGES, GUIDES } = require("./build");

const GAME = "Path of Exile 2";
const SELF_TEST = process.argv.includes("--self-test");
const win = process.platform === "win32" ? require("./win") : null;

// Всё хранится рядом с программой, чтобы папку можно было просто перенести.
// Самопроверка пишет придуманные вещи: у неё своя временная папка, историю и настройки игрока она не трогает.
const folder = app.isPackaged ? path.dirname(process.execPath) : path.join(__dirname, "..");
const home = SELF_TEST ? fs.mkdtempSync(path.join(require("os").tmpdir(), "poe2-item-overlay-test-")) : folder;
if (app.isPackaged || SELF_TEST) app.setPath("userData", path.join(home, "data"));
const profilePath = path.join(home, "profile.json");
const seenPath = path.join(home, "seen.json");
const marksPath = path.join(home, "worn.json");
const marketPath = path.join(home, "market.json"); // последние цены, чтобы после запуска не ждать сеть
const snapsPath = path.join(home, "snaps.json"); // сохранённые сборки
const syncPath = path.join(home, "sync.json"); // слепки импорта, время отметок и сверка с игрой

const ELEMENTS = ["fire", "cold", "lightning"];
const LIMITS = { level: [1, 100], str: [0, 2000], dex: [0, 2000], int: [0, 2000], fire: [-200, 90], cold: [-200, 90], lightning: [-200, 90], chaos: [-200, 90] };
// F1 и F8 заняты самой игрой: показатели и снимок экрана.
const HOTKEYS = Array.from({ length: 12 }, (_, i) => `F${i + 1}`).filter((k) => k !== "F1" && k !== "F8");

const plainObject = (x) => !!x && typeof x === "object" && !Array.isArray(x);
// Настройки советов: у каждого билда свои, см. builds.js.
function cleanPrefs(raw) {
  const out = aims.migrate(raw, { guide: raw?.goal === "farmer" || raw?.target === "farmer" });
  for (const [key, [lo, hi]] of Object.entries({ min: [1, 10], risk: [3, 50] })) out[key] = Number.isFinite(raw?.[key]) ? Math.max(lo, Math.min(hi, Math.round(raw[key]))) : DEFAULT_PROFILE[key];
  out.keep = Array.isArray(raw?.keep) ? COMFORT.map((c) => c.id).filter((id) => raw.keep.includes(id)) : DEFAULT_PROFILE.keep;
  // Подбор комплекта: какие места не менять и чего не терять.
  out.pins = Array.isArray(raw?.pins) ? Object.values(PLACES).flat().filter((p) => raw.pins.includes(p)) : [];
  out.hold = Object.keys(HOLD).filter((id) => Array.isArray(raw?.hold) && raw.hold.includes(id));
  out.skill = typeof raw?.skill === "string" ? raw.skill.slice(0, 80) : "";
  out.mixId = typeof raw?.mixId === "string" && /^m\d+$/.test(raw.mixId) ? raw.mixId : ""; // какой из своих наборов ползунков
  return out;
}
function cleanProfile(raw) {
  const out = { ...DEFAULT_PROFILE, ...cleanPrefs(raw), ...builder.cleanBuilds(raw, cleanPrefs) };
  for (const [key, [min, max]] of Object.entries(LIMITS)) {
    const v = raw && raw[key];
    if (Number.isFinite(v)) out[key] = Math.max(min, Math.min(max, Math.round(v)));
  }
  // Каждой клавише своё действие: при совпадении поздняя уходит на свободную.
  const used = [];
  for (const id of ["hotkey", "wearKey", "viewKey", "haveKey", "listKey"]) {
    if (raw && HOTKEYS.includes(raw[id])) out[id] = raw[id];
    if (used.includes(out[id])) out[id] = HOTKEYS.find((k) => !used.includes(k) && ![DEFAULT_PROFILE.viewKey, DEFAULT_PROFILE.haveKey, DEFAULT_PROFILE.listKey].includes(k));
    used.push(out[id]);
  }
  out.stage = STAGES[raw?.stage] ? raw.stage : DEFAULT_PROFILE.stage;
  out.goal = GUIDES[raw?.goal]?.needs ? raw.goal : "";
  // Новый игрок начинает с того, что у него есть. Кто уже пользовался окном и не выбирал, остаётся на прежнем.
  out.pool = raw ? (raw.pool === "own" ? "own" : "all") : DEFAULT_PROFILE.pool;
  out.full = raw?.full === true;
  // Новый набор у каждого персонажа свой.
  out.drafts = Object.fromEntries(Object.entries(plainObject(raw?.drafts) ? raw.drafts : {}).filter(([, d]) => plainObject(d)).map(([who, d]) => [who, Object.fromEntries(Object.entries(d).filter(([p, id]) => Object.values(PLACES).flat().includes(p) && Number.isInteger(id)))]));
  out.deaths = Object.fromEntries(Object.entries(plainObject(raw?.deaths) ? raw.deaths : {}).map(([who, list]) => [who, death.clean(list)]).filter(([, list]) => list.length));
  // Уровень, который игрок назвал сам: файл билда отстаёт от игры, а менять его нельзя. У каждого персонажа свой.
  out.levels = Object.fromEntries(Object.entries(plainObject(raw?.levels) ? raw.levels : {}).filter(([, n]) => Number.isInteger(n) && n >= 1 && n <= 100));
  out.grown = cleanGrown(raw?.grown);
  out.readLog = raw?.readLog === true; // файл игры: без слова игрока не открываем
  out.logFile = typeof raw?.logFile === "string" ? raw.logFile : "";
  out.wish = typeof raw?.wish === "string" ? raw.wish.slice(0, 30) : ""; // «Хочу больше…»: одна характеристика, пусто значит обычный подбор
  out.locks = cleanLocks(raw?.locks, Object.values(PLACES).flat());
  out.route = route.ROUTES[raw?.route] ? raw.route : "";
  // Вид карточки.
  for (const [key, [lo, hi]] of Object.entries({ scale: [80, 160], opacity: [60, 100], zoom: [80, 150] })) if (Number.isFinite(raw?.[key])) out[key] = Math.max(lo, Math.min(hi, Math.round(raw[key])));
  out.plain = raw?.plain === true;
  out.pin = cleanPin(raw?.pin);
  out.spot = SPOTS[raw?.spot] && (raw.spot !== "fixed" || out.pin) ? raw.spot : DEFAULT_PROFILE.spot;
  // «Обычные» раньше стояли сами, игрок их не выбирал. Большие сильнее и на обмене часто дешевле. Выбор, сделанный уже в новой версии, не трогаем.
  out.runeTier = runes.TIERS[raw?.runeTier] && (raw.runeTier !== "usual" || raw.runeGoals || raw.modes) ? raw.runeTier : "greater";
  out.modes = true; // настройки уже в новом виде: одна цель вместо трёх
  out.runeRare = raw?.runeRare !== false;
  // Вещи, которые игрок скоро сменит: руны в них не тратим. Имя нужно, чтобы на новую вещь отметка не перешла.
  out.runeSkip = Object.fromEntries(Object.entries(raw?.runeSkip || {}).filter(([k, v]) => Object.values(runes.SOCKETED).includes(k) && typeof v === "string").map(([k, v]) => [k, v.slice(0, 120)]));
  out.saveUnknown = raw?.saveUnknown === true;
  out.prices = raw?.prices !== false;
  // Сколько игрок готов отдать за вещь. Ноль: без предела.
  out.budget = Number.isFinite(raw?.budget) ? Math.max(0, Math.min(1e6, Math.round(raw.budget * 10) / 10)) : 0;
  out.money = trade.MONEY[raw?.money] ? raw.money : "exalted";
  // Покупает весь набор заново или по одной вещи, и до какого уровня вещи готов брать.
  out.refit = raw?.refit === "" ? "" : GUIDES[raw?.refit]?.set ? raw.refit : "farmer";
  out.refitAt = Number.isFinite(raw?.refitAt) ? raw.refitAt : Date.now();
  // Предел уровня вещи. Из импорта не берём: он отстаёт от игры. 78 это старший предмет варианта Early, ноль значит любой.
  out.upto = Number.isFinite(raw?.upto) ? Math.max(0, Math.min(100, Math.round(raw.upto))) : 78;
  // Профиль старой версии даты не знает: другие цифры считаем непроверенными.
  const untouched = Object.keys(LIMITS).every((k) => out[k] === DEFAULT_PROFILE[k]);
  out.numbersAt = Number.isFinite(raw?.numbersAt) ? raw.numbersAt : untouched ? DEFAULT_PROFILE.numbersAt : 0;
  out.manual = raw?.manual === true;
  for (const key of ["pobFile", "pobFolder"]) out[key] = typeof raw?.[key] === "string" ? raw[key] : "";
  const bow = raw?.bow;
  out.bow = bow && typeof bow.name === "string" && [bow.phys, bow.ele, bow.aps].every(Number.isFinite) ? bow : null;
  return mixes.apply(out, raw);
}
// Пишем рядом и подменяем целиком: выключат компьютер посреди записи, и останется прежний файл.
function write(file, text) {
  const next = `${file}.new`;
  try { fs.writeFileSync(next, text); fs.renameSync(next, file); }
  catch (e) { try { fs.rmSync(next, { force: true }); } catch { /* останется лишний файл, не страшно */ } if (e.code === "ENOENT") throw e; fs.writeFileSync(file, text); }
}
// Файл есть, но прочитать его не вышло: скоро мы запишем новый, поэтому испорченный откладываем рядом.
const spoiled = [];
function readOwn(file, good) {
  let text;
  try { text = fs.readFileSync(file, "utf8"); } catch { return null; }
  try { const raw = JSON.parse(text); if (good(raw)) return raw; } catch { /* испорчен */ }
  const copy = file.replace(/\.json$/, `-broken-${Date.now()}.json`);
  try { fs.copyFileSync(file, copy); spoiled.push(path.basename(copy)); } catch (e) { console.error(e); }
  return null;
}
// unfixed: в файле ещё нет времени, с которого собирают новый набор. Запоминаем его при запуске, иначе каждый запуск начинал бы набор заново.
let unfixed = false;
const loadProfile = () => { const raw = readOwn(profilePath, plainObject); unfixed = !!raw && !Number.isFinite(raw.refitAt); return cleanProfile(raw); };

let profile = loadProfile();
// Отметки у каждого персонажа свои: иначе, открыв другого, мы надели бы на него чужие вещи.
// Импортированного узнаём по отпечатку имени из файла: папку можно перенести, а файл назвать иначе. Собранного руками по имени файла.
const fileName = (file) => file.split(/[\\/]/).pop().replace(/\.xml$/i, "").trim();
const whose = (b) => b.who || `файл:${fileName(b.file)}`;
let owner = "", allMarks = {}, told = {}, learnt = {}; // owner пуст, пока персонаж не прочитан
{
  const raw = readOwn(marksPath, plainObject);
  // До 0.15.0 в файле лежали отметки одного персонажа: они достанутся первому, которого прочитаем.
  for (const [who, m] of Object.entries(plainObject(raw?.of) ? raw.of : raw ? { "": raw } : {})) allMarks[who] = cleanMarks(m);
  // Награды кампании, которые игрок отметил взятыми сам.
  for (const [who, t] of Object.entries(plainObject(raw?.rewards) ? raw.rewards : {})) told[who] = cleanTold(t);
  // И таланты, взятые после импорта.
  for (const [who, t] of Object.entries(plainObject(raw?.talents) ? raw.talents : {})) learnt[who] = cleanTalents(t);
}
let marks = allMarks[owner] || {};
const REWARD_IDS = REWARDS.map((r) => r.id), synced = {};
{
  const raw = readOwn(syncPath, plainObject);
  for (const [who, r] of Object.entries(plainObject(raw?.of) ? raw.of : {})) synced[who] = sync.cleanRecord(r, REWARD_IDS);
}
const record = () => synced[owner] || { now: null, was: null, at: {}, no: [], check: null, scan: fresh.clean(null) };
function setRecord(more) {
  synced[owner] = { ...record(), ...more };
  try { write(syncPath, JSON.stringify({ of: synced })); } catch (e) { console.error(e); }
}
// Новый файл персонажа: запоминаем, каким он был до него.
function noteFile() {
  const was = record(), next = sync.step(was, sync.snapshot(build, named(build.worn)));
  if (next !== was) setRecord(next);
}
// Сверка с игрой верна, пока не сменились файл, вещи или этап. Награды сюда не входят: ими её как раз и исправляют.
const gearKey = () => JSON.stringify([record().now?.changed, active(marks, build?.worn || []).map(([place, m]) => [place, m.item.name]), profile.stage]);
function saveMarks() {
  allMarks[owner] = marks;
  saveText("worn.json", JSON.stringify({ of: Object.fromEntries(Object.entries(allMarks).filter(([, m]) => Object.keys(m).length)), rewards: Object.fromEntries(Object.entries(told).filter(([, t]) => Object.keys(t).length)), talents: Object.fromEntries(Object.entries(learnt).filter(([, t]) => Object.keys(t).length)) }));
}
// Персонаж сменился: его отметки откладываем и берём отметки нового. Отмеченное до первого файла переходит к нему.
function changeOwner(b) {
  const next = whose(b);
  if (next === owner) return;
  // В 0.15.0 отметки лежали под полным путём к файлу.
  const old = allMarks[next] ? null : Object.keys(allMarks).find((k) => /[\\/]/.test(k) && fileName(k) === fileName(b.file));
  if (old) { allMarks[next] = allMarks[old]; delete allMarks[old]; }
  const early = owner === "" && !allMarks[next] ? marks : null;
  allMarks[owner] = early ? {} : marks;
  owner = next;
  marks = early || allMarks[next] || {};
  worth = null;
  saveMarks();
}
// Сохранённые сборки: у каждого персонажа свои.
let snapped = snaps.clean(readOwn(snapsPath, plainObject)), snapAt = null; // snapAt: какую открыли, по умолчанию последнюю
const mySnaps = () => snapped[owner] || [];
function setSnaps(list) {
  snapped = Object.fromEntries(Object.entries({ ...snapped, [owner]: list }).filter(([, l]) => l.length));
  try { write(snapsPath, JSON.stringify({ of: snapped })); return { ok: true }; } catch (e) { console.error(e); return { ok: false, error: e.code || e.message }; }
}
const asks = new WeakMap(); // цена в тексте вещи: её дописывает игра у торговцев и на прилавках
let seen = [], latest = null;
seen = clean(readOwn(seenPath, Array.isArray));
let kept = seen; // что было при прошлой записи: по разнице видно, какие вещи ушли из истории
function setSeen(next, why = "") {
  const ids = new Set(next.map((s) => s.id)), gone = kept.filter((s) => !ids.has(s.id)), full = kept.filter((s) => s.have !== "shop").length >= stock.LIMIT;
  if (gone.length) journal({ removed: gone.length, why: why || (gone.every((s) => s.have === "shop") ? "предел вещей с торговли" : full ? "предел истории" : "одна и та же вещь"), left: next.length, items: gone.slice(0, 20).map((s) => `${s.item.slot} ${s.id}`) });
  kept = seen = next;
  try { write(seenPath, JSON.stringify(seen)); } catch (e) { console.error(e); }
  pushCharacter();
}
// Вещь из нового набора тоже не вытесняем, даже если она ещё у торговца.
const remember = (list, item, have) => { const on = worn(), inSet = new Set(Object.values(profile.drafts[owner] || {})); return recall(list, item, Date.now(), (s) => inSet.has(s.id) || on.some((w) => sameItem(w, s.item) || sameBody(w, s.item)), have, have ? null : asks.get(item)); };
// Проданное и выброшенное ни с чем не сравниваем и не считаем. Из чего советовать замены, выбирает игрок.
const live = () => seen.filter((s) => !stock.lost(s)), pool = () => (profile.pool === "own" ? seen.filter(stock.owned) : live());
let undoHave = null; // наличие записей до последней отметки списком
function setHave(ids, have) {
  const on = new Set(ids), at = Date.now();
  undoHave = { n: on.size, have, at, was: seen.filter((s) => on.has(s.id)).map(({ id, have, haveAt, haveBy }) => ({ id, have, haveAt, haveBy })) };
  setSeen(stock.put(seen, ids, have, "", at));
}
// Надетое у тебя точно есть, и снятое ради него тоже.
const keepWorn = (items) => { seen = stock.put(seen, items.filter(Boolean).flatMap((i) => seen.filter((s) => sameItem(s.item, i) || sameBody(s.item, i)).map((s) => s.id)), "yes", "wear"); };
// Надетую вещь перековали: прежней больше нет, в советы её не берём. Запись остаётся в «Истории», отметку там можно поменять.
function retire(old) { if (old) seen = stock.put(seen, seen.filter((s) => sameItem(s.item, old) || sameBody(s.item, old)).map((s) => s.id), "reforged"); }
let overlay, settings, tray;
let armed = [], busy = false, shownAt = null, last = null;
const failed = new Set();

let eye = ""; // место, вещи которого сейчас открыты в окне
let held = null; // вещь, которую только что нажали: ждём ответ движка, чтобы показать карточку сразу готовой
let timing = null; // когда нажали F4 и когда карточка дошла до экрана

// --- Персонаж из Path of Building ---
function folders() {
  const root = path.join(folder, ".."), pob = path.join(app.getPath("documents"), "Path of Building (PoE2)");
  return [...new Set([profile.pobFolder, path.join(root, "Builds"), path.join(pob, "Builds"), ...savePath(pob), ...(app.isPackaged ? buildFolders(root) : [])].filter(Boolean))];
}
const parsed = new Map();
let newer = null; // файл того же персонажа свежее выбранного, но под другим именем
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
// Уровни умений, прочитанные в игре, поверх тех, что в файле. fileSkills: как было в файле.
function layGems() {
  const settled = fresh.settleFile(record().scan, learnt[owner], build.time);
  if (settled) { learnt[owner] = settled.marks; saveMarks(); setScan(settled.scan); }
  const skills = build.fileSkills || build.skills;
  build = { ...build, skills: fresh.withGems(skills, fresh.gemsNow(record().scan, skills)), fileSkills: skills };
}
function refreshBuild() {
  const found = listBuilds(folders());
  // Повторный импорт PoB мог сохранить рядом под почти тем же именем: берём свежий файл того же персонажа.
  const pinned = found.find((b) => b.file === profile.pobFile);
  const chosen = pinned && found.find((b) => b === pinned || (path.dirname(b.file) === path.dirname(pinned.file) && b.name.trim() === pinned.name.trim() && readBuild(b)?.worn.length));
  builds = found.slice(0, 30);
  if (chosen && !builds.includes(chosen)) builds.push(chosen); // выбранный руками не теряем
  // Без выбора берём свежего импортированного персонажа, а не чужой гайд.
  // Билды, добавленные для сравнения, персонажем сами не становятся.
  const next = pickBuild(chosen ? builds : builds.filter((b) => !profile.own.some((o) => o.file === b.file)), readBuild, chosen?.file);
  // Пока PoB дописывает выбранный файл, держим прежние данные.
  if (next.build || next.empty || !chosen) {
    build = next.build; emptyBuild = next.empty; foreignBuild = next.foreign;
    // Закрепляем найденного персонажа, чтобы новый файл его не подменил.
    if (build && !chosen) { profile.pobFile = build.file; store(); }
    if (build) { changeOwner(build); noteFile(); layGems(); }
  }
  // Под другим именем мог лежать и план на будущее, поэтому сами на него не переходим, а говорим о нём.
  const other = build?.who && found.find((b) => b.time > build.time && b.file !== build.file && !profile.own.some((o) => o.file === b.file) && readBuild(b)?.who === build.who && readBuild(b).worn.length);
  newer = other ? { file: other.file, name: other.name, time: other.time } : null;
  // Без персонажа и так работают вписанные цифры. Когда он появится, возьмём его данные.
  if (!build && profile.manual) { profile.manual = false; store(); }
  const state = JSON.stringify([emptyBuild, foreignBuild, build?.file, build?.time, builds.map((b) => b.file), newer?.file, newer?.time]);
  if (state !== lastState) { lastState = state; pushCharacter(); }
}
// Уровень в игре растёт раньше файла: указанный рукой действует, пока файл его не догонит. Сам файл не меняем.
// Одна цель на рейтинг, поиск, руны, план, комплекты и карточку.
// Третий источник, журнал игры: его уровню верим, пока игрок не сказал обратного.
const logged = () => { const g = profile.readLog && build && !profile.manual ? profile.grown[owner] : null; return g && g.level > g.no ? g.level : 0; };
// Четвёртый источник, панель героя: её прочитали по нажатию игрока.
const onPanel = () => (build && !profile.manual && record().scan.hero?.level) || 0;
const levelNow = () => Math.max(build?.level || 0, profile.levels[owner] || 0, logged(), onPanel()) || null;
let reset = 0; // когда в журнале был сброс талантов после файла
function setGrown(more) { profile.grown = { ...profile.grown, [owner]: { level: 0, at: 0, no: 0, stay: false, moved: 0, ...profile.grown[owner], ...more } }; }
// Сменился этап: игра снимает другой процент стихий. Вписанные руками цифры сдвигаем, билд из PoB сдвигает current().
const shiftStage = (before) => { for (const key of ELEMENTS) profile[key] += STAGES[profile.stage].penalty - STAGES[before].penalty; };
const gamelog = createLog({
  // Диск C: сам не просматриваем, так просил игрок. Если игра там, файл указывают кнопкой.
  locate: () => (win ? findLog("DEFGHIJKLMNOPQRSTUVWXYZ".split("").map((d) => `${d}:\\`)) : ""),
  log: (x) => journal(x),
  found(r, who) {
    // Персонажа сменили, пока журнал читался: это не о нём. Сразу переходим к новому.
    if (who !== mineInLog()) return void followLog();
    if (r.reset) { reset = r.reset; return pushCharacter(); }
    const was = profile.grown[owner] || {}, up = r.level > (was.level || 0), maps = r.map && profile.stage === "leveling" && !was.stay;
    if (!up && !maps) return;
    if (up) setGrown({ level: r.level, at: r.at });
    // Уровень взят на карте, значит кампания пройдена.
    if (maps) { setGrown({ moved: Date.now() }); profile.stage = "farmer"; shiftStage("leveling"); }
    journal({ gamelog: { level: r.level, ...(maps ? { stage: "farmer" } : {}) } });
    store();
    pushCharacter();
  },
});
// За кем следить: только за импортированным персонажем, имя остальных сверить не с чем. Читаем с того времени, когда сохранён файл.
const mineInLog = () => (profile.readLog && !profile.manual && build?.who.startsWith("игрок:") ? build.who.slice(6).toLowerCase() : "");
function followLog() {
  const who = mineInLog();
  const next = who ? { who, since: record().now?.changed || build.time, file: profile.logFile } : null;
  if (!next || next.who !== followed?.who || next.since !== followed?.since) reset = 0;
  followed = next;
  gamelog.watch(next);
  return gamelog.tick();
}
let followed = null;
const guideSet = () => { const g = GUIDES.farmer; return g.set && exact.state().skill === g.skill ? g.set : null; };
const aimNow = () => aims.landed(aims.of(profile, !!guideSet()), exact.state().base?.FlightDamage > 0);
const prefsNow = () => ({ ...profile, focus: aimNow() });
function current() {
  const top = peakOf(marks, build?.worn || []), off = STAGES[profile.stage].penalty;
  const out = { ...profile, focus: aimNow(), worth, mainSkill: exact.state().skill, peak: top && Object.fromEntries(Object.entries(top).map(([k, n]) => [k, n + off])) };
  if (build && !profile.manual) {
    // Движок уже посчитал персонажа со всеми отметками. Пока он считает, прикидываем сами.
    const e = exact.state().base;
    if (e?.FireResistTotal != null) {
      return { ...out, life: e.Life, mana: e.Mana, level: levelNow() ?? out.level, str: e.Str, dex: e.Dex, int: e.Int, fire: e.FireResistTotal, cold: e.ColdResistTotal, lightning: e.LightningResistTotal, chaos: e.ChaosResistTotal, caps: { fire: e.FireResistMax ?? 75, cold: e.ColdResistMax ?? 75, lightning: e.LightningResistMax ?? 75 }, needs: { str: e.ReqStr, dex: e.ReqDex, int: e.ReqInt } };
    }
    Object.assign(out, { life: build.life, mana: build.mana });
    for (const key of Object.keys(LIMITS)) if (build[key] !== null) out[key] = build[key];
    out.level = levelNow() ?? out.level;
    // PoB сам ставит штраф −60%, а в шестой главе он ещё −50%.
    for (const key of ELEMENTS) if (build[key] !== null) out[key] += STAGES[profile.stage].penalty - build.penalty;
    // В файле цифры со старой вещью, а на персонаже уже отмеченная.
    for (const [key, n] of Object.entries(resistOf(told[owner] || {}, build.talents))) if (Number.isFinite(out[key])) out[key] += n;
    for (const [place, m] of active(marks, build.worn)) Object.assign(out, swap(gear(out), build.worn.find((w) => w.place === place), m.item));
  }
  return out;
}
// Совет не точнее данных, поэтому карточка и окно всегда говорят, откуда они и насколько свежие.
const STALE = 3 * 24 * 3600e3;
function freshness() {
  const fromBuild = build && !profile.manual;
  // Пересохранённый без изменений файл свежее не стал.
  // Прочитали с экрана и героя, и дерево: данные свежи с того времени.
  const { hero, treeAt } = record().scan, saved = fromBuild ? record().now?.changed || build.time : profile.numbersAt, time = fromBuild ? Math.max(saved, Math.min(hero?.at || 0, treeAt)) : saved;
  const day = time && new Date(time).toLocaleDateString("ru", { day: "numeric", month: "long" });
  const old = !time || Date.now() - time > STALE;
  const what = fromBuild ? `Персонаж ${time > saved ? "с экрана игры" : "из Path of Building"} от ${day}` : day ? `Цифры вписаны вручную ${day}` : "Цифры персонажа не сверены с игрой";
  return { old, text: old && time ? `${what}. Могли устареть, сверь с игрой` : what };
}
const gear = ({ fire, cold, lightning, chaos, str, dex, int }) => ({ fire, cold, lightning, chaos, str, dex, int }); // что меняют вещи

// Урон своего лука в файле PoB не записан: помним его с последней проверки в игре.
const worn = () => mergeWorn(build?.worn || [], marks).map((w) =>
  w.slot === "bow" && !w.props.aps && profile.bow?.name === w.name ? { ...w, props: { ...w.props, phys: profile.bow.phys, ele: profile.bow.ele, aps: profile.bow.aps } } : w);
// Имена в билде английские. Если вещь уже смотрели в игре, показываем её русское имя.
// Русские названия уникальных вещей и камней известны заранее.
const gem = (name) => GEMS[name] || name;
const named = (list) => list.map((w) => ({ ...w, pobName: w.pobName || w.name, name: (seen.find((s) => sameItem(s.item, w)) || seen.find((s) => sameBody(s.item, w)))?.item.name || (w.rarity === "unique" && UNIQUES[w.pobName || w.name]) || russianName(w) }));

// Какой билд стоит за советом. Своих важностей у этапа может не быть, и об этом говорим прямо.
function guide() {
  const g = GUIDES[profile.target];
  return { id: profile.target, stage: STAGES[profile.stage].name, title: builder.title(profile), author: g?.author || "", skill: gem(exact.state().skill || ""), borrowed: !!g && !g.weights, focus: aimNow().name };
}
// Билд знает всё надетое, поэтому место без вещи в нём действительно свободно.
const known = () => (build ? { unread: build.unread.filter((p) => !marks[p]), charms: exact.state().base?.CharmLimit } : false);
const pending = (item) => { if (isFlask(item.slot)) return false; const s = exact.state(); return s.busy || (s.ready && !exact.get(item)); };
// Пока движок считает, вывода нет: иначе на миг показался бы один совет, а потом другой.
function judged(list, p = current()) {
  return rank(list, p, named(worn()), known(), exact.get, others.of, exact.fit).map((r) => (pending(list.find((s) => s.id === r.id).item) ? { ...r, advice: { label: "Считаю…", why: "сравниваю урон и живучесть", tone: "unknown" }, waiting: true } : unfitted(list.find((s) => s.id === r.id).item, r) ? { ...r, unfitted: true, advice: { ...r.advice, why: `${r.advice.why}. С рунами ещё считаю` } } : r));
}
// Долгий вопрос движку: что даёт персонажу каждое свойство и где слабее всего. Две-три секунды один раз на персонажа.
// Прошлые ответы держим, пока считаются новые: надел вещь, и польза свойств сильно не поменялась.
let worth = null, worthFor = "";
function askMore() {
  const key = exact.state().skill;
  if (worthFor !== key && exact.state().ready) { worth = null; worthFor = key; }
  const room = exact.room(), part = exact.roomPart();
  // partial: часть мест ещё не измерена, о вещах на них судить рано.
  if (room) worth = worthOf(room); else if (part.length) worth = { ...(worth || { partial: true }), ...worthOf(part) };
  if (!exact.state().ready) return;
  // Находку собираем под ту же цель и тот же набор, что и поиск на рынке, иначе рейтинг и поиск тянули бы в разные стороны.
  const focus = aimNow(), p = current(), full = refitGoals(p), all = refitSet() && full, level = all ? Math.max(p.level, profile.upto || p.level) : p.level;
  const points = (plan, each) => (all && trade.FULL.has(plan.slot) ? trade.fullWorth(Object.fromEntries([...plan.adds.prefix, ...plan.adds.suffix].map((m, i) => [m, each[i]]).filter(([m, e]) => m.refs.length === 1 && !e.error).map(([m, e]) => [m.refs[0], { ...e, at: m.at }])), full, focus) : null);
  exact.askRoom(() => roomPlan(worn(), { ...p, level }, all ? all.set : null), (plan, each) => bestFind(plan, each, focus, points(plan, each)), JSON.stringify([focus.w, level, all && [all.need, all.attrs]]));
  if (!room && exact.room()) worth = worthOf(exact.room()); // ответ с прошлого запуска
}
// Вещи, от которых зависят комплект и замены к рунам. Самоцветы и флаконы в них не участвуют, остальную историю ждать незачем.
const rivals = () => pool().map((s) => s.item).filter((i) => i.slot !== "jewel" && !isFlask(i.slot));
// Кандидаты, если всё нужное посчитано. ranked: готовый разбор этих же записей, если он есть.
// stamp различает и перекованную вещь под тем же номером, поэтому ответ с другим stamp устарел: что-то продали, нашли или выбрали другой список.
function choice(ranked) {
  if (!exact.counted(rivals())) return null;
  const c = candidates(ranked || judged(pool()), profile.pins, null, aimNow()), items = new Map(c.list.map((x) => [x.id, seen.find((s) => s.id === x.id).item]));
  return { ...c, items, stamp: JSON.stringify([c.list.map((x) => [x.id, x.place, idOf(items.get(x.id))]), c.skipped, c.early]) };
}
const setsKey = (c) => { const { keep, hold, pins, risk } = profile; return JSON.stringify([c.stamp, keep, hold, pins, risk, aimNow().w]); };
// Комплекты ищем, только когда открыта их вкладка: это несколько секунд работы процессора.
function askSets() {
  const c = choice();
  if (!c) return;
  const { keep, hold, risk } = profile;
  // Записи могут пропасть, пока идёт подбор, поэтому вещи берём сейчас.
  exact.askSets(setsKey(c), { start: () => search(c.list, { keep, hold, risk, aim: aimNow() }), item: (id) => c.items.get(id) }, { skipped: c.skipped, early: c.early, from: c.list.length && new Set(c.list.map((x) => x.id)).size });
}
// Что купить вместе на весь бюджет: вещи со всех прочитанных страниц и то, что у игрока уже есть.
// Цену знаем не у всех: без неё в расчёт бюджета вещь не берём.
function goodsChoice(p = current()) {
  const rates = market.rates(), budget = priceLimit(rates) || Infinity, costs = new Map(); // без предела
  for (const s of seen) { const cost = stock.owned(s) ? 0 : s.have === "shop" ? trade.inExalted(s.ask, rates, market.priceOf) : null; if (cost != null && cost <= budget) costs.set(s.id, cost); }
  const from = seen.filter((s) => costs.has(s.id)), slots = new Set(from.filter((s) => s.have === "shop").map((s) => s.item.slot));
  if (slots.size < 2 && !slots.has("ring")) return null;
  const ranked = judged(from, p);
  if (ranked.some((x) => x.waiting)) return { waiting: true, slots: slots.size };
  const c = candidates(ranked, profile.pins, costs, aimNow()), items = new Map(c.list.map((x) => [x.id, seen.find((s) => s.id === x.id).item]));
  return { ...c, items, budget, slots: slots.size, stamp: JSON.stringify(["buy", budget, c.list.map((x) => [x.id, x.place, x.cost, idOf(items.get(x.id))])]) };
}
// То же для нового набора: вещи судим по целям гайда, а не против старых. Лук и колчан судит движок, у них цели другие.
function setGoods(p = current()) {
  if (!refitSet()) return null;
  const rates = market.rates(), budget = priceLimit(rates) || Infinity, goods = [], on = worn(), d = draft(), rooms = exact.room();
  const shop = seen.filter((s) => s.have === "shop"), slots = new Set(shop.map((s) => s.item.slot));
  if (slots.size < 2 && !slots.has("ring")) return null;
  if (!rooms) return { waiting: true };
  const from = seen.filter((s) => s.have === "shop" || stock.owned(s)).filter((s) => !Object.values(d).includes(s.id) && !on.some((w) => sameItem(w, s.item) || sameBody(w, s.item)));
  // Судить сотню вещей долго. Пока движок их примеряет, ответа всё равно нет.
  if (from.some((s) => pending(s.item))) return { waiting: true };
  const grown = { ...p, level: Math.max(p.level, profile.upto || 100) }, looked = new Map(judged(from, grown).map((x) => [x.id, x]));
  let waiting = false;
  for (const room of rooms) {
    const here = from.filter((s) => outfit.fits(s.item).includes(room.place)), f = here.length && tradeFor(room, p), w = itemById(d[room.place]) || on.find((v) => v.place === room.place);
    if (!f || !w) continue;
    for (const s of here) {
      const x = looked.get(s.id), cost = stock.owned(s) ? 0 : trade.inExalted(s.ask, rates, market.priceOf), e = [x?.compare, x?.compare?.other].find((v) => v?.place === room.place)?.exact;
      if (cost == null || cost > budget || !x || x.need || (profile.upto && s.item.requires?.level > profile.upto)) continue;
      if (!e) { waiting ||= !!x.waiting; continue; }
      if (f.fits(s.item)) goods.push({ id: s.id, place: room.place, cost, value: f.full ? (f.sum(s.item) - f.sum(w)) * f.unit : gain(e, aimNow()), e });
    }
  }
  if (waiting) return { waiting: true };
  const near = basket.shortlist(goods, profile.risk, aimNow()), list = basket.baskets(near, budget), ids = [...new Set([...Object.values(d), ...near.map((x) => x.id)])], marksOf = new Map(ids.map((id) => [id, idOf(itemById(id))]));
  return { budget, goods: near, list, base: d, risk: profile.risk, aim: aimNow(), items: new Map(ids.map((id) => [id, itemById(id)])), key: draftKey(d, null, ["buy", budget, profile.risk, aimNow().w, near.map((x) => [x.place, x.cost, marksOf.get(x.id)])]) };
}
function setBuys(c) {
  if (!c) return null;
  if (c.waiting) return { set: true, waiting: true };
  if (!c.goods.length) return { set: true, budget: c.budget, list: [] };
  const got = exact.outfit("buy", c.key);
  if (!got || got === "wait") return { set: true, waiting: true };
  if (got.failed) return { set: true, error: true };
  if (got.none) return { set: true, budget: c.budget, list: [], why: got.why ? `«${itemById(got.why.id)?.name}»: ${got.why.text}` : "" };
  const { best } = got, say = (i) => { const s = seen.find((x) => x.id === i.id), own = stock.owned(s); return { ...i, name: s.item.name, slot: s.item.slot, level: s.item.requires?.level > current().level ? s.item.requires.level : 0, mine: own, stall: !!s.stall, ask: own ? null : s.ask || null }; };
  return { set: true, budget: c.budget, list: [{ cost: best.cost, e: best.e, lacks: best.lacks, items: best.items.map(say) }] };
}
function askBuys(set = setGoods()) {
  if (refitSet()) {
    if (set?.goods?.length) exact.askOutfit("buy", set.key, laterPenalty(), (compare) => basket.measure({ ...set, asks: (id) => asksOf(set.items.get(id)) }, compare), (id) => set.items.get(id));
    return;
  }
  const c = goodsChoice();
  if (!c?.list?.length) return;
  const { keep, hold, risk } = profile;
  exact.askSets(setsKey(c), { start: () => search(c.list, { keep, hold, risk, budget: c.budget, aim: aimNow() }), item: (id) => c.items.get(id) }, {});
}
function buysShown(p) {
  const c = goodsChoice(p);
  if (!c) return null;
  if (c.waiting) return { waiting: true };
  const r = c.list.length ? setsShown(c) : { list: [] };
  return !r ? { waiting: true } : r.error ? { error: true } : { budget: c.budget, list: r.list.filter((s) => !s.faint && s.items.some((i) => seen.find((x) => x.id === i.id)?.have === "shop")).map((s) => ({ ...s, items: s.items.map((i) => { const own = seen.find((x) => x.id === i.id); return { ...i, stall: !!own?.stall, ask: own?.ask || null, mine: !!own && stock.owned(own) }; }) })) };
}
// Комплект для других вещей или условий не показываем вовсе: в нём может быть уже проданное.
function setsShown(c = choice()) {
  const r = exact.sets();
  return r && c && r.key === setsKey(c) ? r : null;
}
// --- Новый набор ---
const draft = () => outfit.clean(profile.drafts[owner], seen);
const setDraft = (d) => { profile.drafts = { ...profile.drafts, [owner]: d }; store(); pushCharacter(); };
const itemById = (id) => seen.find((s) => s.id === id)?.item;
// Места, где уже надето купленное с начала нового набора.
const bought = () => (profile.refit ? Object.keys(marks).filter((p) => marks[p]?.time >= profile.refitAt && worn().some((w) => w.place === p && sameItem(w, marks[p].item))) : []);
const draftKey = (d, item, extra) => JSON.stringify([Object.entries(d).map(([p, id]) => [p, idOf(itemById(id))]), item ? idOf(item) : "", extra, laterPenalty()]);
// Итог всего набора для окна.
function draftShown() {
  const d = draft(), list = Object.entries(d).map(([place, id]) => { const s = seen.find((x) => x.id === id); return { place, id, slot: s.item.slot, name: s.item.name, level: s.item.requires.level || 0 }; });
  const mine = named(worn()), options = seen.filter((s) => outfit.fits(s.item).length && !mine.some((w) => sameItem(w, s.item)) && !["sold", "gone", "reforged"].includes(s.have)).map((s) => ({ id: s.id, slot: s.item.slot, name: s.item.name, level: s.item.requires.level || 0, time: s.time, ask: s.have === "shop" ? s.ask || null : null })).sort((a, b) => b.time - a.time);
  if (!list.length) return { list, options };
  const key = draftKey(d, null, aimNow().w), items = new Map(list.map((x) => [x.id, itemById(x.id)]));
  exact.askOutfit("sum", key, laterPenalty(), (compare) => outfit.measure({ set: d, order: true, focus: aimNow(), asks: (id) => asksOf(items.get(id)) }, compare), (id) => items.get(id));
  const got = exact.outfit("sum", key), sum = got?.sum;
  return { list, options, level: outfit.level([...items.values()]), waiting: !got || got === "wait", failed: !!got?.failed, sum: sum || null, lacks: sum ? outfit.lacks(sum) : [], order: got?.order || [], stuck: got?.stuck || [] };
}
// Вещь под курсором против набора, а не против надетого: игрок меняет всё сразу.
function draftFor(item, s) {
  const d = draft(), inIt = s && Object.values(d).includes(s.id), places = inIt ? [] : outfit.tryOn(d, item, bought());
  if (!Object.keys(d).length || !outfit.fits(item).length || !exact.state().ready) return null;
  const key = draftKey(d, item, places), items = new Map(Object.values(d).map((id) => [id, itemById(id)]));
  exact.askOutfit("card", key, laterPenalty(), (compare) => outfit.measure({ set: d, extra: -1, places, asks: (id) => asksOf(id === -1 ? item : items.get(id)) }, compare), (id) => (id === -1 ? item : items.get(id)));
  const got = exact.outfit("card", key);
  if (!got || got === "wait") return { waiting: true };
  if (got.failed) return null;
  if (inIt) { const lack = outfit.lacks(got.sum); return { inIt, why: lack.length ? `Набору не хватает: ${lack.map((x) => (x.need ? `${x.name} ${x.have} из ${x.need}%` : x.name)).join(", ")}` : "Сопротивления и характеристики набора закрыты" }; }
  const v = outfit.verdict(got.picks, prefsNow());
  if (!v) return null;
  const old = d[v.place] != null ? itemById(d[v.place]).name : named(worn()).find((w) => w.place === v.place)?.name || "";
  return { yes: v.yes, why: v.why, level: item.requires.level > current().level ? item.requires.level : 0, view: outfit.view(v, old) };
}
// --- Руны ---
// Пустые гнёзда надетого. Запись из игры новее файла: после импорта гнездо могли добавить или занять.
const since = (place) => (active(marks, build?.worn || []).find(([p]) => p === place)?.[1].time ?? build?.time) || 0;
// Прочитанная позже отметки и файла та же вещь, но с другими рунами: её вставили, а F5 ещё не нажали.
const altered = (w) => { const from = since(w.place); return seen.find((s) => s.item.slot === w.slot && s.time > from && !sameItem(s.item, w) && sameBody(s.item, w))?.item; };
function looked(w) {
  const it = altered(w) || seen.find((s) => s.item.v >= 3 && sameItem(s.item, w))?.item;
  if (!it) return w;
  // Гнёзд на вещи меньше не становится: верим той записи, где их больше.
  return it.sockets == null || w.sockets == null ? it : { ...it, sockets: Math.max(it.sockets, w.sockets) };
}
const emptyIn = (w) => runes.forRunes(looked(w));
// Следующий этап снимет ещё часть сопротивлений, а руну потом не вынуть. После кампании этап один.
// Прежняя сборка на нынешнем персонаже: уровень, дерево и камни одни, разница только в вещах.
function snapsShown(on, numbers) {
  const list = mySnaps(), s = list.find((x) => x.id === snapAt) || list.at(-1), out = { most: snaps.LIMIT, can: !!owner && on.length > 0 && !profile.manual, list: list.map(({ id, name, at, level }) => ({ id, name, at, level })), open: null };
  if (!s) return out;
  const c = snaps.compare(s.items, on), view = (i) => i && { name: i.name, short: i.base && i.base !== i.name ? i.base : "" }, keys = Object.entries(c.back), key = JSON.stringify([s.id, keys.map(([p, i]) => [p, idOf(i)]), on.map((w) => [w.place, idOf(w)]), laterPenalty()]);
  out.open = { id: s.id, rows: c.rows.map((r) => ({ place: r.place, slot: r.slot, was: view(r.was), now: view(r.now), counted: r.counted })), e: null, waiting: false, failed: false, all: snaps.journey(s, numbers, { skill: exact.state().skill, stage: profile.stage }) };
  if (!keys.length || !exact.state().ready) return out;
  const items = keys.map(([, i]) => i), set = Object.fromEntries(keys.map(([p], n) => [p, -n - 1]));
  if (snapping) exact.askOutfit("snap", key, laterPenalty(), (compare) => outfit.measure({ set }, compare), (id) => items[-id - 1]);
  const got = exact.outfit("snap", key);
  return { ...out, open: { ...out.open, waiting: !got || got === "wait", failed: !!got?.failed, e: got?.sum ? snaps.turned(got.sum) : null } };
}
let snapping = false; // считаем, только пока открыта страница
const laterPenalty = () => (STAGES[profile.stage].penalty > STAGES.farmer.penalty ? STAGES.farmer.penalty : null);
let planned = { pick: "", chain: [] }, plannedFor = ""; // выбранный набор рун и замены поверх него
function holesNow() {
  const list = named(worn()).filter((w) => runes.SOCKETED[w.slot]).map((w) => ({ place: w.place, slot: w.slot, name: w.name, empty: emptyIn(w), sockets: looked(w).sockets ?? null, unread: !!looked(w).socketsUnread, altered: !!altered(w), skip: profile.runeSkip[w.place] === w.name }));
  return { list, holes: Object.fromEntries(list.filter((x) => x.empty > 0 && !x.skip).map((x) => [x.place, x.empty])) };
}
// Сами наборы рун от найденных вещей не зависят, от них зависят только замены. Поэтому ключ из трёх частей: руны, кандидаты, план замен.
const RIVALS_WAIT = "ждём";
// Важности игрока и то, насколько близок конец кампании.
const runeAims = () => ({ late: runes.lateOf(levelNow()) });
function runesKey(c) {
  const { holes } = holesNow(), { runeTier, runeRare, focus, min, risk, keep } = prefsNow(), runeGoals = runeAims();
  const pick = plannedFor === JSON.stringify([owner, holes, runeTier]) ? planned.pick : "";
  return [JSON.stringify([holes, runeTier, runeGoals, runeRare, focus, pick, laterPenalty(), runes.rareIn(worn().map(looked))]), c ? JSON.stringify([c.stamp, min, risk, keep]) : RIVALS_WAIT, c ? JSON.stringify(planned.chain) : ""].join("\n");
}
function askRunes() {
  if (!exact.state().ready) return;
  const { holes } = holesNow(), { runeTier: tier, runeRare: rare, focus, min, risk, keep } = prefsNow(), goals = runeAims(), whoNow = JSON.stringify([owner, holes, tier]), c = choice();
  const had = runes.rareIn(worn().map(looked));
  // Вставил руну или сменил персонажа: старый выбор уже не про эти гнёзда.
  if (plannedFor !== whoNow) { planned = { pick: "", chain: planned.chain }; plannedFor = whoNow; }
  // Пока вещи не посчитаны, называем только руны. Выбранный план замен при этом не трогаем.
  const list = c ? c.list : [], chain = planned.chain.map((x) => list.find((y) => y.id === x.id && y.place === x.place)).filter(Boolean);
  if (c) planned.chain = chain.map(({ id, place }) => ({ id, place }));
  exact.askRunes(runesKey(c), laterPenalty(), (compare) => runes.plan({ holes, tier, focus, goals, rare, had, min, risk, keep, pick: planned.pick, chain, rivals: list }, compare), (id) => c.items.get(id));
}
// --- Полный план улучшений ---
// Поддержка главного умения, которую можно сменить без потерь, и ближайшие таланты: готовые ответы своих вкладок.
function helpers() {
  const g = adviseGems(exact.gems(), profile.keep)?.groups?.find((x) => x.main), best = g?.options.filter((o) => o.clean).sort((a, b) => b.sure - a.sure)[0], way = planShown();
  return { gem: best ? { name: best.name, instead: best.instead, ask: { group: g.group, at: best.at, id: best.id } } : null,
    nodes: way?.ready && !way.old ? way.steps.slice(0, 3).map(({ id, name, stats, goal, any }) => ({ id, name, stats: stats || [], goal: goal || "", any: !!any })) : [] };
}
// Самоцветы в общий подбор комплектов не входят, для плана берём те, что уже признаны лучше надетых.
const stones = (ranked = judged(pool())) => ranked.filter((r) => r.slot === "jewel" && r.advice.go && r.compare?.exact).map((r) => ({ id: r.id, name: r.name, slot: r.slot, place: r.compare.place, old: r.compare.name, comfort: r.compare.comfort || [], special: r.compare.special || [], again: 0, e: r.compare.exact }));
function fullPlan(c = choice(), ranked) {
  if (!c || !exact.state().ready) return null;
  const limit = priceLimit(market.rates());
  // Вещь с торговли дороже бюджета или без известной цены в план не берём.
  const dear = (x) => { const s = seen.find((y) => y.id === x.id); if (limit == null || s.have !== "shop") return false; const cost = trade.inExalted(s.ask, market.rates(), market.priceOf); return cost == null || cost > limit; };
  const holes = holesNow(), list = [...c.list, ...stones(ranked)].filter((x) => !dear(x)).map((x) => ({ ...x, empty: runes.empty(seen.find((s) => s.id === x.id).item) || 0 })), { gem: swap, nodes } = helpers(), read = new Set(active(marks, build?.worn || []).map(([p]) => p));
  const on = worn().map((w) => {
    const h = holes.list.find((x) => x.place === w.place), rune = h && !h.skip && !h.unread ? fullplan.held(w) : null;
    return { place: w.place, slot: w.slot, name: h?.name || "", empty: (!h?.skip && holes.holes[w.place]) || 0, runes: rune || [], ...(read.has(w.place) && rune?.length ? { bare: `bare:${w.place}` } : {}) };
  });
  const { runeTier: tier, focus: aim, min, keep } = prefsNow(), goals = runeAims(), had = runes.rareIn(worn().map(looked));
  return { c, swap, nodes, key: JSON.stringify([owner, c.stamp, list.map((x) => [x.id, x.place, x.empty]), on, tier, min, keep, aim, goals, had, laterPenalty()]) + "\n" + JSON.stringify([swap?.ask, nodes.map((n) => n.id)]),
    start: (compare) => fullplan.plans({ worn: on, list, gem: swap, nodes: nodes.map((n) => n.id), tier, goals, aim, keep, min, had }, compare) };
}
function askFull() {
  const f = fullPlan();
  if (!f) return;
  const items = new Map(seen.map((s) => [s.id, s.item])), bare = new Map(worn().map((w) => [`bare:${w.place}`, { ...w, mods: (w.mods || []).filter((m) => !m.rune) }]));
  exact.askFull(f.key, laterPenalty(), f.start, (id) => exact.source(items.get(id) || bare.get(id)));
}
// Ответ для других вещей или настроек не показываем: в нём может быть проданное. Пока считается новый, окно пишет об этом.
function fullShown(c, ranked) {
  const f = exact.full() && fullPlan(c, ranked), r = f && exact.full();
  // Таланты и поддержки досчитались позже: прежний план верен, он только дополнится.
  if (!r || r.key.split("\n")[0] !== f.key.split("\n")[0]) return null;
  if (r.error) return { error: r.error };
  const unit = priceOf("Exalted Orb")?.div, all = (s) => [...(s.put || []), ...(s.over || []).map((o) => ({ en: o.en, n: 1 }))], cost = (s) => { const got = all(s).map((x) => ({ n: x.n, p: priceOf(x.en) })); return unit && got.length && got.every((x) => x.p) ? got.reduce((n, x) => n + (x.n * x.p.div) / unit, 0) : null; };
  return { ...r, busy: r.key !== f.key, steps: r.steps.map((s) => ({ ...s, cost: cost(s), ...(s.id ? { have: seen.find((x) => x.id === s.id)?.have || "", ask: seen.find((x) => x.id === s.id)?.ask || null } : {}) })), later: r.later.map((t) => ({ ...t, ...f.nodes.find((n) => n.id === t.id) })) };
}
// Цены рун. Источник цен лежит в отдельном файле, без него честно пишем, что цена неизвестна.
const priceOf = (en) => { const p = pricing.priceOf(en); return p?.div > 0 ? p : null; };
function priced(r) {
  if (!r?.variants) return r;
  const unit = priceOf("Exalted Orb")?.div;
  const cost = (v) => {
    const all = v.places.flatMap((p) => p.runes), got = all.map((x) => ({ n: x.n, p: priceOf(x.en) }));
    if (!unit || !all.length || got.some((x) => !x.p)) return null;
    return { ex: got.reduce((n, x) => n + (x.n * x.p.div) / unit, 0), few: got.some((x) => x.p.sold < 100), at: Math.min(...got.map((x) => x.p.at).filter(Number.isFinite)) };
  };
  const put = (v) => ({ ...v, cost: cost(v) });
  return { ...r, variants: r.variants.map(put), others: r.others.map(put) };
}
function runesShown(c = choice()) {
  const r = exact.runes(), { list, holes } = holesNow(), [set, from, plan] = runesKey(c).split("\n"), [hadSet, hadFrom, hadPlan] = (r?.key || "").split("\n");
  // Другие руны или план: старый ответ виден, пока считается новый. Другие кандидаты: замены прячем сразу, среди них может быть проданное.
  const result = !r ? null : r.error ? r : { ...r, busy: r.busy || set !== hadSet || (from === hadFrom && plan !== hadPlan), ...(from !== hadFrom || from === RIVALS_WAIT ? { next: [], chain: [], partial: true } : {}) };
  return { list, count: Object.values(holes).reduce((n, x) => n + x, 0), tier: profile.runeTier, tiers: Object.entries(runes.TIERS).map(([id, t]) => ({ id, name: t.name })), twoStages: laterPenalty() != null, soon: runes.lateOf(levelNow()) > 0.5, stage: STAGES[profile.stage].name, result: priced(result) };
}
// Сколько экзальтов стоят вставки. null: хотя бы для одной цены нет.
function runesCost(list = []) {
  const unit = priceOf("Exalted Orb")?.div, all = list.map((en) => priceOf(en)?.div);
  return unit && all.length && all.every(Number.isFinite) ? all.reduce((n, x) => n + x / unit, 0) : null;
}
// Ядра дороже этого в совет не берём: за сотни экзальтов они добавляют доли процента.
const CORE_TOP = 200, coreCost = (en) => runesCost([en]) || 0;
// Новая вещь с рунами: спрашиваем про ту, что на карточке, и только если пустые гнёзда есть у неё или у надетой.
function fitOrder(item, place) {
  const on = worn().find((w) => w.place === place), rule = runes.ruleOf(item), cores = rule === "core" && place ? runes.coresFor(item, place).filter((x) => !(coreCost(x.rune) > CORE_TOP)) : null, mine = (rule === "core" ? runes.empty(item) : runes.forRunes(item)) || 0, theirs = (on && emptyIn(on)) || 0;
  const sure = exact.get(item), { runeTier: tier, focus } = prefsNow(), goals = runeAims();
  if (!place || !(mine || theirs) || !sure?.exact) return null;
  return { mine, theirs, key: JSON.stringify([place, mine, theirs, tier, goals, focus, rule]), start: (compare) => runes.fit({ id: 1, place, mine, theirs, tier, goals, focus, cores }, compare) };
}
function askFit(item, place) {
  const o = fitOrder(item, place);
  if (o) exact.askFit(item, o.key, laterPenalty(), o.start);
}
// Надетая вещь с пустыми гнёздами: какая руна из общего набора её и что она даст. Возвращает ответ, если он готов.
function mountFor(item, place) {
  const { holes } = holesNow(), { runeTier: tier, focus } = prefsNow(), goals = runeAims(), state = exact.state(), plan = exact.runes();
  if (!holes[place] || !state.ready) return state.busy ? "wait" : null;
  // Вкладка «Руны» проверяет больше наборов. Если она уже ответила, карточка называет ровно тот же набор.
  const same = plan && !plan.error && plan.key.split("\n")[0] === runesKey(null).split("\n")[0];
  const pick = (same && plan.picked) || (plannedFor === JSON.stringify([owner, holes, tier]) ? planned.pick : ""), key = JSON.stringify(["надето", place, holes, tier, goals, focus, pick]);
  exact.askFit(item, key, laterPenalty(), (compare) => runes.mount({ holes, place, tier, goals, focus, pick }, compare));
  return exact.fitKey(item) === key ? exact.fit(item) : "wait";
}
// Совет, который руны могут перевернуть, но ещё не посчитан: после запуска и после каждого F5 посчитанное пропадает.
function unfitted(item, r) {
  const o = r.compare?.exact && fitOrder(item, r.compare.place);
  return !!o && exact.fitKey(item) !== o.key && ((o.mine && LOSES.has(r.advice.label) && !/есть лучше/.test(r.advice.why)) || (o.theirs && GO.has(r.advice.label)));
}
// Досчитываем такие советы сами, по одному и только когда движок свободен.
function askRest(found) {
  if (!exact.settled() || !exact.quiet()) return;
  const r = found.find((x) => x.unfitted);
  if (r) askFit(seen.find((s) => s.id === r.id).item, r.compare.place);
}
// Все билды для окна: что за билд и какие у него настройки.
function targets(found) {
  const broke = others.state().failed;
  const line = (id, more) => {
    const s = builder.prefsOf(profile, id), names = (list, from) => from.filter((x) => list.includes(x.id)).map((x) => x.name.toLowerCase());
    return { id, name: builder.title(profile, id), on: id === profile.target, focus: aims.of(s, !!guideSet()).name, keep: names(s.keep, COMFORT), skill: gem(s.skill), fits: found.filter((x) => x.others?.some((o) => o.id === id && o.kind === "better" && !o.free)).map((x) => x.id), ...more };
  };
  return [line("me", { kind: "me" }), ...Object.entries(GUIDES).map(([id, g]) => line(id, { kind: "guide", author: g.author, bare: !g.weights, needs: g.needs ? `от ${g.needs.amuletSpirit} духа на амулете` : "", goal: profile.goal === id })),
    ...profile.own.map((b) => line(b.id, { kind: "own", file: b.file, fileName: b.file && path.basename(b.file), missing: !!b.file && !stamp(b.file), failed: broke.includes(b.id) }))];
}
// Насколько свежо то, на чём держатся советы. Раздельно: вещи отмечают в игре, а дерево и умения знает только файл.
function trustOf(prizes) {
  if (!build || profile.manual) return null;
  const r = record(), file = r.now?.changed || build.time, mine = active(marks, build.worn).map(([, m]) => m.time || 0), told = Object.values(r.at || {}).filter(Number.isFinite), ask = (prizes?.list || []).filter((x) => x.state === "verification_required" && !x.denied).length;
  const took = activeTalents(learnt[owner], build.talents);
  const good = r.check && r.check.key === gearKey() ? r.check.at : 0, old = (at) => Date.now() - at > STALE;
  const line = (id, name, at, note = "", ok = !old(at)) => ({ id, name, at, note, ok });
  return [line("gear", "Вещи", Math.max(file, good, ...mine), mine.length ? `после файла отмечено: ${mine.length}` : ""), line("tree", "Дерево", Math.max(file, r.scan?.treeAt || 0, ...took.map((t) => learnt[owner][t.id].at)), took.length ? `после файла отмечено: ${took.length}` : ""), line("gems", "Умения", Math.max(file, r.scan?.gemsAt || 0)), line("rewards", "Награды", Math.max(file, ...told), ask ? `проверь: ${ask}` : "", !ask && !old(file))];
}
// Поиск замены на сайте торговли для места. Собираем только адрес, открывает его игрок.
const later = () => (profile.stage === "leveling" ? STAGES.leveling.penalty - STAGES.farmer.penalty : 0);
// Цели полного набора берём из гайда и только для его умения: другому персонажу они чужие.
const refitSet = () => { const g = GUIDES[profile.refit]; return g?.set && exact.state().skill === g.skill ? g.set : null; };
// Вещи из «Нового набора» считаем уже взятыми: поиск добирает то, чего им не хватает. Без режима «весь набор заново» остальное надетое остаётся.
const refitGoals = (p) => {
  const got = Object.entries(draft()).map(([place, id]) => ({ ...itemById(id), place })), all = refitSet(), set = all || (got.length && exact.state().skill === GUIDES.farmer.skill ? GUIDES.farmer.set : null);
  return set && trade.fullGoals(set, worn().map((w) => ({ ...w, markedAt: marks[w.place]?.time || 0 })), p, { drop: later(), since: all ? profile.refitAt : 0, got });
};
const gearNow = () => { const s = guideSet(); return s && (refitSet() || aimNow().id === "guide") ? s.gear : null; };
const locksAt = (place, item, worth) => locksOf(profile.locks[place], { slot: item?.slot, item, gear: gearNow(), worth });
const wishFor = (r, p) => seekOf(profile.wish, { item: worn().find((w) => w.place === r.place), worth: r.worth, level: profile.upto || p.level, vest: !!refitSet() });
const tradeFor = (r, p, step = 0) => trade.searchFor(r, worn().find((w) => w.place === r.place), { wish: wishFor(r, p), upto: profile.upto, full: refitGoals(p), now: p, focus: aimNow(), rule: aimNow().id === "guide" ? guideSet() : null, keep: profile.keep, locks: locksAt(r.place, worn().find((w) => w.place === r.place), r.worth), drop: later(), budget: profile.budget, money: profile.money, rates: market.rates(), step });
// Чего движок не мерит, а набору нужно, в поиске весит по нашей оценке. Так и говорим.
const roughly = (refs) => { const names = [...new Set(refs.map(brief).filter(Boolean))]; return names.length ? [`по нашей оценке, а не по расчёту, в поиске весят: ${names.join(", ")}`] : []; };
const stamp = (file) => { try { return fs.statSync(file).mtimeMs; } catch { return 0; } };
function character() {
  askMore();
  const p = current(), on = worn(), found = judged(live(), p), own = profile.pool === "own" ? judged(pool(), p) : null;
  askRest(found);
  const goods = refitSet() ? setGoods(p) : null;
  const c = choice(own || found), bySets = setsShown(c), need = rivals().filter((i) => !on.some((w) => sameItem(w, i) || sameBody(w, i)));
  const seconds = exact.state().base ? exact.numbers(exact.state().base).mana?.seconds ?? null : null;
  const asked = {};
  const room = (exact.room() || []).map((r) => {
    const w = on.find((x) => x.place === r.place), here = found.filter((s) => s.slot === r.slot && s.compare?.exact), missed = exact.state().wornMissed?.[r.place] || [];
    // hidden: чего движок не считает на надетом. Без этого прибавка к нему выглядит больше, чем есть.
    const more = { ...r, gain: gain(r, aimNow()), seen: here.length, better: here.some((s) => s.advice.go), hidden: w && missed.length ? linesOf(seen.find((s) => sameItem(s.item, w))?.item || w, missed) : [] };
    const shop = asked[r.place] = tradeFor(r, p);
    // Новый набор: место тем важнее, чем меньше его целей закрывает надетое. Та же сумма, по которой ищет рынок.
    // По гайду проще и честнее: какую долю свойств его вещи уже даёт надетая.
    const req = wantsOf({ slot: r.slot, item: w, r, search: shop, aim: aimNow(), gear: gearNow(), guideFirst: aimNow().id === "guide", blind: aimNow().blind, locks: locksAt(r.place, w, r.worth), needs: p.needs, attrs: p, seconds });
    const rows = refitSet() && aimNow().id === "guide" ? guideRows(r.slot, w, refitSet()) : [], share = guideShare(rows);
    const set = share != null ? { done: share, guide: true, rows } : shop?.full ? { done: Math.max(0, Math.min(1, shop.worn / 100)) } : null;
    return { ...more, set, score: share != null ? (1 - share) * 100 : set ? shop.parts.reduce((n, x) => n + x.v, 0) : more.gain, about: [...aboutFind(more), ...(shop?.full || shop?.fresh ? roughly(shop.rough) : [])], req, shop: shop && { must: shop.must, lends: shop.lends, full: shop.fresh } };
  }).sort((a, b) => b.score - a.score);
  const prizes = build && !profile.manual ? rewards({ talents: build.talents, imported: build.imported, level: levelNow(), now: p, drop: profile.stage === "leveling" ? STAGES.leveling.penalty - STAGES.farmer.penalty : 0, told: told[owner], no: record().no, used: exact.state().used }) : null;
  const rates = market.rates();
  const out = {
    shop: seen.filter((s) => s.have === "shop").map((s) => ({ id: s.id, ask: s.ask || null, stall: !!s.stall, cost: trade.inExalted(s.ask, rates, market.priceOf), gain: ((e) => (e ? gain(e, aimNow()) : null))(found.find((x) => x.id === s.id)?.compare?.exact) })), limit: priceLimit(rates), pick: pageChoice(p, on, rates, goods), buys: refitSet() ? setBuys(goods) : buysShown(p),
    guide: guide(), charm: charmHint(worn(), p), runes: runesShown(c), choice: { all: need.length, left: c ? 0 : need.filter((i) => !exact.get(i)).length, from: c ? new Set(c.list.map((x) => x.id)).size : null }, comforts: COMFORT.map(({ id, name }) => ({ id, name })), room: exact.room() && room, sets: bySets, holds: Object.entries(HOLD).map(([id, name]) => ({ id, name })),
    reasons: REASONS, draft: draftShown(), profile: { ...profile, focus: profile.aim }, now: p, stages: Object.keys(STAGES).map((id) => ({ id, name: STAGES[id].name })), targets: targets(found), refit: refitSet()?.title || "", small: refitSet()?.small.map(({ name, type }) => ({ name, type })) || [], refits: GUIDES.farmer.skill === exact.state().skill ? GUIDES.farmer.set.title : "", othersBusy: others.state().busy, focuses: aims.AIMS.map(({ id, name }) => ({ id, name })), hotkeys: HOTKEYS, spots: Object.entries(SPOTS).map(([id, name]) => ({ id, name })), folder: path.join(folder, "..", "Builds"),
    rewards: prizes, sync: syncView(p, prizes),
    spoiled, fresh: freshness(), emptyBuild, foreignBuild, builds: builds.map(({ file, name }) => ({ file, name })),
    build: build && { file: build.file, name: build.name, time: build.time, className: build.className, level: build.level, imported: build.imported, setTitle: build.setTitle, ...(({ Life, Mana, Spirit }) => ({ life: Life ?? build.life, mana: Mana ?? build.mana, spirit: Spirit ?? build.spirit }))(exact.state().base || {}) },
    worn: inspect(named(worn()), p).map((w) => wornView(seen.find((s) => sameItem(s.item, w.item))?.item || w.item, w.place, counted({ ...w, item: undefined }), found, exact.state().wornMissed?.[w.place], inSet(w.place, bySets), goalOf(p), exact.get(seen.find((s) => sameItem(s.item, w.item))?.item)?.idle)), marked: active(marks, build?.worn || []).map(([place]) => place), seen: found, latest, own, twins: twins(seen), have: stock.HAVE, stock: stock.count(seen.filter((s) => !on.some((w) => sameItem(w, s.item) || sameBody(w, s.item)))), lost: seen.filter(stock.lost).map(({ id, time, have, haveAt, item }) => ({ id, time, have, haveAt, name: item.name, slot: item.slot })), undo: undoHave?.n || 0, trust: trustOf(prizes),
    exact: (({ ready: on, base, detail, busy, skill, skills, problem }) => ({ on, damage: base?.CombinedDPS ?? null, busy, skill, skills, problem, skillName: gem(skill), names: Object.fromEntries((skills || []).map((s) => [s, gem(s)])),
      detail: detail && { ...detail, effects: Array.isArray(detail.effects) ? detail.effects.map((e) => ({ ...e, name: gem(e.name) })) : [], parts: Array.isArray(detail.parts) ? detail.parts : [] } }))(exact.state()), evade: exact.state().base?.EvadeChance ?? null, tree: adviseTree(exact.tree(), aimNow(), p.level), way: planShown(), gems: adviseGems(exact.gems(), profile.keep),
  };
  out.full = fullShown(c, own || found);
  out.next = nextSteps({ sum: out.full?.sum, list: own || found, runes: out.runes.result?.busy ? null : out.runes.result, holes: out.runes.count, way: out.way, room: out.room, now: p, drop: profile.stage === "leveling" ? STAGES.leveling.penalty - STAGES.farmer.penalty : 0,
    check: (prizes?.list || []).filter((x) => x.state === "verification_required" && !x.denied).length });
  const sum = out.full?.sum;
  const base = exact.state().base, numbers = base && !profile.manual ? exact.numbers(base) : null, off = new Set((out.full?.steps || []).filter((x) => x.kind === "wear").map((x) => x.place));
  const planned = sum && [...on.filter((w) => !off.has(w.place)), ...(out.full.steps || []).filter((x) => x.kind === "wear").map((x) => ({ ...itemById(x.id), place: x.place }))];
  out.farmer = guided() && !profile.manual ? { on: profile.goal === "farmer" || profile.target === "farmer", ...farmer.missing({ level: p.level, now: p, plan: sum ? { now: { ...sum.now.full, chaos: sum.now.chaos }, worn: planned, charms: sum.now.charms ?? null } : null, drop: later(), worn: on, skills: build.skills, free: numbers?.spiritFree ?? null, charms: numbers?.charms ?? null, gem }) } : null;
  const aim = aimNow(), names = (ids) => COMFORT.filter((c) => ids.includes(c.id) && !(c.id === "flight" && numbers?.flying)).map((c) => c.name.toLowerCase());
  out.aims = aims.AIMS.map((a) => ({ id: a.id, name: a.name, about: a.about, ready: a.id !== "guide" || !!guideSet(), blind: names(a.blind) }));
  out.axes = aims.AXES.map((a) => ({ ...a, inside: !!a.inside || (a.id === "flight" && !!numbers?.flying), max: 100 })); // inside: уже внутри урона
  out.mixes = { list: profile.mixes, at: profile.mixId, most: mixes.LIMIT, empty: mixes.empty(profile.mixes.find((m) => m.id === profile.mixId).w) };
  out.snaps = snapsShown(on, numbers);
  out.wishes = WISHES.map(({ id, name }) => ({ id, name }));
  out.wish = exact.room() ? wishOf(profile.wish, { level: profile.upto || p.level, now: numbers, vest: !!refitSet(), list: room.map((r) => ({ place: r.place, slot: r.slot, item: on.find((w) => w.place === r.place), worth: r.worth, strong: isStrong(r), goal: asked[r.place]?.worth, must: r.req.must.filter((x) => x.goal > 0).map((x) => [x.id, x.goal]) })) }) : null;
  out.cols = colsOf(aim, !!refitSet(), room, numbers);
  const ranked = rankOf(refitSet()?.title || "", aim), reach = aim.blind.length ? reachOf(numbers) : "";
  out.rank = { ...ranked, text: [ranked.text, reach].filter(Boolean).join(". "), busy: exact.roomBusy() }; // сменили цель: пока busy, примеры ещё под прежнюю
  out.goalNow = guideSet() ? { name: guideSet().title, level: farmer.LEVEL } : null;
  const bars = Object.fromEntries(on.map((w) => [w.place, Object.entries(locksAt(w.place, w, room.find((r) => r.place === w.place)?.worth)).filter(([ref]) => ref.includes("#"))]));
  out.slots = slotsOf({ set: !!refitSet(), was: numbers, locked: (place, id) => { const item = bars[place]?.length && itemById(id); return !item || bars[place].every(([ref, v]) => trade.has(item, ref) >= Math.floor(v)); }, room, worn: out.worn, seen: found.map((x) => ({ ...x, gain: x.compare?.exact ? gain(x.compare.exact, aim) : 0 })), aim, ready: !!exact.room() && !exact.roomBusy(), blind: names(aim.blind) });
  // Моя вещь, образец гайда и возможная, из чего сложилась польза и чего не хватает. Товар показываем, только если его цена известна.
  const advised = new Set(found.filter((f) => f.advice?.go).map((f) => f.id)); // карточка сказала «не бери», значит, и тут не зовём
  const priced = seen.filter((x) => x.have === "shop" && advised.has(x.id)).map((x) => ({ id: x.id, name: x.item.name, item: x.item, cost: trade.inExalted(x.ask, rates, market.priceOf), gain: ((e) => (e ? gain(e, aim) : 0))(found.find((f) => f.id === x.id)?.compare?.exact) }));
  out.slots = out.slots.map((s) => { const r = room.find((x) => x.place === s.place), best = s.best && { ...s.best, sure: true }; return !r ? { ...s, best } : { ...s, best, ...viewsOf({ slot: s.slot, item: on.find((w) => w.place === s.place), r, shop: asked[s.place], req: s.req, set: r.set, aim, gear: gearNow() || guideSet()?.gear || null, title: guideSet()?.title || "", level: profile.upto || p.level, strong: s.strong, limit: priceLimit(rates), offers: priced.filter((x) => x.item.slot === s.slot) }) }; });
  // Пока движок молчит или числа вписаны рукой, показываем известное: здоровье и сопротивления.
  const sheet = sheetOf(numbers || { life: p.life, pool: p.mana, fire: p.fire, cold: p.cold, lightning: p.lightning, chaos: p.chaos, cap: p.caps });
  out.sheet = sheet && { now: sheet, later: afterCampaign(sheet, later()), plan: sum ? sheetOf(sum.now) : null };
  out.plant = build && !profile.manual ? treeNow() : null;
  out.alerts = alertsOf({ now: sheet, later: out.sheet?.later, needs: p.needs, attrs: p, stale: !profile.manual && out.fresh?.old, tree: out.plant, check: (prizes?.list || []).filter((x) => x.state === "verification_required" && !x.denied).length });
  out.nextOne = nextOne({ full: out.full, next: out.next, worth: (e) => gain(e, aim), min: profile.min });
  out.death = deathShown(found, seen, named(on));
  out.settled = exact.settled();
  return out;
}
// Насколько дерево из файла отстаёт от персонажа и всё ли в нём движок узнал.
function treeNow() {
  const plant = exact.state().plant, level = levelNow(), took = activeTalents(learnt[owner], build.talents).length - fresh.goneNow(record().scan, build.talents).length;
  return { reset: reset || null, file: build.level, level, behind: build.level ? Math.max(0, level - build.level - took) : 0, lost: plant?.lost || 0, old: !!plant?.latest && plant.version !== plant.latest };
}
// План прокачки. Пока новый считается, держим прежний: следующий шаг нужен сразу после отметки «взял».
let wayOld = null;
const guided = () => farmer.suits(build);
const wayNow = () => (profile.route === "farmer" && !guided() ? "" : profile.route) || (profile.goal === "farmer" && guided() ? "farmer" : "") || aims.wayOf(aimNow());
const wayFor = () => JSON.stringify([owner, build?.time, wayNow(), profile.stage]);
function planShown() {
  if (!build || profile.manual) return null;
  const way = wayNow(), state = exact.state(), found = state.ready ? exact.way(way) : null, around = exact.around();
  if (found && !found.error && around) wayOld = { key: wayFor(), steps: found.steps, chart: around.map.all };
  return planView({ way, guided: guided(), found, old: wayOld?.key === wayFor() ? wayOld : null, chart: around?.map.all, marks: activeTalents(learnt[owner], build.talents), reached: state.ready ? state.marked : null,
    busy: !found, progress: exact.wayProgress(), id: around?.id || 0 });
}
// Всё о свежести персонажа для вкладки «Обновление».
function pobExe() {
  if (!engine) return "";
  try { const name = fs.readdirSync(engine.root).find((f) => /^Path.?of.?Building.*\.exe$/i.test(f)); return name ? path.join(engine.root, name) : ""; } catch { return ""; }
}
// Что и когда прочитали на экране игры.
function scanView(r, p) {
  const { hero, treeAt, gemsAt } = r.scan, after = r.now?.changed || build.time, fits = hero && hero.key === gearKey();
  return { key: profile.listKey, hero: hero?.at || 0, tree: treeAt > after ? treeAt : 0, gems: gemsAt > after ? gemsAt : 0, stale: !!hero && !fits, rows: fits && exact.state().ready ? heroRows(hero, p).filter((x) => x.off && !sync.SHEET.includes(x.key)) : [] };
}
function scanEdits(r) {
  const on = activeTalents(learnt[owner], build.talents).filter((t) => learnt[owner][t.id].eye), gone = fresh.goneNow(r.scan, build.talents), raw = build.fileSkills || build.skills, up = Object.entries(fresh.gemsNow(r.scan, raw)), n = (x) => fresh.MANY(x, "талант", "таланта", "талантов");
  return [...(onPanel() > build.level ? [{ kind: "hero", name: `Уровень ${onPanel()}`, text: "с панели героя", at: r.scan.hero.at }] : []),
    ...(on.length || gone.length ? [{ kind: "tree", name: [on.length ? `Взято: ${n(on.length)}` : "", gone.length ? `снято: ${n(gone.length)}` : ""].filter(Boolean).join(", "), text: on.some((t) => learnt[owner][t.id].guess) ? "характеристику уточнит панель героя" : "с экрана дерева", at: r.scan.treeAt }] : []),
    ...(up.length ? [{ kind: "gems", name: up.map(([name, level]) => `«${gem(name)}» +${level - raw.find((s) => s.name === name).level}`).join(", "), text: "с панели умений", at: r.scan.gemsAt }] : [])];
}
function syncView(p, list) {
  if (!build || profile.manual) return null;
  const r = record(), all = list?.list || [], mine = active(marks, build.worn), engine = exact.state(), e = engine.base;
  const caps = Object.fromEntries(sync.SHEET.map((k) => [k, e?.[`${k[0].toUpperCase()}${k.slice(1)}Resist`] ?? Math.min(75, Math.round(p[k]))]));
  return {
    file: build.name, saved: build.time, changed: r.now?.changed || build.time, old: freshness().old, imported: build.imported, newer, busy: engine.busy, engine: engine.ready,
    // Что игрок поправил после файла и чего в файле ещё нет.
    log: { on: profile.readLog, able: build.who.startsWith("игрок:"), found: !!gamelog.state().file, odd: gamelog.state().odd, error: gamelog.state().error, level: logged() || null, at: logged() ? profile.grown[owner].at : null, reset: reset || null },
    need: treeNow().behind, pob: !!pobExe(), scan: scanView(r, p),
    edits: [...scanEdits(r), ...(logged() > Math.max(build.level, onPanel()) ? [{ kind: "level", name: `Уровень ${logged()}`, text: "из журнала игры", at: profile.grown[owner].at }] : []), ...(profile.grown[owner]?.moved > (r.now?.changed || build.time) && profile.stage === "farmer" ? [{ kind: "stage", name: STAGES.farmer.name, text: "уровень взят на карте", at: profile.grown[owner].moved }] : []), ...all.filter((x) => x.state === "user_confirmed").map((x) => ({ kind: "reward", id: x.id, name: x.name, text: x.bonus, at: r.at[x.id] || null })), ...mine.map(([place, m]) => ({ kind: "item", place, slot: m.item.slot, name: m.item.name, at: m.time || null }))],
    // Отметки, которые новый файл уже подтвердил или заменил: в расчёт они второй раз не идут.
    closed: [...all.filter((x) => x.closed).map((x) => ({ name: x.name, text: "есть в файле, отметка больше не нужна" })),
      ...Object.entries(marks).filter(([place]) => !mine.some(([q]) => q === place)).map(([, m]) => ({ name: m.item.name, text: build.worn.some((w) => sameItem(w, m.item)) ? "есть в файле, отметка больше не нужна" : "в файле на этом месте уже другая вещь, верю файлу" }))],
    diff: sync.diff(r.was, r.now, { penalty: STAGES[profile.stage].penalty, rewards: REWARDS }),
    now: Object.fromEntries(sync.SHEET.map((k) => [k, Math.round(p[k])])), caps,
    check: r.check && { at: r.check.at, game: r.check.game, stale: r.check.key !== gearKey(), ...sync.compare(r.check.game, p, caps, all, profile.stage) },
  };
}
const pushCharacter = () => {
  updateExact();
  updateOthers();
  showCharacter();
};
// Пока движок считает вещи, ответы идут десятками в секунду. Окну хватит двух раз в секунду, а карточка по F4 важнее его.
const EVERY = 500;
let charTimer = null, charAt = 0;
function showCharacter() {
  if (!settings || charTimer) return;
  charTimer = setTimeout(() => {
    charTimer = null;
    if (!settings || settings.isMinimized()) return;
    if (busy || onItsWay()) return showCharacter();
    charAt = Date.now();
    settings.webContents.send("character", character());
  }, Math.max(busy || onItsWay() ? 60 : 0, charAt + EVERY - Date.now()));
}

// Посчитанные вещи между запусками: без этого после каждого старта вся история считается заново. Помним двух последних персонажей:
// снял вещь обратно, и ждать снова не надо. Программа другой версии считает иначе, её числа не берём.
const calc = openCalc(path.join(home, "calc.json"), app.getVersion());
let recent = ""; // место последней вещи, на которую нажимали

// --- Точный расчёт движком Path of Building ---
const exact = createExact({
  boss: () => aimNow().w.boss > 0,
  // Поле item: вещь под карточкой, slot: открытое в окне место.
  // need: вещи, от которых зависят комплект и руны.
  first: () => { const set = new Set(rivals()); return { item: held?.item || (shownAt && last?.source), slots: [recent, eye], need: (item) => set.has(item) }; },
  saved: calc,
  spawn: () => utilityProcess.fork(path.join(__dirname, "engine-worker.js"), [], { serviceName: "Расчёт билда" }),
  log: (entry) => journal(entry),
  // done: готов ответ про руны вещи на карточке, его показываем сразу, а не собираем с другими уточнениями.
  changed: (item, done) => {
    if (!item && settlePicks()) setImmediate(pushCharacter);
    askMore();
    updateOthers();
    showCharacter();
    // Карточка ещё на экране: дописываем в неё точные числа.
    // Надетой вещи важен ответ и по другим: среди них может найтись замена.
    if (shownAt && last?.site) again?.();
    checkSlip();
    if (held) { if (!item || item === held.item) held.go(); } else if (shownAt && done && item && item === last?.source) draw(item); else if (shownAt && last?.source && (!item || item === last.source || ((last.mine || last.advice?.early) && item.slot === last.slot))) redraw();
  },
});
// Второй движок для своих билдов: персонаж в первом при этом не выгружается.
const others = builder.createOthers(createExact({
  spawn: () => utilityProcess.fork(path.join(__dirname, "engine-worker.js"), [], { serviceName: "Расчёт других билдов" }),
  log: (entry) => journal({ other: true, ...entry }),
  changed: () => {
    others.step();
    showCharacter();
    if (shownAt && last?.source && !held) redraw();
  },
}));
function updateOthers() {
  // Билд без файла или тот же персонаж: сравнивать не с чем, там только свои настройки.
  const list = profile.own.filter((b) => b.file && b.file !== build?.file).map((b) => ({ ...b, ...builder.prefsOf(profile, b.id), time: stamp(b.file), filled: filledOf(b.file), penalty: STAGES[profile.stage].penalty, read: () => fs.readFileSync(b.file, "utf8") })).filter((b) => b.time);
  // Сначала персонаж: пока он считается, второй движок не запускаем.
  others.update(exact.settled() ? engine : null, list, live().map((s) => s.item).filter((i) => !isFlask(i.slot)));
}
// Где в билде лежит вещь: сравнивать с пустым местом нечего.
function filledOf(file) {
  const b = readBuild({ file, time: stamp(file), name: path.basename(file).replace(/\.xml$/i, "") });
  return b && [...b.worn.map((w) => w.place), ...b.unread];
}
let engine = null, engineAt = 0;
// Умение: выбранное игроком или из гайда. Если движок и сам выбрал то же, заново не загружаем: это пять секунд «Считаю…».
let asked = [];
function skillsNow() {
  const guide = GUIDES[profile.target]?.skill;
  if (profile.skill || !guide || guide !== exact.state().skill) asked = [profile.skill, guide].filter(Boolean);
  return asked;
}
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
  exact.update(engine, { file, time, penalty: STAGES[profile.stage].penalty, worn: put, skills: skillsNow(), rewards: forEngine(told[owner] || {}, build.talents), talents: activeTalents(learnt[owner], build.talents), gone: fresh.goneNow(record().scan, build.talents), gems: fresh.gemsNow(record().scan, build.fileSkills || build.skills), read: () => fs.readFileSync(file, "utf8") }, live().map((s) => s.item).filter((i) => !isFlask(i.slot)));
}
function engineFolders() {
  if (process.env.POB_ENGINE) return [process.env.POB_ENGINE];
  const inside = (dir) => { try { return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => path.join(dir, e.name)); } catch { return []; } };
  return [...inside(path.join(folder, "..")), ...inside(app.getPath("appData")).filter((d) => /Path of Building/i.test(d)),
    ...[process.env.ProgramFiles, process.env["ProgramFiles(x86)"]].filter(Boolean).flatMap(inside).filter((d) => /Path of Building/i.test(d))];
}
function setMarks(next, numbers) {
  marks = next;
  if (numbers) { profile = cleanProfile({ ...profile, ...numbers }); store(); }
  saveMarks();
  pushCharacter();
}
// Сопротивления персонажа сейчас, без предела и без штрафа этапа.
function bareSums() {
  const b = exact.state().base, off = STAGES[profile.stage].penalty;
  return b?.FireResistTotal == null ? null : { fire: b.FireResistTotal - off, cold: b.ColdResistTotal - off, lightning: b.LightningResistTotal - off };
}
// Куда встанет вещь, если её сейчас отметить надетой.
function spotFor(item, place = null) {
  // Второе новое кольцо встаёт туда, куда его положили в набор, а без набора на место старого: купленное только что не снимаем.
  const old = (PLACES[item.slot] || []).filter((p) => PAIR[p] && !bought().includes(p));
  place ||= Object.entries(draft()).find(([, id]) => sameItem(itemById(id), item))?.[0] || (old.length === 1 ? old[0] : null);
  const now = worn(), busyBoth = (PLACES[item.slot] || []).every((p) => now.some((w) => w.place === p));
  const shown = busyBoth && !place ? rank([{ id: 1, item }], current(), now, known(), exact.get)[0]?.compare?.place : null;
  return place || shown;
}
// Отмечаем вещь надетой. Цифры, вписанные руками, меняем только если знаем, какую вещь она сменила.
// Место берём то же, что показала карточка: быстрая оценка и точный расчёт могут назвать разные кольца.
function wear(item, place = null) {
  const fresh = item;
  // Точный расчёт хранится у той записи, которую считали, а F5 читает вещь заново.
  item = seen.find((s) => sameItem(s.item, item))?.item || item;
  if (item.slot === "jewel" && !worn().some((w) => sameItem(w, item))) {
    const r = rank([{ id: 1, item }], current(), named(worn()), known(), exact.get)[0];
    if (!r?.compare?.exact && !r?.noSocket) return { why: "Сначала нажми " + profile.hotkey + " на этом самоцвете и дождись расчёта, тогда я пойму, в каком он гнезде" };
    if (r.noSocket || r.compare.points) return { why: "В Path of Building нет открытого гнезда под него. Импортируй персонажа ещё раз, и я его увижу" };
    place ||= r.compare.place;
  }
  // Место ищем по посчитанной записи, а запоминаем прочитанную только что: в ней новые гнёзда.
  const r = mark(marks, fresh, build?.worn || [], current(), spotFor(item, place));
  if (r) Object.assign(r.marks[r.place], levelled(marks, build?.worn || [], r, fresh, bareSums()));
  journal({ worn: r ? r.place : "уже отмечена", both: r?.both ? true : undefined });
  if (!r) return false;
  const byHand = !build || profile.manual;
  setMarks(r.marks, byHand && r.old ? swap(gear(profile), r.old, item) : null);
  return r;
}
function unwear(place) {
  const r = unmark(marks, place);
  if (!r) return;
  const s = seen.find((x) => sameItem(x.item, r.item));
  if (s) setSeen(stock.release(seen, s.id));
  // Прежний вид перекованной вещи снова надет, значит отметка «перекована» была ошибкой.
  const back = r.old && seen.filter((x) => x.have === "reforged" && (sameItem(x.item, r.old) || sameBody(x.item, r.old))).map((x) => x.id);
  if (back?.length) setSeen(stock.put(seen, back, "yes", "wear"));
  // Цифры возвращаем, только если при отметке их меняли.
  setMarks(r.marks, (!build || profile.manual) && r.old ? swap(gear(profile), r.item, r.old) : null);
}
function store() {
  try { write(profilePath, JSON.stringify(profile, null, 2)); return { ok: true }; }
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

const zoomed = () => settings?.webContents.setZoomFactor(profile.zoom / 100);
function openSettings() {
  if (settings) return settings.focus();
  settings = new BrowserWindow({ width: Math.min(1280, screen.getPrimaryDisplay().workArea.width), height: Math.min(860, screen.getPrimaryDisplay().workArea.height), minWidth: 560, minHeight: 480, title: "Мой персонаж", autoHideMenuBar: true, backgroundColor: "#131519", webPreferences });
  settings.loadFile(path.join(__dirname, "settings.html"));
  settings.webContents.on("did-finish-load", zoomed);
  settings.on("restore", showCharacter);
  settings.on("closed", () => { settings = null; stopMoving(false); });
}

function show(result, at) {
  last = result;
  shownAt = at || screen.getCursorScreenPoint();
  // Та же карточка уже на экране: окно не перерисовываем. Скрытие и новое нажатие сбрасывают lastSent.
  if (JSON.stringify(packed()) !== lastSent) send();
  clock("sent");
  if (!result.waiting) clock("ready");
}
let lastSent = "", slow = null;
// Карточка отправлена, но ещё не на экране. Пока это так, тяжёлую перерисовку окна персонажа не начинаем:
// иначе ответ карточки о размере ждёт её в очереди, и карточка появляется на полсекунды позже.
let awaited = 0;
const onItsWay = () => Date.now() - awaited < 1000;
function send() {
  awaited = Date.now();
  const data = packed();
  lastSent = JSON.stringify(data);
  overlay.webContents.send("result", data);
}
// Сколько мс прошло от нажатия до чтения вещи, отправки карточки, показа и готового расчёта. Одна строка на нажатие.
function clock(what) {
  if (!timing || timing[what] != null) return;
  timing[what] = Date.now() - timing.at;
  if (timing.shown != null && timing.ready != null) { const { at, ...ms } = timing; timing = null; journal({ card: ms }); }
}
const packed = () => ({ ...last, bar: bar(last.compare?.exact), source: undefined, guide: guide(), viewKey: profile.viewKey, haveKey: profile.haveKey, full: profile.full, plain: profile.plain, scale: profile.scale, opacity: profile.opacity });
function hide() {
  shownAt = null; timing = null; lastSent = "";
  if (overlay.isVisible()) overlay.hide();
}

function place(width, height) {
  if (moving) return overlay.setBounds({ ...overlay.getBounds(), width, height });
  if (!shownAt) return;
  const next = spotOf(profile, shownAt, screen.getDisplayNearestPoint(shownAt).workArea, width, height, !!last?.wide), now = overlay.getBounds();
  // Двигать и показывать прозрачное окно поверх игры дорого: без нужды не трогаем.
  if (["x", "y", "width", "height"].some((k) => now[k] !== next[k])) overlay.setBounds(next);
  if (!overlay.isVisible()) overlay.showInactive();
  awaited = 0;
  clock("shown");
}
// Своё место: карточка становится обычным окном, которое можно перетащить мышью, пока игрок не скажет «Готово».
let moving = false;
function startMoving(sample) {
  moving = true;
  shownAt = null;
  const area = screen.getPrimaryDisplay().workArea, [width, height] = [440, 400];
  const pin = profile.pin || { x: 0.35, y: 0.25 };
  overlay.setBounds(spotOf({ spot: "fixed", pin }, { x: area.x, y: area.y }, area, width, height));
  overlay.setIgnoreMouseEvents(false);
  overlay.webContents.send("result", { ...sample, guide: guide(), scale: profile.scale, opacity: profile.opacity, plain: profile.plain, moving: true });
  overlay.showInactive();
}
function stopMoving(keep) {
  if (!moving) return;
  moving = false;
  const b = overlay.getBounds(), area = screen.getDisplayMatching(b).workArea;
  overlay.setIgnoreMouseEvents(true);
  overlay.hide();
  if (keep) setProfile({ ...profile, spot: "fixed", pin: { x: (b.x - area.x) / area.width, y: (b.y - area.y) / area.height } });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Цены из открытых источников. Запросы идут раз в час и не к игре, карточку они не держат: пришли позже, дорисуем.
const market = pricing.createMarket({ file: marketPath, version: app.getVersion(), get: (...a) => net.fetch(...a), log: journal, changed: () => { if (shownAt) again?.(); pushCharacter(); } });
pricing.use(market);
market.setOff(!profile.prices || SELF_TEST);
// Цены по всему списку на экране: своё окно и свой процесс, с карточкой вещи они не связаны.
const lens = createLens({
  open: () => {
    const w = new BrowserWindow({ width: 400, height: 300, show: false, frame: false, transparent: true, resizable: false, focusable: false, skipTaskbar: true, hasShadow: false, webPreferences });
    w.setAlwaysOnTop(true, "screen-saver");
    w.setIgnoreMouseEvents(true);
    w.ready = w.loadFile(path.join(__dirname, "lens.html"));
    return w;
  },
  spawn: () => utilityProcess.fork(path.join(__dirname, "ocr-worker.js"), [], { serviceName: "Чтение списка" }),
  toDip: (rect) => (rect ? screen.screenToDipRect(null, rect) : screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).bounds),
  panel: (r, tree) => readPanel(r, tree),
  market, active: () => SELF_TEST || gameActive(), // в самопроверке игры нет, а окно, спрятанное посреди снимка, снимок не отдаёт никогда
  pressed: (vk) => win.pressed(vk), log: journal,
  keys: () => ({ list: profile.listKey, item: profile.hotkey }),
});
async function readList() {
  if (busy || moving) return;
  // Своя карточка в снимок попасть не должна.
  const ours = overlay.isVisible() || lens.shown();
  if (overlay.isVisible()) hide();
  if (ours) await sleep(80); // Windows убирает окно с экрана не сразу
  await lens.press();
}
// --- Персонаж с экрана игры. По нажатию игрока, вместо нового импорта: уровень и числа с панели героя, уровни умений, таланты с дерева. ---
const CLASSES = { снайпер: "Deadeye" }; // русские имена сверены с игрой, остальные классы пока не сравниваем
const sayScan = (k) => `${sync.NAMES[k].toLowerCase()}`;
let asking = { who: "", at: 0, gems: {} }; // уровни умений, которые просили подтвердить
let treeView = null; // где в прошлый раз нашли дерево: в следующий раз ищем с того же отдаления
function setScan(scan, more = {}) { setRecord({ ...more, scan }); }
async function readPanel(r, askTree) {
  if (!build || profile.manual) return { said: "нет персонажа", text: "Сначала нужен персонаж: один раз импортируй его в Path of Building. Дальше обновлю с экрана" };
  const who = owner, out = r.panel === "hero" ? readHeroPanel(r) : r.panel === "skills" ? readSkillPanel(r) : await readTreePanel(askTree, () => who === owner);
  pushCharacter();
  return out;
}
function readHeroPanel(r) {
  const read = panels.hero(r.passes, r.h), p = current(), file = build.level || 0;
  // В журнал идут только числа: имя персонажа не пишем.
  const log = { read: Object.fromEntries(Object.entries(read).filter(([k]) => k !== "who")) };
  if (read.level && read.level < file) return { ...log, said: "другой персонаж", text: `На экране ${read.level} уровень, а в файле уже ${file}. Похоже, это другой персонаж: ничего не менял` };
  const seen = Object.keys(CLASSES).find((c) => (read.who || "").split(" ").some((w) => panels.near(w, c)));
  // Имя класса прочитано, а у персонажа из файла оно другое. Классы, русских имён которых не знаем, сравниваем только с известным.
  if (seen ? build.className && CLASSES[seen] !== build.className : read.who && Object.values(CLASSES).includes(build.className)) return { ...log, said: "другой персонаж", text: "Похоже, на экране другой персонаж: ничего не менял" };
  const at = Date.now(), key = gearKey(), { hero, lost } = fresh.heroOf(read, p, at, key), was = levelNow();
  if (lost.length > 7) return { ...log, said: "не прочитал", text: "Панель героя вижу, а числа не разобрал. Нажми ещё раз" };
  const game = Object.fromEntries(fresh.RESIST.filter((k) => hero[k] != null).map((k) => [k, hero[k]]));
  setScan({ ...record().scan, hero }, Object.keys(game).length ? { check: { at, key, game } } : {});
  // Вписанный рукой уровень больше того, что на экране: верим экрану.
  if (hero.level && (profile.levels[owner] || 0) > hero.level) { profile = cleanProfile({ ...profile, levels: { ...profile.levels, [owner]: 0 } }); store(); }
  settlePicks();
  const off = exact.state().ready ? heroRows(hero, p).filter((x) => x.off) : [], now = levelNow();
  return { ...log, said: "герой", lost, text: [hero.level ? (now !== was ? `Уровень ${now}, был ${was}` : `Уровень ${now}`) : "Уровень не разобрал",
    !exact.state().ready ? "Числа сверю, когда досчитаю персонажа" : off.length ? `Расходится с расчётом: ${off.slice(0, 3).map((x) => `${sayScan(x.key)} ${x.game} вместо ${x.calc}`).join(", ")}. Отметь новые вещи через ${profile.wearKey}` : "Числа сходятся с расчётом",
    lost.filter((k) => k !== "level").length ? `Не разобрал: ${lost.filter((k) => k !== "level").map(sayScan).join(", ")}` : ""].filter(Boolean).join(". ") };
}
// Числа панели против расчёта. Здоровье и мана в расчёте могут отличаться на единицу-другую из-за округления.
function heroRows(hero, p) {
  const e = exact.state().base || {}, calc = { str: p.str, dex: p.dex, int: p.int, life: p.life, mana: p.mana, spirit: e.Spirit, fire: p.fire, cold: p.cold, lightning: p.lightning, chaos: p.chaos };
  return Object.entries(calc).filter(([k, v]) => hero[k] != null && Number.isFinite(v)).map(([key, v]) => ({ key, name: sync.NAMES[key], game: hero[key], calc: Math.round(v), off: Math.abs(hero[key] - v) > (key === "life" || key === "mana" ? Math.max(2, v * 0.01) : 1) }));
}
// Что выбрано на новых узлах с выбором характеристики.
function settlePicks() {
  if (!build || profile.manual || !exact.state().ready || !build.talents) return false;
  const e = exact.state().base, next = fresh.settle(learnt[owner] || {}, activeTalents(learnt[owner], build.talents), record().scan.hero, { str: e.Str, dex: e.Dex, int: e.Int });
  if (!next) return false;
  learnt[owner] = cleanTalents(next);
  saveMarks();
  return true;
}
function readSkillPanel(r) {
  const skills = build.fileSkills || build.skills, names = skills.map((s) => [gem(s.name), s.name]), engine = exact.gemLevels();
  if (!engine) return { said: "ждём расчёт", text: "Ещё считаю персонажа. Нажми через минуту" };
  const seen = panels.skills(r.passes, names, Object.values(GEMS)), log = { seen, strange: seen.strange };
  if (seen.strange > seen.length) return { ...log, said: "другой персонаж", text: "Этих умений нет у персонажа из файла. Если умения новые, нужен импорт. Ничего не менял" };
  const sure = asking.who === owner && Date.now() - asking.at < 12e4 ? asking.gems : {}, got = fresh.putGems(seen, { skills, engine, scan: record().scan, at: Date.now(), sure }), unsure = Object.keys(got.ask);
  asking = { who: owner, at: Date.now(), gems: got.ask };
  if (!got.up.length && !got.same && !got.low.length && !unsure.length) return { ...log, said: "не прочитал", text: "Панель умений вижу, а уровни не разобрал. Нажми ещё раз" };
  setScan(got.scan);
  layGems();
  const say = (list) => list.map((x) => `«${gem(x.name || x)}»${x.level ? ` ${x.level}` : ""}`).join(", ");
  return { ...log, said: "умения", text: [unsure.length ? `${got.item ? "Все умения выше. Новая вещь? Отметь её через " + profile.wearKey : `Большой рост: ${say(unsure)}`}. Если это камни, нажми ещё раз` : "", got.up.length ? `Обновил уровни: ${say(got.up)}` : got.same ? "Уровни умений те же" : "", got.low.length ? `В игре ниже, чем в расчёте: ${say(got.low)}. Отметь новые вещи через ${profile.wearKey}` : "", got.unread.length ? `Не разобрал: ${say(got.unread)}` : "", "Остальные умения: прокрути список и нажми ещё раз"].filter(Boolean).join(". ") };
}
async function readTreePanel(askTree, mine) {
  const nodes = exact.map();
  if (!build.talents || !nodes) return { said: "дерева ещё нет", text: engine ? "Ещё загружаю дерево. Нажми через минуту" : "Для дерева нужен Path of Building на этом компьютере: из него беру, где какой талант" };
  const talents = build.talents, have = fresh.takenNow(talents, learnt[owner], record().scan), r = await askTree({ nodes, have, last: treeView }), t = r.tree;
  if (!t) return { said: "сбой", error: r.error, text: "Не смог разобрать дерево. Нажми ещё раз" };
  const log = { view: t.view && { s: t.view.s, z: t.view.z }, seen: t.seen, still: t.still, lit: t.lit };
  if (t.view) treeView = { s: t.view.s, h: t.view.h };
  if (t.error) return { ...log, said: t.error, text: { place: "Не узнал это место дерева. Отдали дерево колесом до конца и нажми ещё раз", few: "Твоих талантов на экране почти нет. Сдвинь дерево к ним и нажми ещё раз", strange: "Дерево на экране не похоже на твоё. Если таланты сброшены, нужен новый импорт. Ничего не менял" }[t.error] };
  // Пока читали, персонажа сменили или пришёл новый импорт: это уже не про него.
  if (!mine() || build.talents !== talents) return { ...log, said: "персонаж сменился", text: "Данные персонажа сменились, пока читал. Нажми ещё раз" };
  const put = fresh.putTree(t, { talents, marks: learnt[owner], scan: record().scan, nodes, at: Date.now() });
  learnt[owner] = cleanTalents(put.marks);
  saveMarks();
  setScan(put.scan);
  const left = treeNow().behind, n = (x) => fresh.MANY(x, "талант", "таланта", "талантов"), free = t.added.filter((id) => put.marks[id]?.guess).length;
  return { ...log, said: "дерево", added: t.added.length, removed: t.removed.length, text: [t.added.length || t.removed.length ? [t.added.length ? `Новых: ${n(t.added.length)}` : "", t.removed.length ? `снято: ${n(t.removed.length)}` : ""].filter(Boolean).join(", ") : "Новых талантов здесь нет", t.doubt ? "Часть дерева закрыта чужим окном, снятых не считал" : "",
    left ? `Ещё до ${left} не вижу: отдали дерево до конца, сдвинь и нажми ещё раз` : "", free ? "Чтобы узнать выбранную характеристику, открой панель героя и нажми ещё раз" : ""].filter(Boolean).join(". ") };
}
// Вернуть то, что было в файле. kind: «hero», «tree» или «gems».
ipcMain.handle("scanUndo", (_, kind) => {
  if (!build) return;
  const { scan, check } = record();
  if (kind === "hero") setScan({ ...scan, hero: null }, check && check.at === scan.hero?.at ? { check: null } : {});
  if (kind === "gems") { setScan({ ...scan, gems: {}, gemsAt: 0 }); layGems(); }
  if (kind === "tree") { const back = fresh.undoTree(scan, learnt[owner]); learnt[owner] = back.marks; saveMarks(); setScan(back.scan); }
  pushCharacter();
});
let again = null; // как перерисовать то, что сейчас на экране
// Вещь не для этого билда: своей оценки нет, но чужим она может быть нужна, и об этом надо сказать.
function showOther(item, at) {
  const r = { name: item.name, base: item.base, rarity: item.rarity, icon: "other", stats: [], facts: [], slot: "", grade: "unknown", loot: true };
  again = () => showOther(item, shownAt);
  const value = valued(item);
  show({ ...r, foreign: true, sold: !!asks.get(item), advice: value.sale, market: value }, at);
}

// Одно нажатие игрока: одно Ctrl+C и одно чтение буфера. Обе клавиши берут вещь под курсором заново,
// поэтому отметить прошлую вещь вместо этой нельзя.
async function copyUnderCursor(key) {
  const r = await copyItem({ active: gameActive, press: win.pressCopy, stamp: win.clipboardStamp, hasText: win.clipboardHasText, read: () => clipboard.readText(), sleep });
  journal({ key, reason: r.reason, ...(r.reason === "item" ? { ask: trade.priceLine(r.text) } : {}), ...r.log });
  // Посторонний текст на диск не попадает, нераспознанная вещь только с разрешения.
  if (r.reason === "item" || (r.reason === "unknown" && profile.saveUnknown)) saveText("last-item.txt", r.text);
  return r;
}
// Цена продавца из того же копирования. На карточке верим только прочитанной сейчас. В истории рядом с ценой стоит, когда её видели.
const valued = (item) => { const ask = asks.get(item) || null; return appraise(item, market, Date.now(), ask, trade.inExalted(ask, market.rates(), market.priceOf)); };
const onKey = (use, key, loot) => async () => {
  if (busy || moving) return;
  lens.hide();
  busy = true;
  again = null;
  lastSent = ""; // на каждое нажатие карточку показываем заново, даже с теми же словами
  const at = Date.now();
  try {
    const r = await copyUnderCursor(key);
    if (r.reason === "away") return hide();
    if (r.reason !== "item") return show({ error: ERRORS[r.reason] });
    try { const thing = readLoot(r.text); if (thing) loot(thing); else { const item = parseItem(r.text), ask = trade.askOf(r.text); if (item && ask) asks.set(item, ask); timing = key === profile.hotkey ? { at, read: Date.now() - at } : null; await use(item); } }
    catch (e) { journal({ error: String(e.stack || e) }); show({ error: "Не смог разобрать эту вещь. Её текст лежит в last-item.txt рядом с программой" }); }
  } finally { busy = false; }
};
const gameActive = () => win.activeTitle() === GAME;
// Вкладка официального сайта в любом браузере: её название стоит в заголовке окна.
// Видео, чаты и чужие справочники об игре не трогаем: там F4 нужна самому браузеру.
const OTHER = /YouTube|Twitch|Reddit|Discord|Telegram|Steam|Mobalytics|Maxroll|poe2?db|poe\.ninja|wiki|Path of Building|Google (Search|Поиск)|Поиск в Google|Яндекс(:| нашёл| Поиск)/i;
const siteActive = () => { const t = win.activeTitle(); return t !== GAME && /Path of Exile/i.test(t) && !OTHER.test(t); };
function saveText(name, text) {
  try { (name.endsWith(".json") ? write : fs.writeFileSync)(path.join(home, name), text); } catch (e) { console.error(e); }
}
// Журнал нажатий без содержимого буфера, хранит последние 200 строк.
const history = [];
function journal(entry) {
  history.push(`${new Date().toISOString()} ${app.getVersion()} ${JSON.stringify(entry)}`);
  saveText("log.txt", `${history.slice(-200).join("\n")}\n`);
}
// Надетая вещь изменилась: в неё вставили руну, добавили гнездо или поменяли свойство. Запоминаем сами, но только если это точно она.
// Вещь из файла Path of Building сверяем через её запись из игры.
let renewed = null;
function renewWorn(item) {
  renewed = null;
  if (!item?.slot || isFlask(item.slot)) return null;
  const mine = active(marks, build?.worn || []), hits = worn().filter((w) => w.slot === item.slot).map((w) => {
    const own = mine.find(([p]) => p === w.place)?.[1].item, was = own || (seen.find((s) => sameItem(s.item, w)) || seen.find((s) => sameBody(s.item, w)))?.item;
    return was && surely(was, item) ? { w, what: own ? changedIn(own, item) : sameItem(w, item) ? "" : sameBody(w, item) ? "runes" : "mods" } : null;
  }).filter(Boolean);
  if (hits.length !== 1 || !hits[0].what) return null;
  const { w, what } = hits[0];
  setMarks(renew(marks, w.place, item, build?.worn || [], build?.time || 0), !build || profile.manual ? swap(gear(profile), w, item) : null);
  journal({ renewed: w.place, what });
  return (renewed = { item, what, say: what === "runes" ? "Новые руны учтены" : "Перемены учтены" });
}
// F5 на слабой вещи из сумки: говорим, что теперь на персонаже, и даём вернуть прежнюю той же клавишей.
const SLIP = 20, SLIP_TIME = 120e3; // процент потери и сколько ждём второе нажатие
let slip = null;
const slipOn = (item) => (slip?.warned && Date.now() - slip.at < SLIP_TIME && marks[slip.place] && sameItem(marks[slip.place].item, item) && worn().some((w) => w.place === slip.place && sameItem(w, item)) ? slip : null);
const sharp = (was, now) => [["урон", was.damage, now.damage], ["живучесть", was.endure, now.endure]].filter(([, a, b]) => a > 0 && b != null && b <= a * (1 - SLIP / 100)).map(([name, from, to]) => ({ name, from, to }));
// Числа до F5 известны, новые приходят, когда движок перечитает персонажа.
function checkSlip() {
  const b = exact.state();
  if (!slip?.was || !b.ready || !shownAt || last?.placed !== slip.at) return;
  const fell = sharp(slip.was, { damage: b.base.CombinedDPS, endure: b.base.TotalEHP });
  slip.was = null;
  if (!fell.length) return;
  slip.warned = true;
  show({ ...last, slip: { name: slip.name, fell } }, shownAt);
}
function slipBack(item) {
  const { place, name, kit } = slip;
  slip = null;
  unwear(place);
  if (kit) { profile.drafts = { ...profile.drafts, [owner]: kit }; store(); }
  updateExact();
  journal({ back: place });
  returned = { item, say: `На тебе снова «${name}»` };
  return judgeItem(item); // вещь под курсором по-прежнему ждёт оценки
}
let returned = null;
// Одно F5 на вещи сильно слабее надетой ничего не меняет: чаще это промах мимо F4. Показываем оценку и ждём второго нажатия.
// Вещь из нового набора надевают осознанно, её не переспрашиваем.
const SURE_TIME = 60e3, WAIT_WEAR = 700;
let doubted = null;
const doubt = (item) => !!doubted && Date.now() - doubted.at < SURE_TIME && sameItem(doubted.item, item);
async function weaker(item) {
  if (item.slot === "jewel" || isFlask(item.slot) || !exact.state().ready) return false;
  if (named(worn()).some((w) => sameItem(w, item) || sameBody(w, item) || reforged(w, item)) || Object.values(draft()).some((id) => sameItem(itemById(id), item))) return false;
  let rec = seen.find((s) => sameItem(s.item, item))?.item;
  if (!rec || !exact.get(rec)) {
    seen = remember(seen, rec = item);
    updateExact();
    if (pending(item)) await hold(item, WAIT_WEAR);
  }
  const place = spotFor(rec), r = exact.get(rec), e = place && r?.exact && r.places.find((x) => x.place === place);
  return !!e && worn().some((w) => w.place === place) && sharp(e.was, e.now).length > 0;
}
// Ждём ответ движка про эту вещь, но не дольше ms.
async function hold(item, ms) {
  await new Promise((go) => { held = { item, go }; setTimeout(go, ms); });
  held = null;
}
// «Было и стало»: прежний вид вещи держим, пока её не изменят снова, чтобы повторное F4 не стёрло ответ.
let forged = null;
function noteForge(item) {
  const got = forge.previous(seen, item, Date.now(), asks.get(item));
  if (got) forged = { ...got, item, at: Date.now() };
  else if (forged && Date.now() - forged.at < forge.LATELY && !forge.diff(forged.item, item) && forged.item.slot === item.slot && forged.item.name === item.name) forged.item = item;
  else forged = null;
}
// Старый и новый вид движок примеряет на одно и то же место, поэтому неважно, надета вещь или нет.
function forgeShown(item, at) {
  if (forged?.item !== item) return null;
  const place = (forged.place ||= at || (PLACES[item.slot] || [])[0]), { old, change } = forged;
  if (!place || isFlask(item.slot)) return { change };
  if (!exact.state().ready) return { change, waiting: exact.state().busy };
  const key = JSON.stringify([idOf(old), idOf(item), place, laterPenalty()]);
  exact.askOutfit("forge", key, laterPenalty(), (compare) => outfit.measure({ set: { [place]: -1 }, extra: -2, places: [place] }, compare), (id) => (id === -1 ? old : item));
  const got = exact.outfit("forge", key);
  if (got === "wait") return { change, waiting: true };
  const e = got?.picks?.[0]?.e;
  return { change, ...(e ? forge.verdict(e, profile, linesOf(item, exact.get(item)?.missed || []).filter((t) => change.came.includes(t) || change.moved.some((m) => m.text === t))) : {}) };
}
async function judgeItem(item) {
  if (took !== item) took = null;
  renewWorn(item);
  const result = judge(item, current(), named(worn()));
  if (item?.slot === "bow" && item.props.aps && result.compare?.text === "Это сейчас на тебе") {
    const { phys = 0, ele = 0, aps } = item.props;
    profile.bow = { name: (worn().find((w) => sameItem(w, item)) || item).name, phys, ele, aps };
    store();
  }
  if (!result.error) {
    noteForge(item);
    const next = remember(seen, item);
    const id = next[next.length - 1].id;
    if (rank([next[next.length - 1]], current(), worn()).length) latest = id;
    seen = next; // надетую тоже помним: по ней узнаём русское имя
    updateExact();
    // Запись на диск и окно персонажа подождут, пока появится карточка.
    setTimeout(() => setSeen(seen), 50);
  }
  if (result.error) { const m = item && valued(item); return m && !item.slot ? showOther(item) : show(m ? { ...result, market: m } : result); }
  recent = item.slot;
  slow = timing && { item, at: timing.at };
  // Одна вещь считается быстро: даём движку мгновение, чтобы карточка появилась сразу с ответом и не мигала.
  if (exact.state().ready && pending(item)) await hold(item, WAIT_ANSWER);
  shownAt = screen.getCursorScreenPoint();
  draw(item);
}
const WAIT_ANSWER = 90;
// Уточнения уже готовой карточки собираем в одно, а ответ на «Считаю…» показываем сразу.
let redrawing = null;
function redraw() {
  if (last.waiting) return draw(last.source);
  redrawing ||= setTimeout(() => { redrawing = null; if (shownAt && last?.source && !held) draw(last.source); }, 300);
}
// Карточка вещи из списка просмотренных. Когда готов точный расчёт, рисуем её ещё раз.
function draw(item) {
  // Вещи других мест на этот ответ не влияют, незачем пересчитывать и их.
  again = redraw;
  const near = judged(live().filter((s) => s.item.slot === item.slot)), found = near.find((x) => seen.find((s) => s.id === x.id)?.item === item);
  const on = named(worn()).find((w) => sameItem(w, item));
  const result = { ...(found || (on ? wornCard(on, item, near) : judge(item, current(), named(worn())))), wearKey: profile.wearKey, fresh: freshness() };
  // Надетую вещь с новыми рунами соперницей самой себе не считаем.
  const own = !on && !result.error && named(worn()).find((w) => w.slot === item.slot && sameBody(w, item)), spot = on || own || named(worn()).find((w) => reforged(w, item)), turned = result.error ? null : forgeShown(item, spot?.place || result.compare?.place);
  if (own) Object.assign(result, { compare: null, runes: null, waiting: false, sure: null, advice: { label: "Это твоя вещь", why: `руны в ней изменились. Нажми ${profile.wearKey}, и я их учту`, tone: "good", go: false } });
  // Имя, основа и уровень те же, но разошлось многое. Сами не решаем, её ли это новый вид.
  else if (!on && !result.error && named(worn()).some((w) => reforged(w, item))) Object.assign(result, { compare: null, runes: null, waiting: false, sure: null, advice: { label: "Похоже, твоя вещь", why: `свойства в ней изменились. Если она на тебе, нажми ${profile.wearKey}`, tone: "good", go: false } });
  const place = result.compare?.place || on?.place;
  if (!on && result.compare?.exact) askFit(item, place);
  // Надетая вещь с пустыми гнёздами: напоминаем, а что вставлять, считает вкладка «Руны».
  const holes = on && profile.runeSkip[on.place] !== on.name ? emptyIn(on) || 0 : 0;
  const mount = holes ? mountFor(item, on.place) : null, hope = result.error || result.counting ? null : upgrade(item, result, place);
  // Сферы и руны разные вещи: совет не тратить сферы не должен отговаривать от руны.
  const potential = hope && holes && hope.tone === "trash" ? { ...hope, why: `${hope.why}. Руны это не касается, её вставь` } : hope;
  const mine = seen.find((s) => s.item === item)?.have;
  // Сравнили ещё не со всеми соперницами этого места или не посчитали руны: слово может смениться, и это видно.
  if (!on && !result.error && !result.waiting && result.advice && result.compare?.exact && (result.unfitted || near.some((x) => x.waiting))) result.advice = { ...result.advice, early: true };
  const fresh = on || result.error ? null : draftFor(item, seen.find((s) => s.item === item));
  show({ ...result, forged: turned, ...(fresh?.view ? { compare: fresh.view, runes: null, waiting: false } : {}), draft: fresh, slip: on && slipOn(item) ? { name: slip.name } : null, ask: !on && doubt(item), sold: !on && !!asks.get(item), have: !on && returned?.item === item ? returned.say : on ? (renewed?.item === item ? renewed.say : "") : mine && mine !== "shop" ? `${took === item ? "Отмечено: " : ""}${stock.SAY[mine]}` : "", holes, mount, potential, owned: !!on || ["yes", "stash", "later"].includes(mine), rule: runes.empty(item) ? runes.ruleOf(item) : "", runes: result.runes && { ...result.runes, cost: runesCost(result.runes.put) }, market: valued(item), source: item }, shownAt);
  // В журнал: через сколько после нажатия готовы руны и ответ про улучшение.
  if (slow?.item !== item) return;
  const o = options(item, current()), list = (item.slot === "jewel" || (o && !o.stop)) && place && exact.get(item)?.exact && (item.slot === "jewel" || !exact.get(item).missed.length) && variants(item, o);
  const fit = !on && result.compare?.exact && fitOrder(item, place), ms = Date.now() - slow.at;
  if (slow.runes == null && (holes ? mount && mount !== "wait" : fit && exact.fitKey(item) === fit.key)) slow.runes = ms;
  if (slow.upgrade == null && list && exact.upgrade(item, print(o))) slow.upgrade = ms;
  if (!result.waiting && (slow.runes != null || !(holes || fit)) && (slow.upgrade != null || !list)) { const { item: done, at, ...rest } = slow; slow = null; if (Object.keys(rest).length) journal({ later: { ...rest, ...exact.cost(item) } }); }
}
// F6: вещь есть у игрока, но не надета. Отметку «в сундуке» или «на будущее» не меняем: она точнее.
let took = null;
async function haveItem(item) {
  const result = judge(item, current(), named(worn()));
  if (result.error) return show(result);
  seen = remember(seen, item);
  const s = seen.at(-1);
  // Вещь с ценой торговца в набор кладём, но своей не называем: она ещё не куплена.
  if (!stock.owned(s) && !asks.get(item)) seen = stock.put(seen, [s.id], "yes");
  if (!named(worn()).some((w) => sameItem(w, item))) { profile.drafts = { ...profile.drafts, [owner]: outfit.add(draft(), { id: s.id, item }, bought()) }; store(); }
  undoHave = null;
  took = item;
  await judgeItem(item);
}
// Пользу свойств движок ещё меряет: надетая вещь не «непонятая», а недосчитанная.
function counted(r) {
  const s = exact.state(), own = r.rarity !== "unique" && r.slot !== "jewel" && !isFlask(r.slot) && !GUIDES[profile.target]?.weights;
  const still = own && (s.busy || (s.ready && !exact.room() && !exact.roomPart().some((g) => g.slot === r.slot)));
  return still ? { ...r, counting: true } : r;
}
// Надетая вещь: та же оценка и тот же совет, что в окне.
const wornCard = (on, item, rivals) => wornView(item, on.place, counted(judge(item, current(), [on])), rivals, exact.state().wornMissed?.[on.place], inSet(on.place), goalOf(current()), exact.get(item)?.idle);
// На что это место меняется в посчитанном комплекте.
const inSet = (place, r = setsShown()) => r?.list?.filter((s) => !s.faint).flatMap((s) => s.items).find((i) => i.place === place)?.name;
// Строка о том, стоит ли вкладываться. Точные числа приходят чуть позже и обновляют карточку.
function upgrade(item, r, place) {
  const p = current(), o = options(item, p), sure = exact.get(item);
  const jewel = item.slot === "jewel";
  if ((jewel || (o && !o.stop)) && place && sure?.exact && (jewel || !sure.missed.length)) {
    const list = variants(item, o);
    if (list) exact.askUpgrade(item, place, list, jewel ? item.mods.length : 0, print(o));
  }
  return potential(item, r, p, exact.upgrade(item, print(o)));
}
function upgradeFor(id) {
  const s = seen.find((x) => x.id === id), r = s && rank(seen, current(), named(worn()), known(), exact.get).find((x) => x.id === id);
  return r ? upgrade(s.item, r, r.compare?.place) : null;
}
// Меняет вид уже показанной карточки. Игру и буфер не трогает.
function toggleView() {
  if (!shownAt || busy) return;
  profile.full = !profile.full;
  store();
  pushCharacter();
  send();
}
// Персонаж, каким он выйдет на карты: сопротивления со штрафом после кампании, а удары и мана из последнего расчёта движка.
let mapGroup = 0; // группа уровней последнего прочитанного путевого камня
function onMaps() {
  const p = current(), e = exact.state().base, drop = profile.stage === "leveling" ? STAGES.leveling.penalty - STAGES.farmer.penalty : 0, n = e && !profile.manual && exact.numbers(e);
  return { later: drop !== 0, before: { fire: p.fire, cold: p.cold, lightning: p.lightning, chaos: p.chaos }, charms: worn().filter((w) => w.slot === "charm").map(baseOf).filter(Boolean), resists: { fire: p.fire - drop, cold: p.cold - drop, lightning: p.lightning - drop, chaos: p.chaos }, level: p.level, caps: p.caps,
    hits: n?.hits || null, measured: n ? { fire: n.fire, cold: n.cold, lightning: n.lightning, chaos: n.chaos } : null, mana: n?.mana || null, evade: n ? n.evade : null };
}
// «Отчего умер». Здесь сопротивления нынешнего этапа: умер он сейчас, а не после кампании.
function deathShown(found, list, on) {
  const deaths = profile.deaths[owner] || [], last = deaths.at(-1), p = current(), { hits, caps } = onMaps();
  return { causes: Object.entries(death.CAUSES).map(([id, c]) => ({ id, name: c.name })), at: last?.at || null, told: last ? death.explain(last.cause, { me: { hits, caps, resists: p, life: p.life }, ranked: found, worn: on, seen: list, charms: exact.state().base?.CharmLimit ?? null, deaths }) : null };
}
ipcMain.handle("died", (_, cause) => {
  const old = profile.deaths[owner] || [], now = Date.now();
  if (cause !== null && !Object.hasOwn(death.CAUSES, cause)) return;
  // Передумал в течение минуты: это та же смерть. null убирает последнюю запись.
  const rest = cause === null || (old.length && now - old.at(-1).at < 60e3) ? old.slice(0, -1) : old;
  profile.deaths = { ...profile.deaths, [owner]: cause === null ? rest : [...rest, { cause, at: now }].slice(-death.KEEP) };
  store();
  pushCharacter();
});
// Строка поиска для тайника: пишем в буфер только по кнопке.
ipcMain.handle("mapSearch", (_, group, copy) => {
  const r = waystone.search(onMaps(), [0, 1, 2, 3].includes(group) ? group : mapGroup);
  if (copy && r.line) clipboard.writeText(r.line);
  return r;
});
// Куда руне на карточке: свободные гнёзда, первым место, которое менять не скоро, и места, куда её ставит расчёт рун.
function socketHint(thing) {
  const { list, holes } = holesNow(), gains = Object.fromEntries((exact.room() || []).map((x) => [x.place, gain(x, aimNow())])), r = runesShown().result, slotAt = Object.fromEntries(list.map((x) => [x.place, x.slot]));
  const best = r && !r.error && !r.busy && (r.variants || []).find((v) => v.key === r.picked) || null;
  return { holes: list.filter((x) => holes[x.place]).sort((a, b) => (gains[a.place] || 0) - (gains[b.place] || 0)).map(({ place, slot }) => ({ place, slot })),
    plan: best ? best.places.filter((x) => x.runes.some((y) => y.name === thing.ru)).map((x) => slotAt[x.place]) : null };
}
// Валюта, руны, камни умений и путевые камни: показываем подсказку и нигде не запоминаем.
function hintLoot(thing, at) {
  again = () => hintLoot(thing, shownAt);
  const p = current(), me = onMaps();
  if (thing.kind === "map" && thing.tier) mapGroup = waystone.groupOf(thing.tier);
  show({ ...judgeLoot(thing, { ...me, ...(thing.kind === "rune" ? socketHint(thing) : {}), worn: named(worn()), profile: p, gems: adviseGems(exact.gems(), profile.keep) }), market: appraiseLoot(thing, market) }, at);
}
async function wearItem(item) {
  const result = judge(item, current(), named(worn()));
  if (result.error) return show(result);
  recent = item.slot;
  // У вещи торговца стоит цена, у надетой её не бывает: показываем оценку, надетое не трогаем.
  if (asks.get(item) && !named(worn()).some((w) => sameItem(w, item))) { journal({ notWorn: item.slot }); return judgeItem(item); }
  if (slipOn(item)) return slipBack(item);
  const sureOf = doubt(item);
  doubted = null;
  if (!sureOf && await weaker(item)) { doubted = { item, at: Date.now() }; journal({ doubt: item.slot }); return judgeItem(item); }
  const numbers = exact.state().base, kit = profile.drafts[owner], had = holesNow().list, news = renewWorn(item), rec = !news && seen.find((s) => sameItem(s.item, item))?.item;
  const sure = rec && rank([{ id: 1, item: rec }], current(), named(worn()), known(), exact.get)[0]?.compare;
  const before = named(worn()), forged = before.find((w) => reforged(w, item)), done = wear(item, forged?.place);
  if (done?.why) return show({ error: done.why });
  const was = !done && worn().find((w) => sameItem(w, item));
  // Отмеченная раньше запись про гнёзда могла не знать: меняем её на прочитанную сейчас.
  if (was && marks[was.place] && sameItem(marks[was.place].item, item)) setMarks({ ...marks, [was.place]: { ...marks[was.place], item } });
  // Прочитанное по F5 помним так же, как по F4: по этой записи узнаём гнёзда и русское имя.
  seen = remember(seen, item);
  keepWorn([item, done && !done.both && !forged && done.old]);
  if (done && forged?.place === done.place) retire(done.old);
  // Надетое в новом наборе больше не нужно: оно и так в расчёте.
  profile.drafts = { ...profile.drafts, [owner]: Object.fromEntries(Object.entries(draft()).filter(([, id]) => !sameItem(itemById(id), item))) };
  setSeen(seen);
  updateExact();
  const old = was && had.find((x) => x.place === was.place), now = was && holesNow().list.find((x) => x.place === was.place);
  const holes = now && now.empty != null && now.empty !== old?.empty ? now.empty : null;
  // Имя снятой вещи русское, если её уже видели в игре.
  const gone = done && !done.both && before.find((w) => w.place === done.place);
  slip = done && !done.both && !forged && gone && gone.name !== item.name && item.slot !== "jewel" && !isFlask(item.slot) ? { place: done.place, at: Date.now(), name: gone.name, kit, was: numbers ? { damage: numbers.CombinedDPS, endure: numbers.TotalEHP } : null } : null;
  // Ответ карточки F4 уже посчитан: говорим сразу, не дожидаясь перезагрузки персонажа.
  // Подтвердили вторым нажатием или надели купленное из нового набора: лишнее F5 прежнюю вещь не возвращает.
  if (sureOf || Object.values(kit || {}).some((id) => sameItem(itemById(id), item))) slip = null;
  const fell = slip && sure?.exact?.was && sure.exact.now && sure.place === done.place ? sharp(sure.exact.was, sure.exact.now) : null;
  if (fell) { slip.was = null; slip.warned = fell.length > 0; }
  show({ ...judge(item, current(), named(worn())), placed: slip?.at, slip: fell?.length ? { name: slip.name, fell } : null, wearKey: profile.wearKey, worn: done || (news && news.what !== "holes") ? "new" : "already", holes: holes ?? undefined, both: done?.both?.name, instead: news ? item.name : gone?.name,
    left: done && PAIR[done.place] && named(worn()).find((w) => w.place === PAIR[done.place])?.name });
}

function disarm() {
  armed.forEach((k) => globalShortcut.unregister(k));
  armed = [];
  armedFor = "";
}
let armedFor = "";
// В игре работают все клавиши, на сайте торговли только клавиша оценки.
function arm(where) {
  if (armedFor !== where) disarm();
  armedFor = where;
  for (const [key, run] of where === "site" ? [[profile.hotkey, onSite]] : [[profile.hotkey, onKey(judgeItem, profile.hotkey, hintLoot)], [profile.wearKey, onKey(wearItem, profile.wearKey, () => show({ error: `Это не надевают. Подсказку даст ${profile.hotkey}` }))], [profile.haveKey, onKey(haveItem, profile.haveKey, () => show({ error: `Отмечаю только вещи, которые надевают. Подсказку даст ${profile.hotkey}` }))], [profile.viewKey, toggleView], [profile.listKey, readList]]) {
    if (armed.includes(key) || failed.has(key)) continue;
    if (globalShortcut.register(key, run)) { armed.push(key); continue; }
    failed.add(key);
    tray.displayBalloon({ title: "Клавиша занята", content: `${key} уже использует другая программа. Выбери другую в настройках.` });
  }
}
function watchGame() {
  const active = gameActive();
  const where = active ? "game" : siteActive() ? "site" : "";
  if (shownAt && armedFor !== where) hide();
  if (where) arm(where); else if (armed.length) disarm();
  // Ответ о странице держим: пока считаем и ещё десять секунд, чтобы успеть прочитать цену и продавца.
  if (shownAt && !(last?.site && (answeredAt == null || Date.now() - answeredAt < 10e3))) {
    const p = screen.getCursorScreenPoint();
    if (Math.hypot(p.x - shownAt.x, p.y - shownAt.y) > 40) hide();
  }
}

// Всё, что окно делает само, без нажатий. Полный обход папок дорогой, поэтому он редкий,
// а за выбранным файлом следим по времени изменения.
let scannedAt = 0;
function checkBuild() {
  if (profile.own.some((b) => b.file)) updateOthers(); // свой билд тоже могли пересохранить
  let time = 0;
  try { time = build && fs.statSync(build.file).mtimeMs; } catch { /* файл убрали: обойдём папки */ }
  if (build && time === build.time && Date.now() - scannedAt < 20e3) return;
  if (!build && Date.now() - scannedAt < 10e3) return;
  scannedAt = Date.now();
  refreshBuild();
}
function watch() {
  setInterval(checkBuild, 3000);
  followLog();
  setInterval(followLog, 3000);
  market.refresh();
  setInterval(() => market.refresh(), 60e3); // сам решает, пора ли: в сеть ходит раз в час
  if (!win) return;
  // Часто смотрим, только пока карточка на экране: её надо убрать, когда курсор ушёл с вещи.
  const step = () => { watchGame(); setTimeout(step, shownAt ? 150 : 500); };
  step();
}

function createTray() {
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, "icon.png")));
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: "Мой персонаж и клавиша", click: openSettings },
    { label: "Цены из интернета", type: "checkbox", checked: profile.prices, click: (x) => { profile.prices = x.checked; store(); market.setOff(!x.checked); market.refresh(); } },
    { type: "separator" },
    { label: "Выход", click: () => app.quit() },
  ]));
  tray.on("click", openSettings);
  tray.setToolTip("Оценка вещей PoE 2");
}

ipcMain.on("size", (_, s) => { if (Number.isFinite(s?.w) && Number.isFinite(s?.h)) { if (timing && timing.fonts == null) Object.assign(timing, { fonts: s.fonts, draw: s.draw }); place(Math.ceil(s.w), Math.ceil(s.h)); } });
ipcMain.handle("character", () => character());
ipcMain.handle("look", (_, slot) => { eye = PLACES[slot] ? slot : ""; });
ipcMain.handle("save", (_, raw) => {
  disarm();
  failed.clear();
  // Сохранил цифры, значит сверил их.
  const checked = raw && Object.keys(LIMITS).some((k) => k in raw) ? { numbersAt: Date.now() } : null;
  const before = profile.stage;
  if (owner && raw && "levelNow" in raw) { const { levelNow, ...rest } = raw, n = Math.round(Number(levelNow)); raw = { ...rest, levels: { ...profile.levels, [owner]: n >= 1 && n <= 100 ? n : 0 } }; if (n < logged()) setGrown({ no: profile.grown[owner].level }); } // слово игрока главнее журнала
  // Сначала меняем билд: остальное в этой же просьбе относится уже к нему.
  const chosen = builder.choose(profile, raw?.target ?? profile.target);
  if (raw?.mix || raw?.custom) { const { mix, custom, ...rest } = raw, next = mixes.change(chosen, mix || { w: mixes.fromCustom({ ...chosen.custom, ...custom }) }); raw = { ...rest, ...(mix ? next : next && { mixes: next.mixes, mixId: next.mixId }) }; }
  // Прежнее окно меняет «focus». У своей цели приходят только изменённые оси.
  profile = cleanProfile({ ...chosen, ...(raw?.focus && !raw.aim ? { aim: raw.focus } : {}), ...raw, ...(plainObject(raw?.locks) ? { locks: { ...chosen.locks, ...raw.locks } } : {}), ...checked });
  // Этап сменил сам игрок: журнал его больше не трогает.
  if (profile.stage !== before) { if (!checked) shiftStage(before); if (owner && profile.grown[owner]) setGrown({ stay: profile.stage === "leveling", moved: 0 }); }
  const r = store();
  zoomed();
  refreshBuild();
  pushCharacter();
  return r;
});
ipcMain.handle("wear", (_, id, place) => { const s = seen.find((x) => x.id === id), forged = s && named(worn()).find((w) => (!place || w.place === place) && reforged(w, s.item)), r = s && wear(s.item, place || forged?.place); if (r?.marks) { keepWorn([s.item, !r.both && !forged && r.old]); if (forged) retire(r.old); setSeen(seen); } });
// «Не согласен»: отчёт о вещи только в буфер и только по нажатию. Имя персонажа, файла и пользователя Windows вычёркиваем.
ipcMain.handle("disagree", (_, id, reason) => {
  const s = seen.find((x) => x.id === id), row = s && Object.hasOwn(REASONS, reason) && judged([s])[0];
  if (!row) return null;
  let user = ""; try { user = require("os").userInfo().username; } catch { /* имя узнать не вышло, пути всё равно вычищены */ }
  const text = report({ reason, version: require("../package.json").version, skill: exact.state().skill, level: current().level, item: s.item, row, ask: s.ask, profile, names: [user, owner, build?.name, path.parse(build?.name || "").name, ...profile.own.map((b) => b.name)] });
  clipboard.writeText(text);
  return text;
});
ipcMain.handle("have", (_, ids, have) => { const list = [].concat(ids).filter((id) => seen.some((s) => s.id === id)); if (list.length) setHave(list, have); });
// Место нового набора: id вещи, null вернуть надетое. Без места набор очищаем.
ipcMain.handle("draft", (_, place, id) => setDraft(place ? outfit.put(draft(), String(place), Number.isInteger(id) ? id : null) : {}));
ipcMain.handle("snap", (_, op = {}) => {
  const on = named(worn()), base = exact.state().base, list = mySnaps();
  if (op.look != null) { const was = snapping; snapping = !!op.look; if (snapping && !was) pushCharacter(); return { ok: true }; }
  if (op.open != null) { snapAt = op.open; pushCharacter(); return { ok: true }; }
  if (op.remove != null) { const r = setSnaps(list.filter((s) => s.id !== op.remove)); pushCharacter(); return r; }
  if (!owner || profile.manual) return { ok: false, error: "нужен персонаж из Path of Building" };
  const next = snaps.add(list, { items: on, numbers: base ? exact.numbers(base) : null, level: levelNow(), skill: exact.state().skill || "", stage: profile.stage, name: String(op.name || "") });
  if (!next) return { ok: false, error: on.length ? `сохранено уже ${snaps.LIMIT}, сначала удали лишнюю` : "на персонаже нет вещей" };
  snapAt = next.at(-1).id;
  const r = setSnaps(next);
  pushCharacter();
  return r;
});
ipcMain.handle("undoHave", () => {
  if (!undoHave) return;
  // Если вещь с тех пор отметили по-другому, новая отметка вернее. А просто увиденная снова наличия не знает: возвращаем.
  const { have: to, at } = undoHave, was = new Map(undoHave.was.map((x) => [x.id, x]));
  undoHave = null;
  setSeen(seen.map((s) => { const w = was.get(s.id); if (!w || (s.have && (s.have !== to || s.haveAt !== at))) return s; const { have, haveAt, haveBy, ...rest } = s; return Object.assign(rest, Object.fromEntries(Object.entries(w).filter(([, v]) => v !== undefined))); }));
});
// Отметили кольцо не на той руке: снимаем отметку и ставим на другую.
ipcMain.handle("switchRing", (_, place) => {
  const item = marks[place]?.item, to = PAIR[place];
  if (!item || !to) return;
  unwear(place);
  wear(item, to);
});
// Награду взяли после импорта: pick это выбор, null снимает отметку.
ipcMain.handle("reward", (_, id, pick) => {
  const { [id]: gone, ...rest } = told[owner] || {};
  told[owner] = cleanTold(pick == null ? rest : { ...rest, [id]: pick });
  const { [id]: old, ...at } = record().at;
  setRecord({ at: id in told[owner] ? { ...at, [id]: Date.now() } : at, no: record().no.filter((x) => x !== id) });
  saveMarks();
  pushCharacter();
});
// Игрок проверил и награды у него ещё нет: больше не спрашиваем, но в списке оставляем.
ipcMain.handle("notYet", (_, id, yes) => {
  if (!REWARD_IDS.includes(id)) return;
  setRecord({ no: [...record().no.filter((x) => x !== id), ...(yes ? [id] : [])] });
  pushCharacter();
});
// Числа, которые игрок сам прочитал в окне персонажа. Пустой ввод убирает сверку.
ipcMain.handle("checkGame", (_, raw) => {
  const game = sync.readGame(raw);
  setRecord({ check: game && { at: Date.now(), key: gearKey(), game } });
  pushCharacter();
});
ipcMain.handle("example", () => listExample({ priceOf: market.priceOf, rates: market.state().off ? null : market.rates() }));
ipcMain.handle("moveCard", (_, step, sample) => { if (step === "start") startMoving(sample); else stopMoving(step === "done"); });
// Адрес собираем здесь сами: окно называет только место, чужую ссылку через него не открыть.
ipcMain.handle("shop", async (_, place, step) => {
  const small = refitSet()?.small.find((x) => x.type === place);
  const r = (exact.room() || []).find((x) => x.place === place), found = small ? { query: trade.smallQuery(small, trade.priceOf(profile.budget, profile.money, market.rates())) } : r && tradeFor(r, current(), trade.STEPS[step] ? step : 0);
  if (!found) return { error: "Для этого места поиск собрать не из чего: польза свойств ещё не посчитана" };
  try { await shell.openExternal(trade.linkOf(found.query, market.state().league)); } catch (e) { journal({ error: String(e.stack || e) }); return { error: "Браузер не открылся. Проверь, какой браузер выбран в Windows по умолчанию" }; }
  return { ok: true };
});
// Вся страница поиска, которую игрок скопировал в браузере (Ctrl+A, Ctrl+C). Одно нажатие, одно чтение буфера.
const SHOP_TEXT = 1e6;
const priceLimit = (rates) => (profile.budget ? trade.inExalted({ amount: profile.budget, currency: profile.money === "div" ? "divine" : "exalted" }, rates) : null);
// Лучшая на странице и лучшая на все деньги могут быть разными вещами. Ответ даём один, поэтому сверяем его с общим набором.
function pageChoice(p, on, rates, goods = setGoods(p)) {
  const r = pagePick(p, on, rates);
  if (r?.best?.set == null || r.waiting) return r;
  askBuys(goods);
  const plan = setBuys(goods);
  if (plan?.waiting && exact.state().ready) return { ...r, best: null, waiting: 1 };
  if (plan?.why) return { ...r, best: null, none: plan.why };
  const items = plan?.list?.[0]?.items;
  return items && !items.some((i) => i.id === r.best.id) ? { ...r, best: { ...r.best, instead: items.map((i) => i.name) } } : r;
}
function pagePick(p, on, rates) {
  // sheet: когда прочитана страница. Сравниваем вещи последней, а прежние остаются в списке.
  const goods = seen.filter((s) => s.have === "shop" && !s.stall), sheet = Math.max(0, ...goods.map((s) => s.sheet || 0)), list = goods.filter((s) => (s.sheet || 0) === sheet).map((s) => ({ s, cost: trade.inExalted(s.ask, rates, market.priceOf) }));
  // Пользу свойств ещё меряем: старое правило назвало бы одного победителя, а через секунду сменило бы его.
  if (list.length && refitSet() && !exact.room()) return { all: list.length, fits: list.length, done: 0, waiting: list.length, best: null, sure: false, dear: 0, unpriced: 0, beyond: null };
  // До нужного уровня игрок дорастёт: судим так, будто дорос, а сам уровень покажем.
  const grown = { ...p, level: Math.max(p.level, profile.upto || 100) }, asked = new Map();
  // Новый набор выбираем по тем же целям, по каким искали: сравнение с нынешними вещами хвалило бы одну стихию.
  const search = (place) => { if (!asked.has(place)) { const row = (exact.room() || []).find((x) => x.place === place); asked.set(place, row ? tradeFor(row, p) : null); } return asked.get(place); };
  const forSet = (x) => { const f = x.compare?.place && search(x.compare.place), item = goods.find((g) => g.id === x.id)?.item, w = itemById(draft()[x.compare?.place]) || on.find((v) => v.place === x.compare?.place); if (f && item && !f.fits(item)) return -1; return f?.full && item && w ? (f.fits(item) ? f.sum(item) - f.sum(w) : -1) : null; };
  const r = pickBest(list, { limit: priceLimit(rates), judge: (items) => judged(items, grown), focus: aimNow(), forSet });
  if (!r?.best) return r;
  const s = seen.find((x) => x.id === r.best.id), w = on.find((x) => x.place === r.best.compare.place), old = w && (seen.find((x) => sameItem(x.item, w))?.item || w);
  return { ...r, best: { ...r.best, ask: s.ask || null, hidden: hiddenLosses(old, s.item), level: s.item.requires?.level || 0, tall: (s.item.requires?.level || 0) > p.level } };
}
async function readShop() {
  const text = (await clipboard.readText()) || "", whole = text.slice(0, SHOP_TEXT), all = isPage(whole) ? pageItems(whole) : trade.itemsIn(whole).map((t) => ({ text: t, sum: null, seller: "" })), got = [], on = worn();
  if (!all.length) return { error: "Сначала нажми на странице сайта Ctrl+A и Ctrl+C" };
  // Сумма на странице это та же польза, что в поиске: если взять можно не всё, берём лучшие.
  // Сначала те, что по карману: дорогие не должны занимать места доступных.
  const rates = market.rates(), limit = priceLimit(rates), dear = (x) => { const cost = limit ? trade.inExalted(trade.askOf(x.text), rates, market.priceOf) : null; return cost != null && cost > limit ? 1 : 0; };
  const list = all.map((x) => ({ ...x, dear: dear(x) })).sort((a, b) => a.dear - b.dear || (b.sum ?? -1) - (a.sum ?? -1)).slice(0, stock.SHOP);
  const sheet = Date.now();
  let mine = 0;
  let next = seen;
  for (const { text: one, seller } of list) {
    let item = null;
    try { item = parseItem(one); } catch (e) { journal({ error: String(e.stack || e) }); }
    if (!item?.slot || judge(item, current(), named(worn())).error) continue;
    if (on.some((w) => sameItem(w, item) || sameBody(w, item))) { mine++; continue; } // на тебе уже надета такая же
    next = remember(next, item, "shop");
    const s = next.at(-1), ask = trade.askOf(one);
    next = next.map((x) => (x.id === s.id && !stock.owned(x) ? { ...x, sheet, ask: ask && { ...ask, at: Date.now(), ...(seller ? { seller } : {}) } } : x));
    got.push(s.id);
  }
  if (!got.length && mine) return { error: "Это копия вещи, которая уже надета на тебе" };
  if (!got.length) return { error: "Такую вещь я не оцениваю: она не для твоего персонажа или её текст не узнал" };
  setSeen(next);
  updateExact();
  return { ids: got, read: all.length, left: all.length - list.length, mine, skipped: list.length - got.length - mine };
}
ipcMain.handle("shopItem", readShop);
// F4 на странице сайта: ответ о скопированной странице прямо поверх браузера. Сами ничего не копируем и страницу не читаем, только буфер.
async function onSite() {
  if (busy || moving) return;
  busy = true;
  timing = slow = null;
  lastSent = "";
  try {
    const r = await readShop();
    again = null;
    if (r.error) return show({ error: r.error });
    siteCard();
    pushCharacter();
  } catch (e) { journal({ error: String(e.stack || e) }); show({ error: "Не смог прочитать эту страницу" }); }
  finally { busy = false; }
}
let answeredAt = null, redoing = null;
function siteCard(at) {
  const site = pageChoice(current(), named(worn()), market.rates()), { ready, busy: counting } = exact.state();
  again = () => { redoing ||= setTimeout(() => { redoing = null; if (shownAt && last?.site) siteCard(shownAt); }, 200); };
  answeredAt = site.waiting || (counting && !site.done) ? null : answeredAt && at ? answeredAt : Date.now();
  show({ site, exact: { on: ready, busy: counting } }, at);
}
ipcMain.handle("upgrade", (_, id) => upgradeFor(id));
ipcMain.handle("sets", () => askSets());
ipcMain.handle("buys", () => askBuys());
ipcMain.handle("runes", () => askRunes());
ipcMain.handle("full", () => askFull());
// Какой набор рун выбран и какие замены идут поверх него. Ничего не надевает и не вставляет.
ipcMain.handle("runePlan", (_, { pick, add, drop } = {}) => {
  if (typeof pick === "string") planned = { ...planned, pick };
  if (add && Number.isInteger(add.id) && typeof add.place === "string") planned = { ...planned, chain: [...planned.chain.filter((c) => c.place !== add.place && c.id !== add.id), { id: add.id, place: add.place }] };
  if (drop) planned = { ...planned, chain: planned.chain.filter((c) => c.id !== drop) };
  askRunes();
  pushCharacter();
});
ipcMain.handle("tree", () => exact.askTree());
// План считаем, когда его открыли. way: сменить направление.
ipcMain.handle("way", (_, way) => {
  if (route.ROUTES[way] && way !== wayNow()) setProfile({ ...profile, route: way });
  exact.askWay(wayNow(), route);
});
ipcMain.handle("chart", () => { const a = exact.around(); return a ? drawing(a.map.all, a.gains) : wayOld && wayOld.key === wayFor() ? drawing(wayOld.chart) : null; });
// Талант взят после импорта. pick: какую характеристику выбрали на узле с выбором, null снимает отметку.
ipcMain.handle("talent", (_, id, pick) => {
  if (!build?.talents || !Number.isInteger(id)) return;
  const { [id]: gone, ...rest } = learnt[owner] || {};
  learnt[owner] = cleanTalents(pick == null ? rest : { ...rest, [id]: { at: Date.now(), of: treeKey(build.talents), pick } });
  saveMarks();
  pushCharacter();
});
ipcMain.handle("gems", () => exact.askGems());
ipcMain.handle("unwear", (_, place) => unwear(place));
// Игрок узнал в двух записях одну перекованную вещь.
ipcMain.handle("mergeItems", (_, id, from) => { if (twins(seen)[id] === from) setSeen(merge(seen, id, from), "игрок объединил две записи"); });
ipcMain.handle("forget", (_, id) => setSeen(id === "all" ? seen.filter(stock.owned) : seen.filter((s) => s.id !== id), id === "all" ? "кнопка «Забыть»" : "кнопка «Убрать»"));
function setProfile(next) {
  profile = cleanProfile(next);
  const r = store();
  pushCharacter();
  return r;
}
// Свой билд: из файла Path of Building или только со своими настройками.
ipcMain.handle("addBuild", async (_, { name = "", file = "", open = false } = {}) => {
  if (open) {
    const r = await dialog.showOpenDialog(settings, { title: "Билд из Path of Building", filters: [{ name: "Path of Building", extensions: ["xml"] }], properties: ["openFile"] });
    if (r.canceled) return { ok: true };
    file = r.filePaths[0];
  }
  if (file) {
    let b = null;
    try { b = parseBuild(fs.readFileSync(file, "utf8")); } catch (e) { console.error(e); }
    if (!b) return { ok: false, error: "Это не билд Path of Building" };
    if (!b.worn.length) return { ok: false, error: "В этом билде нет вещей, сравнивать не с чем" };
    name ||= path.basename(file).replace(/\.xml$/i, "");
  }
  const r = builder.add(profile, name || "Свои приоритеты", file);
  if (r.error) return { ok: false, error: r.error };
  return { ...setProfile(r.profile), id: r.id };
});
ipcMain.handle("renameBuild", (_, id, name) => setProfile(builder.rename(profile, id, String(name || ""))));
ipcMain.handle("removeBuild", (_, id) => setProfile(builder.remove(profile, id)));
// Журнал игры: читать или нет, где он лежит и отмена того, что из него взято.
ipcMain.handle("gameLog", async (_, op = {}) => {
  if (typeof op.on === "boolean") profile.readLog = op.on;
  else if (op.pick) {
    const r = await dialog.showOpenDialog(settings, { title: "Журнал игры: logs\\Client.txt в папке Path of Exile 2", properties: ["openFile"], filters: [{ name: "Client.txt", extensions: ["txt"] }] });
    if (r.canceled) return;
    profile.logFile = r.filePaths[0];
  } else if (op.undo === "level" && logged()) setGrown({ no: profile.grown[owner].level });
  else if (op.undo === "stage" && profile.grown[owner]?.moved) { profile.stage = "leveling"; shiftStage("farmer"); setGrown({ stay: true, moved: 0 }); }
  else return;
  store();
  pushCharacter();
  await followLog();
  pushCharacter();
});
ipcMain.handle("openPob", async () => { const exe = pobExe(); return exe ? !(await shell.openPath(exe)) : false; });
ipcMain.handle("folder", async () => {
  const r = await dialog.showOpenDialog(settings, { title: "Папка с билдами Path of Building", properties: ["openDirectory"] });
  if (r.canceled) return;
  profile.pobFolder = r.filePaths[0];
  profile.pobFile = "";
  store();
  refreshBuild();
  pushCharacter();
});

// Окно персонажа: на каждой вкладке прокрутка, раскрытые подробности и набранный текст переживают новые данные.
async function steadyTest() {
  openSettings();
  const page = settings.webContents, run = (code) => page.executeJavaScript(`(async () => { ${code} })()`);
  await new Promise((r) => (page.isLoading() ? page.once("did-finish-load", r) : r()));
  settings.setMinimumSize(300, 200);
  settings.setContentSize(760, 260);
  await sleep(1000);
  const data = () => page.send("character", character());
  const bad = [], seenTabs = await run(`return PAGES`);
  for (const id of seenTabs) {
    // Вкладку нажимает игрок, поэтому фокус остаётся на ней: именно он и тянул страницу наверх.
    const was = await run(`go("${id}"); const t = document.querySelector('#pages [data-tab="${id}"]') || document.querySelector('#tabs [aria-selected=true]') || document.getElementById("refresh"); t.focus(); t.click(); await new Promise((r) => setTimeout(r, 300));
      const d = document.querySelector("main:not([hidden]) details"); if (d) d.open = true;
      scrollTo(0, 1e6); await new Promise((r) => setTimeout(r, 60)); scrollBy(0, -20); await new Promise((r) => setTimeout(r, 60)); return { y: scrollY, open: !!d };`);
    for (let i = 0; i < 4; i++) { data(); await sleep(60); }
    const now = await run(`return { y: scrollY, open: !!document.querySelector("main:not([hidden]) details[open]") }`);
    if (!(was.y > 0) || Math.abs(now.y - was.y) > 1 || now.open !== was.open) bad.push([id, was, now]);
  }
  await run(`go("market"); await new Promise((r) => setTimeout(r, 200)); const i = document.getElementById("budget"); i.focus(); i.value = "123";`);
  for (let i = 0; i < 3; i++) { data(); await sleep(60); }
  const typed = await run(`const i = document.getElementById("budget"); return i.value === "123" && document.activeElement === i;`);
  // Данные стали короче и снова длиннее: возвращаемся туда, где читали.
  const back = await run(`go("history"); scrollTo(0, 1e6); scrollBy(0, -20); const y = scrollY, c = last; draw({ ...c, seen: [], own: null }); draw(c); return [y, scrollY];`);
  console.log("STEADY", JSON.stringify({ tabs: seenTabs.length, bad, typed, back }));
  if (bad.length || !typed || Math.abs(back[0] - back[1]) > 1) throw new Error("Перерисовка сбивает прокрутку, подробности или набранный текст");
  settings.destroy();
}
// Настоящее чтение экрана в Windows: рисуем список, снимаем своё окно тем же кодом, что и игру, и сверяем каждую строку.
// Настоящая панель наград: снимок лежит в чужом репозитории, сборка берёт его только на время проверки.
const PANEL_EN = ["Ancient Rune of Splinters×1", "Rune of the Blossom×1", "Rune of Culmination×1", "Rune of Vitality×1", "Armourer's Scrap×6", "Greater Adept Rune×1", "Greater Glacial Rune×1", "Armourer's Scrap×4", "Adept Rune×1", "Glacial Rune×1"];
const PANEL_RU = ["Большая сфера царей (3)", "Совершенная сфера превращения (1)", "Чародейский расплав (Уровень 18) (1)", "Руна живучести (1)", "Радужный сплав (1)", "Древняя руна механизма (2)", "Сага Медведя (1)", "Неогранённый камень умения (Уровень 19) (1)", "Сфера хаоса (10)", "Деталь доспеха (6)"];
async function panelTest(tag) {
  const file = process.env.SELF_TEST_PANEL;
  if (!file || !(await lens.ask({ cmd: "has", tag })).has) return;
  let picture = nativeImage.createFromPath(file);
  const { width: w, height: h } = picture.getSize(), russian = tag === "ru-RU";
  if (russian) {
    // Русского снимка нет: на той же панели пишем русские строки вместо английских.
    const page = new BrowserWindow({ show: false, webPreferences });
    await page.loadFile(path.join(__dirname, "lens-sample.html"));
    const url = await page.webContents.executeJavaScript(`(async () => {
      await document.fonts.load("700 22px Philosopher", "Руна");
      const c = document.createElement("canvas"), g = c.getContext("2d"), raw = Uint8ClampedArray.from(atob("${picture.toBitmap().toString("base64")}"), (x) => x.charCodeAt(0));
      c.width = ${w}; c.height = ${h};
      for (let i = 0; i < raw.length; i += 4) { const b = raw[i]; raw[i] = raw[i + 2]; raw[i + 2] = b; }
      g.putImageData(new ImageData(raw, ${w}, ${h}), 0, 0);
      g.font = "700 22px Philosopher"; g.textAlign = "right"; g.textBaseline = "middle"; g.fillStyle = "#231c14";
      ${JSON.stringify(PANEL_RU)}.forEach((t, i) => { const y = 111 + 63 * i; for (let x = 262; x < 690; x += 98) g.drawImage(c, 262, y - 20, Math.min(98, 690 - x), 40, x, y - 20, Math.min(98, 690 - x), 40); g.fillText(t, 686, y); });
      return c.toDataURL();
    })()`);
    page.destroy();
    picture = nativeImage.createFromDataURL(url);
  }
  const bits = picture.toBitmap(), want = russian ? PANEL_RU.map((t) => { const n = /\((\d+)\)$/.exec(t); return `${t.slice(0, n.index).trim().replace(/ \(Уровень (\d+)\)/, ", ур. $1")}×${n[1]}`; }) : PANEL_EN.map((t) => t.replace(/^(.+)×/, (_, n) => `${priceList([[[{ text: n, x: 0, y: 0, w: 9, h: 9 }]], [[{ text: n, x: 0, y: 0, w: 9, h: 9 }]]], { priceOf: () => ({ div: 1 }), rates: { exalted: 1 } })[0].name}×`));
  // Как в игре 1920x1080; потом короткий список из двух наград.
  for (const rows of [want.length, 2]) {
    const W = 1920, H = 1080, all = Buffer.alloc(W * H * 4, 40), tall = rows === 2 ? 205 : h;
    for (let y = 0; y < tall; y++) bits.copy(all, ((y + 120) * W + 40) * 4, y * w * 4, (y + 1) * w * 4);
    const r = await lens.ask({ cmd: "read", tag, image: { bgra: all, w: W, h: H } }), need = want.slice(0, rows);
    const got = r.passes ? priceList(r.passes, { priceOf: () => ({ div: 1 }), rates: { exalted: 1 } }).map((x) => (x.kind === "price" ? `${x.name}×${x.n}` : `${x.name}: ${x.text}`)) : [];
    const lost = need.filter((x) => !got.includes(x)), odd = got.filter((x) => !need.includes(x));
    console.log("PANEL", JSON.stringify({ tag, rows, ms: r.ms, box: r.box, error: r.error, lost, odd, text: lost.length || odd.length ? r.passes?.map((p) => p.map((l) => l.map((x) => x.text).join(" "))) : undefined }));
    // Цена не той вещи недопустима всегда, ни одной непрочитанной строки: на такой чёткой картинке тоже.
    if (lost.length || odd.length) panelFailed = 1;
  }
}
let panelFailed = 0;
async function lensTest() {
  for (const tag of ["en-US", "ru-RU"]) await panelTest(tag);
  if (panelFailed) throw new Error("Панель наград прочитана неверно");
  const has = await lens.ask({ cmd: "has", tag: "ru-RU" });
  console.log("OCR", JSON.stringify(has));
  if (!has.has) {
    if (process.env.SELF_TEST_OCR) throw new Error("В Windows нет чтения русского текста");
    // Русского нет: проверяем хотя бы снимок экрана и само чтение на английском.
    if ((await lens.ask({ cmd: "has", tag: "en-US" })).has) {
      const r = await lens.ask({ cmd: "read", tag: "en-US", any: true });
      console.log("OCR EN", JSON.stringify({ ms: r.ms, rect: r.rect, error: r.error, lines: r.passes?.map((p) => p.length) }));
      if (!r.passes) throw new Error("Экран не прочитан");
    }
    return lens.stop();
  }
  const page = new BrowserWindow({ width: 1000, height: 560, frame: false, alwaysOnTop: true, webPreferences });
  await page.loadFile(path.join(__dirname, "lens-sample.html"));
  page.focus();
  await sleep(1500);
  const bits = (await page.webContents.capturePage()).toBitmap(), [w, h] = page.getContentSize(), k = Math.sqrt(bits.length / 4 / w / h);
  const fake = { priceOf: (n) => ({ div: /Level 19/.test(n) ? 3 : 0.1 }), rates: { exalted: 100 } };
  const want = ["Древняя руна осколков×1", "Деталь доспеха×6", "Сфера хаоса×14", "Руна живучести×1", "Совершенная сфера превращения×2", "Божественная сфера×3", "Неогранённый камень умения, ур. 19×1", "Сфера возвышения×25", "Большая руна шторма×2", "Неогранённый камень духа, ур. 18×1"];
  for (const q of [{ image: { bgra: bits, w: Math.round(w * k), h: Math.round(h * k) } }, { any: true }]) {
    const r = await lens.ask({ cmd: "read", tag: "ru-RU", ...q });
    if (!r.passes) throw new Error(`Экран не прочитан: ${JSON.stringify(r)}`);
    const rows = priceList(r.passes, fake), got = rows.filter((x) => x.kind === "price").map((x) => `${x.name}×${x.n}`), lost = want.filter((x) => !got.includes(x)), odd = got.filter((x) => !want.includes(x));
    console.log("LENS", JSON.stringify({ from: q.any ? "экран" : "картинка", ms: r.ms, rect: r.rect, lost, odd, text: lost.length || odd.length ? r.passes.map((p) => p.map((l) => l.map((x) => x.text).join(" "))) : undefined }));
    if (odd.length || lost.length) throw new Error("Список на экране прочитан неверно");
    if (q.any && process.env.SELF_TEST_LENS) {
      const shown = lens.display(rows, r.rect);
      await shown;
      await sleep(60);
      fs.writeFileSync(process.env.SELF_TEST_LENS, (await lens.picture()).toPNG());
      fs.writeFileSync(process.env.SELF_TEST_LENS.replace(/png$/, "page.png"), (await page.webContents.capturePage()).toPNG());
    }
  }
  page.destroy();
  await heroTest();
  lens.stop();
}
// Панели персонажа: нарисованы у нас, места те же, что в игре на экране 1920x1080.
async function heroTest() {
  const page = new BrowserWindow({ width: 1000, height: 700, show: false, frame: false, webPreferences: { ...webPreferences, offscreen: true } });
  let bad = false;
  for (const name of ["hero", "skills", "tree"]) {
    const drawn = new Promise((done) => page.webContents.on("paint", (_, __, image) => { if (page.webContents.getURL().endsWith(`#${name}`)) done(image); }));
    await page.loadFile(path.join(__dirname, "panels-sample.html"), { hash: name });
    page.webContents.invalidate();
    await drawn; await sleep(700);
    // Окно больше экрана Windows не даёт, а экран сборки мал, поэтому размер игры берём через отладку самой страницы.
    const cdp = page.webContents.debugger; if (!cdp.isAttached()) cdp.attach("1.3");
    await cdp.sendCommand("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
    const png = await cdp.sendCommand("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width: 1920, height: 1080, scale: 1 } });
    const shot = nativeImage.createFromBuffer(Buffer.from(png.data, "base64")), { width: w, height: h } = shot.getSize();
    if (process.env.SELF_TEST_LENS) fs.writeFileSync(process.env.SELF_TEST_LENS.replace(/png$/, `${name}.png`), shot.toPNG());
    const r = await lens.ask({ cmd: "read", tag: "ru-RU", image: { bgra: shot.toBitmap(), w, h } });
    const got = r.panel === "hero" ? panels.hero(r.passes, r.h) : r.panel === "skills" ? panels.skills(r.passes, ["Lightning Arrow", "Barrage", "Lightning Rod"].map((n) => [gem(n), n])) : null;
    const want = { hero: { str: 88, dex: 140, int: 61, life: 1204, mana: 512, spirit: 100, fire: 91, cold: 48, lightning: 36, chaos: 17, level: 54, who: "снайпер" }, skills: [["Lightning Arrow", 15], ["Barrage", 14], ["Lightning Rod", 9]].map(([name, level]) => ({ name, level })), tree: null }[name];
    const order = (x) => JSON.stringify(Array.isArray(x) ? [...x].sort((a, b) => (a.name < b.name ? -1 : 1)) : x), ok = r.panel === name && order(got) === order(want);
    console.log("PANEL", JSON.stringify({ name, size: [w, h], panel: r.panel, ok, got, error: r.error, ms: r.ms, text: ok ? undefined : r.passes?.map((p) => p.map((l) => l.map((x) => `${x.text}@${Math.round(x.x)},${Math.round(x.y)}`).join(" "))) }));
    bad ||= !ok;
  }
  page.destroy();
  if (bad) throw new Error("Панель персонажа прочитана неверно");
}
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
    exact.askGems();
    while (!exact.gems() && Date.now() - from < 120e3) await sleep(50);
    const gems = adviseGems(exact.gems(), []);
    console.log("GEMS", JSON.stringify(gems?.error || gems?.groups.map((g) => [g.name, g.held.length, g.options.length, g.blind.length])));
    if (!gems?.groups?.some((g) => g.held[0]?.all > 0 && g.options.length + g.blind.length)) throw new Error("Поддержки не посчитаны");
    // В примере у метки столько же поддержек, сколько у выстрела, и стоит она первой: главным всё равно должно быть умение с уроном.
    if (exact.state().skill !== "Bow Shot") throw new Error(`Главным выбрано умение без урона: ${exact.state().skill}`);
    // Требования растут от поддержек по цветам: в примере их две.
    const raw = exact.gems(), sum = Object.values(raw.colours).reduce((a, b) => a + b, 0);
    if (sum !== 2 || raw.groups.some((g) => [...g.supports, ...g.tries].some((s) => !["Str", "Dex", "Int"].includes(s.colour)))) throw new Error(`Цвета поддержек не посчитаны: ${JSON.stringify(raw.colours)}`);
  }
  if (win) {
    win.activeTitle();
    // Настоящий буфер Windows: пишем вещь с задержкой, как игра, и читаем тем же кодом.
    const press = () => { clipboard.clear(); setTimeout(() => clipboard.writeText(chestRu).catch(console.error), 200); };
    const r = await copyItem({ active: () => true, press, stamp: win.clipboardStamp, hasText: win.clipboardHasText, read: () => clipboard.readText(), sleep });
    console.log("COPY", JSON.stringify({ reason: r.reason, ...r.log }));
    if (r.reason !== "item") throw new Error("Чтение буфера не сработало");
  }
  if (win) await lensTest();
  await steadyTest();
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
    if (unfixed) store();
    createOverlay();
    if (SELF_TEST) return selfTest().catch((e) => { console.error(e); app.exit(1); });
    createTray();
    refreshBuild();
    openSettings();
    watch();
    if (spoiled.length) journal({ spoiled });
  });
}
