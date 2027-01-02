"use strict";
// main.js целиком, только Electron, клавиши Windows и движок подставные: на вопросы движка отвечает сам тест.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const Module = require("module");
const { EventEmitter } = require("events");

const root = fs.mkdtempSync(path.join(os.tmpdir(), "overlay-")), home = path.join(root, "app"), pob = path.join(root, "pob");
fs.mkdirSync(home);
for (const f of ["Launch.lua", "Modules/CalcSetup.lua", "TreeData/1_0/x", "lua51.dll"]) { fs.mkdirSync(path.dirname(path.join(pob, f)), { recursive: true }); fs.writeFileSync(path.join(pob, f), ""); }
fs.mkdirSync(path.join(root, "Builds"));
fs.copyFileSync(path.join(__dirname, "pob-sample.xml"), path.join(root, "Builds", "Sample.xml"));
fs.writeFileSync(path.join(home, "profile.json"), JSON.stringify({ pobFile: path.join(root, "Builds", "Sample.xml") }));

const keys = {}, ipc = {}, on = {}, sent = { result: [], character: [], lens: [] }, asked = [], opened = [];
const held = new Set(); // какие клавиши заняты прямо сейчас
let clip = "", stamp = 1, title = "Path of Exile 2";
class Window {
  constructor() { this.webContents = { send: (name, data) => sent[name].push(structuredClone(data)), on() {}, setZoomFactor() {} }; }
  setAlwaysOnTop() {} setIgnoreMouseEvents() {} loadFile() {} on() {} focus() {} hide() {} showInactive() {} setBounds() {} getBounds() { return { x: 480, y: 520, width: 440, height: 400 }; }
  isVisible() { return true; } isMinimized() { return false; }
}
const engine = Object.assign(new EventEmitter(), {
  // Улучшения и находки здесь не проверяем: на них движок сразу отвечает отказом.
  postMessage: (q) => { if (["variants", "tree"].includes(q.cmd)) setImmediate(() => reply(q, { error: "не в этом тесте" })); else asked.push(q); },
  kill() {},
});
// Чтение экрана: вместо Windows отвечает тест.
const looks = [], eye = Object.assign(new EventEmitter(), { postMessage: (q) => looks.push(q), kill() {} });
const display = { workArea: { x: 0, y: 0, width: 1920, height: 1040 } };
const electron = {
  app: { isPackaged: false, getPath: () => path.join(root, "none"), getVersion: () => "test", requestSingleInstanceLock: () => true, whenReady: () => Promise.resolve(), on() {}, quit() {} },
  BrowserWindow: Window, utilityProcess: { fork: (file) => (/ocr-worker/.test(file) ? eye : engine) }, Menu: { buildFromTemplate: () => ({}) },
  Tray: class { setContextMenu() {} on() {} setToolTip() {} displayBalloon() {} },
  clipboard: { wrote: [], readText: async () => clip, writeText: (t) => { electron.clipboard.wrote.push(t); } }, globalShortcut: { register: (k, f) => { keys[k] = f; held.add(k); return true; }, unregister(k) { held.delete(k); }, unregisterAll() {} },
  shell: { openExternal: async (url) => { opened.push(url); } }, dialog: {}, ipcMain: { on: (name, f) => { on[name] = f; }, handle: (name, f) => { ipc[name] = (...a) => f(null, ...a); } }, nativeImage: { createFromPath: () => ({}) },
  screen: { screenToDipRect: (_, r) => r, getCursorScreenPoint: () => ({ x: 5, y: 5 }), getPrimaryDisplay: () => display, getDisplayNearestPoint: () => display, getDisplayMatching: () => display },
};
const win = { activeTitle: () => title, pressCopy: () => { stamp++; }, clipboardStamp: () => stamp, clipboardHasText: () => true, pressed: () => false };
const load = Module._load, real = { platform: process.platform, engine: process.env.POB_ENGINE };
// Программа хранит всё в папке над src: подменяем её временной, чтобы не трогать настоящую.
const source = path.join(__dirname, "..", "src");
fs.cpSync(source, path.join(home, "src"), { recursive: true });

const REWARD = /Гарухан|Ядро пламени/;
const tick = () => new Promise((r) => setTimeout(r, 5));
const nap = async (ms) => { for (const end = Date.now() + ms; Date.now() < end;) await tick(); };
const until = async (f) => { for (let i = 0; i < 400; i++) { const v = f(); if (v) return v; await tick(); } throw new Error("не дождался"); };
// Ждёт вопрос движку и отвечает на него. Посторонние вопросы остаются без ответа.
const question = (cmd) => until(() => { const i = asked.findIndex((q) => q.cmd === cmd); return i >= 0 && asked.splice(i, 1)[0]; });
const reply = (q, r) => engine.emit("message", { ...r, id: q.id });
const numbers = (dps, ehp) => ({ CombinedDPS: dps, BossDPS: dps, TotalEHP: ehp, Life: 1000, Mana: 300, Str: 100, Dex: 100, Int: 100, FireResist: 60, ColdResist: 60, LightningResist: 60, ChaosResist: 0, FireResistTotal: 60, ColdResistTotal: 60, LightningResistTotal: 60, ChaosResistTotal: 0, EffectiveMovementSpeedMod: 1 });
const base = numbers(1000, 1000);
const swap = (q, dps, ehp) => reply(q, { base, slots: Object.fromEntries(q.slots.map((s) => [s, numbers(dps, ehp)])), unknown: [] });
const ring = (name, life) => `Item Class: Rings\nRarity: Rare\n${name}\nGold Ring\n--------\nRequires: Level 10\n--------\nItem Level: 70\n--------\n+${life} to maximum Life`;
const press = async (key, text) => { clip = text; await keys[key](); };
const card = () => sent.result.at(-1), row = (name) => ipc.character().seen.find((s) => s.name === name);
const same = (name) => { assert.equal(card().name, name); assert.deepEqual(card().advice, row(name).advice); return card().advice.label; };
const ready = async () => { reply(await question("load"), { base, skill: "Bow Shot", skills: ["Bow Shot"], unknown: [] }); };

test.before(async () => {
  Module._load = function (id, ...rest) { return id === "electron" ? electron : id === "./win" ? win : load.call(this, id, ...rest); };
  Object.defineProperty(process, "platform", { value: "win32" });
  process.env.POB_ENGINE = pob;
  const { setInterval: every, setTimeout: later } = global;
  // Слежение за окном игры не должно держать тест живым.
  global.setInterval = (...a) => every(...a).unref();
  global.setTimeout = (f, ms, ...a) => { const t = later(f, ms, ...a); if (ms >= 100) t.unref(); return t; };
  require(path.join(home, "src", "main.js"));
  await until(() => keys.F4);
});
test.after(() => {
  Module._load = load;
  Object.defineProperty(process, "platform", { value: real.platform });
  if (real.engine == null) delete process.env.POB_ENGINE; else process.env.POB_ENGINE = real.engine;
  fs.rmSync(root, { recursive: true, force: true });
});

test("пока движок считает, твёрдого совета нет ни на карточке, ни в окне", async () => {
  await press("F4", ring("First", 40));
  assert.equal(same("First"), "Считаю…");
  reply(await question("start"), {});
  await ready();
  const q = await question("swap");
  await tick();
  assert.equal(same("First"), "Считаю…");
  swap(q, 1200, 1000);
  await until(() => card().compare?.exact);
  assert.equal(same("First"), "Надень");
  assert.equal(Math.round(card().compare.exact.damage), 20);
});
test("поздний ответ движка не попадает на другую вещь", async () => {
  await press("F4", ring("Second", 50));
  const second = await question("swap");
  await press("F4", ring("Third", 60));
  swap(second, 1500, 1000);
  const third = await question("swap");
  assert.equal(same("Third"), "Считаю…");
  assert.equal(Math.round(row("Second").compare.exact.damage), 50);
  swap(third, 700, 1000);
  await until(() => card().compare?.exact);
  assert.equal(same("Third"), "Хуже надетой");
  assert.equal(Math.round(card().compare.exact.damage), -30);
});
test("одно F4, одна карточка: быстрый ответ показан сразу готовым", async () => {
  const before = sent.result.length, pressed = press("F4", ring("Quick", 77));
  swap(await question("swap"), 1300, 1000);
  await pressed;
  ipc.forget(row("Quick").id);
  for (let i = 0; i < 5; i++) await tick();
  assert.deepEqual(sent.result.slice(before).map((r) => [r.name, r.advice.label]), [["Quick", "Норм"]]);
});
// Окно настоящее скрывается и показывается, подставное только отвечает размером, как overlay.js.
const visits = async (text) => {
  const shown = [];
  for (let i = 0; i < 3; i++) {
    const before = sent.result.length;
    await press("F4", text);
    assert.ok(sent.result.length > before, `нажатие ${i + 1}: карточка не отправлена`);
    shown.push(card().name);
    for (let k = 0; k < 2; k++) await tick();
  }
  return shown;
};
test("повторное F4 на той же вещи показывает карточку каждый раз: надетая, просмотренная, валюта", async () => {
  assert.deepEqual(await visits(ring("Third", 60)), ["Third", "Third", "Third"]);
  const currency = "Item Class: Stackable Currency\nRarity: Currency\nVaal Orb\n--------\nStack Size: 1/20\n--------\nCorrupts an item";
  assert.equal((await visits(currency)).length, 3);
});
test("F5 сразу снимает старые советы, даже если движок занят другим вопросом", async () => {
  await press("F4", ring("Fourth", 70));
  const late = await question("swap");
  await press("F5", ring("Second", 50));
  assert.equal(card().worn, "new");
  assert.ok(ipc.character().worn.some((w) => w.name === "Second"));
  assert.equal(row("Second"), undefined);
  for (const name of ["First", "Third", "Fourth"]) assert.equal(row(name).advice.label, "Считаю…", name);
  // Ответ посчитан ещё со старым кольцом, он никому не нужен.
  swap(late, 5000, 5000);
  const again = await question("load");
  assert.ok(Object.values(again.worn).some((w) => w.head.includes("Second") || JSON.stringify(w).includes("+50 to maximum Life")));
  assert.equal(row("Fourth").compare?.exact, undefined);
  reply(again, { base, skill: "Bow Shot", skills: ["Bow Shot"], unknown: [] });
  for (let i = 0; i < 4; i++) swap(await question("swap"), 900, 1000);
  await until(() => row("First").compare?.exact && row("Third").compare?.exact && row("Fourth").compare?.exact);
  assert.equal(row("First").advice.label, "Хуже надетой");
});
test("комплект считается по запросу окна, меняется с условиями и не переживает F5", async () => {
  ipc.save({ min: 1 });
  await press("F4", ring("Fifth", 80));
  swap(await question("swap"), 1200, 1100);
  await until(() => row("Fifth").compare?.exact);
  assert.ok(!asked.some((q) => q.cmd === "sets"), "пока вкладка закрыта, движок не нагружаем");
  const answer = async () => { const q = await question("sets"); reply(q, { list: q.sets.map(() => (q.final ? { BossDPS: 1200 } : numbers(1200, 1100))) }); return q; };
  ipc.sets();
  while (await until(() => ipc.character().sets || asked.some((q) => q.cmd === "sets")) === true) await answer();
  const first = ipc.character().sets;
  assert.deepEqual(first.list[0].items.map((i) => i.name), ["Fifth"]);
  assert.equal(Math.round(first.list[0].e.damage), 20);
  // Кольцо стоит на обоих местах: закрепляем их, и подбирать больше нечего.
  ipc.save({ pins: ["Ring 1", "Ring 2"] });
  ipc.sets();
  await until(() => ipc.character().sets?.list.length === 0);
  ipc.save({ pins: [] });
  ipc.sets();
  await until(() => ipc.character().sets?.list.length);
  assert.ok(!asked.some((q) => q.cmd === "sets"), "те же комплекты второй раз не считаем");
  await press("F5", ring("Fifth", 80));
  assert.equal(ipc.character().sets, null);
});
test("смена умения и этапа пересчитывает советы заново", async () => {
  ipc.save({ skill: "Lightning Arrow" });
  assert.equal(row("First").advice.label, "Считаю…");
  reply(await question("load"), { base, skill: "Bow Shot", skills: [], unknown: [] }); // ответ на прошлое F5
  const q = await question("load");
  assert.deepEqual(q.skills, ["Lightning Arrow"]);
  ipc.save({ stage: "farmer" });
  reply(q, { base, skill: "Lightning Arrow", skills: [], unknown: [] });
  assert.equal((await question("load")).penalty, -60);
  assert.equal(row("First").advice.label, "Считаю…");
});
test("билд меняет советы, но не персонажа: вещи, отметки и числа остаются", async () => {
  // Доводим предыдущую загрузку до конца.
  for (let i = 0; i < 3 && asked.some((q) => q.cmd === "load"); i++) reply(await question("load"), { base, skill: "Lightning Arrow", skills: [], unknown: [] });
  const before = ipc.character();
  ipc.save({ aim: "life", keep: ["speed"] });
  const { id } = await ipc.addBuild({ name: "Боссы" });
  ipc.save({ target: id, aim: "boss", keep: [] });
  const c = ipc.character();
  assert.deepEqual([c.guide.title, c.profile.aim, c.profile.keep], ["Боссы", "boss", []]);
  assert.deepEqual([c.marked, c.seen.length, c.build.file], [before.marked, before.seen.length, before.build.file]);
  ipc.save({ target: "me" });
  assert.deepEqual([ipc.character().profile.aim, ipc.character().profile.keep], ["life", ["speed"]]);
  assert.equal((await ipc.addBuild({ file: path.join(home, "profile.json") })).ok, false);
  ipc.removeBuild(id);
  assert.ok(!ipc.character().targets.some((t) => t.id === id));
});
test("у другого персонажа свои отметки, у прежнего они возвращаются", () => {
  const mine = ipc.character().marked, main = ipc.character().build.file, other = path.join(root, "Builds", "Other.xml");
  assert.ok(mine.length);
  fs.copyFileSync(main, other);
  fs.writeFileSync(other, fs.readFileSync(other, "utf8").replace("<Import ", '<Import lastCharacterHash="abc" '));
  ipc.save({ pobFile: other });
  assert.deepEqual([ipc.character().build.name, ipc.character().marked], ["Other", []]);
  ipc.save({ pobFile: main });
  assert.deepEqual(ipc.character().marked, mine);
  const file = JSON.parse(fs.readFileSync(path.join(home, "worn.json"), "utf8"));
  assert.deepEqual(Object.keys(file.of), ["файл:Sample"]);
});
test("отметки идут за персонажем, когда папку перенесли или импорт назвали иначе", async () => {
  const main = ipc.character().build.file, mine = ipc.character().marked, moved = path.join(root, "Builds", "sub", "Sample.xml");
  fs.mkdirSync(path.dirname(moved));
  fs.copyFileSync(main, moved);
  ipc.save({ pobFile: moved });
  assert.deepEqual([ipc.character().build.file, ipc.character().marked], [moved, mine]);
  // Импортированный персонаж: имя файла любое, отпечаток тот же.
  const a = path.join(root, "Builds", "Other.xml"), b = path.join(root, "Builds", "Новый импорт.xml");
  ipc.save({ pobFile: a });
  await press("F5", ring("Mine", 90));
  const his = ipc.character().marked;
  assert.ok(his.length);
  fs.copyFileSync(a, b);
  ipc.save({ pobFile: b });
  assert.deepEqual([ipc.character().build.name, ipc.character().marked], ["Новый импорт", his]);
  ipc.save({ pobFile: main });
  assert.deepEqual(ipc.character().marked, mine);
});
test("сменили персонажа, пока журнал читается: уровень и этап прежнего ему не достаются", async () => {
  const { print } = require("../src/gamelog"), main = ipc.character().build.file, log = path.join(root, "Race.txt"), stage = ipc.character().profile.stage;
  const [one, two] = ["Pervyj", "Vtoroj"].map((name) => { const f = path.join(root, "Builds", `${name}.xml`); fs.writeFileSync(f, fs.readFileSync(main, "utf8").replace("<Import ", `<Import lastCharacterHash="${print(name)}" `)); return f; });
  const day = `${new Date().getFullYear() + 1}/01/02 10:00:00 1 a [INFO Client 1] `;
  fs.writeFileSync(log, `${day}Generating level 68 area "MapSeepage" with seed 1\n${day}: Pervyj (Снайпер) достигает 97 уровня\n${day}: Vtoroj (Снайпер) достигает 71 уровня\n`);
  electron.dialog.showOpenDialog = async () => ({ filePaths: [log] });
  ipc.save({ pobFile: one, stage: "leveling" });
  await ipc.gameLog({ pick: true });
  const reading = ipc.gameLog({ on: true });
  ipc.save({ pobFile: two });
  await reading;
  assert.notEqual(ipc.character().now.level, 97);
  assert.equal(JSON.parse(fs.readFileSync(path.join(home, "profile.json"), "utf8")).grown[`игрок:${print("Vtoroj")}`]?.level === 97, false);
  await ipc.gameLog({ on: true });
  assert.equal(ipc.character().now.level, 71); // свой уровень при этом не потерян
  // Указали не тот файл: так и говорим.
  const other = path.join(root, "notes.txt");
  fs.writeFileSync(other, "просто заметки\n");
  electron.dialog.showOpenDialog = async () => ({ filePaths: [other] });
  await ipc.gameLog({ pick: true });
  assert.equal(ipc.character().sync.log.odd, true);
  await ipc.gameLog({ on: false });
  ipc.save({ pobFile: main, stage });
});
test("уровень и конец кампании берутся из журнала игры, отменяются и не спорят с игроком", async () => {
  const { print } = require("../src/gamelog"), main = ipc.character().build.file, file = path.join(root, "Builds", "Logged.xml"), log = path.join(root, "Client.txt"), stage = ipc.character().profile.stage;
  fs.writeFileSync(file, fs.readFileSync(main, "utf8").replace("<Import ", `<Import lastCharacterHash="${print("Testerka")}" `));
  ipc.save({ pobFile: file, stage: "leveling" });
  const day = new Date(Date.now() + 864e5), two = (n) => String(n).padStart(2, "0"), line = (text) => `${day.getFullYear()}/${two(day.getMonth() + 1)}/${two(day.getDate())} 10:00:00 1 a [INFO Client 1] ${text}\n`;
  const up = (n) => line(`: Testerka (Снайпер) достигает ${n} уровня`), see = () => { const c = ipc.character(); return [c.now.level, c.profile.stage]; };
  fs.writeFileSync(log, line('Generating level 60 area "G6_2" with seed 1') + line(": Drugoj (Снайпер) достигает 99 уровня") + up(70));
  electron.dialog.showOpenDialog = async () => ({ filePaths: [log] });
  await ipc.gameLog({ pick: true });
  assert.ok(see()[0] < 70 && !ipc.character().sync.log.found); // без разрешения файл игры не открываем
  await ipc.gameLog({ on: true });
  assert.deepEqual(see(), [70, "leveling"]);
  assert.ok(ipc.character().sync.edits.some((e) => e.kind === "level") && ipc.character().plant.behind > 0);
  fs.appendFileSync(log, line('Generating level 68 area "MapSeepage" with seed 1') + up(71));
  await ipc.gameLog({ on: true });
  assert.deepEqual(see(), [71, "farmer"]);
  await ipc.gameLog({ undo: "stage" });
  fs.appendFileSync(log, up(72));
  await ipc.gameLog({ on: true });
  assert.deepEqual(see(), [72, "leveling"]); // отменил: сами больше не переключаем
  await ipc.gameLog({ undo: "level" });
  assert.ok(see()[0] < 70);
  fs.appendFileSync(log, up(73) + line(": Ваши пассивные умения были возвращены."));
  await ipc.gameLog({ on: true });
  assert.equal(see()[0], 73);
  assert.ok(ipc.character().alerts.some((a) => a.key === "reset") || ipc.character().sync.log.reset);
  ipc.save({ levelNow: 71 });
  assert.equal(see()[0], 71);
  await ipc.gameLog({ on: false });
  assert.equal(ipc.character().sync.log.on, false);
  const saved = fs.readFileSync(path.join(home, "profile.json"), "utf8") + fs.readFileSync(path.join(home, "log.txt"), "utf8");
  assert.ok(!/Testerka|Drugoj/.test(saved)); // имён не храним
  ipc.save({ pobFile: main, stage });
  assert.ok(see()[0] < 70); // у другого персонажа свой уровень
});
test("награда, отмеченная взятой, попадает в расчёт, сохраняется и снимается", async () => {
  ipc.save({ pobFile: path.join(root, "Builds", "Other.xml") });
  const find = () => ipc.character().rewards.list.find((r) => r.id === 49308);
  assert.equal(find().state, "verification_required");
  asked.length = 0;
  ipc.reward(49308, 0);
  assert.equal(find().state, "user_confirmed");
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(home, "worn.json"), "utf8")).rewards, { "игрок:abc": { 49308: 0 } });
  ipc.save({ pobFile: path.join(root, "Builds", "Sample.xml") });
  assert.ok(ipc.character().rewards.unknown, "собран руками, наград не видно");
  ipc.save({ pobFile: path.join(root, "Builds", "Other.xml") });
  assert.equal(find().state, "user_confirmed");
  ipc.reward(49308, null);
  assert.equal(find().state, "verification_required");
});
test("обе награды отмечены, потом персонаж импортирован заново: бонус один, отметки отслужили", async () => {
  const file = path.join(root, "Builds", "Other.xml"), was = fs.readFileSync(file, "utf8");
  const find = (id) => ipc.character().rewards.list.find((r) => r.id === id), disk = (n) => JSON.parse(fs.readFileSync(path.join(home, n), "utf8"));
  asked.length = 0;
  ipc.reward(49308, 0);
  ipc.reward(49123, 0);
  assert.deepEqual(ipc.character().sync.edits.filter((e) => e.kind === "reward").map((e) => [e.id, e.at > 0]), [[49308, true], [49123, true]]);
  assert.deepEqual(disk("worn.json").rewards["игрок:abc"], { 49123: 0, 49308: 0 });
  assert.deepEqual(Object.keys(disk("sync.json").of["игрок:abc"].at), ["49123", "49308"]);
  fs.writeFileSync(file, was.replace(/nodes="/, 'nodes="49308,49123,'));
  fs.utimesSync(file, new Date(), new Date(Date.now() + 5000));
  ipc.save({ pobFile: path.join(root, "Builds", "Sample.xml") });
  ipc.save({ pobFile: file });
  assert.deepEqual([find(49308).state, find(49123).state], ["import_confirmed", "import_confirmed"]);
  const { edits, closed, diff } = ipc.character().sync;
  assert.deepEqual([edits.filter((e) => e.kind === "reward"), closed.filter((x) => REWARD.test(x.name)).length, diff.rewards.length], [[], 2, 2]);
  fs.writeFileSync(file, was);
  fs.utimesSync(file, new Date(), new Date(Date.now() + 9000));
  ipc.save({ pobFile: path.join(root, "Builds", "Sample.xml") });
  ipc.save({ pobFile: file });
  for (const id of [49308, 49123]) ipc.reward(id, null);
});
test("не взял: больше не спрашиваем, но награда остаётся в списке; сверка с игрой хранится и стареет", async () => {
  const find = () => ipc.character().rewards.list.find((r) => r.id === 49308);
  ipc.notYet(49308, true);
  assert.deepEqual([find().state, find().denied], ["verification_required", true]);
  ipc.reward(49308, 0);
  ipc.reward(49308, null);
  assert.equal(find().denied, false);
  const fire = ipc.character().sync.now.fire;
  ipc.checkGame({ fire: String(fire), cold: "" });
  assert.deepEqual([ipc.character().sync.check.ok, ipc.character().sync.check.full, ipc.character().sync.check.stale], [true, false, false]);
  const { stage } = ipc.character().profile;
  ipc.save({ stage: ipc.character().stages.find((x) => x.id !== stage).id });
  assert.ok(ipc.character().sync.check.stale);
  ipc.save({ stage });
  ipc.checkGame(null);
  assert.equal(ipc.character().sync.check, null);
});
test("валюта: F4 даёт подсказку и не пишет в историю, F5 её не надевает", async () => {
  const text = "Item Class: Stackable Currency\nRarity: Currency\nVaal Orb\n--------\nStack Size: 1/20\n--------\nCorrupts an item", was = ipc.character().seen.length;
  await press("F4", text);
  assert.ok(card().loot);
  assert.equal(card().advice.label, "Осторожно");
  await press("F5", text);
  assert.match(card().error, /не надевают/);
  assert.equal(ipc.character().seen.length, was);
});
test("надетая вещь: карточка отвечает, что с ней делать, теми же словами, что и окно", async () => {
  const text = ring("Solid Loop", 60);
  await press("F5", text);
  await press("F4", text);
  assert.ok(card().mine);
  assert.match(card().advice.label, /Оставь|оставь|замен/i);
  assert.deepEqual(card().advice, ipc.character().worn.find((w) => w.name === "Solid Loop").advice);
});
// Вещь из импорта, а игра показывает её по-русски и уже с новым гнездом или руной.
const shell = (sockets, rune = "") => ["Класс предмета: Нательные доспехи", "Редкость: Редкий", "Грозовой панцирь", "Клёпаный жилет", "--------", "Уклонение: 100", "--------", ...(sockets ? [`Гнезда: ${sockets} `, "--------"] : []),
  "Уровень предмета: 66", "--------", ...(rune ? [rune, "--------"] : []), "+12% к сопротивлению огню", "+75 к максимуму здоровья", "45% увеличение уклонения", "+17% к сопротивлению холоду"].join("\n");
test("карточка в пути: окно персонажа ждёт, пока она не появится", async () => {
  const size = on.size;
  // Ждём, пока окно персонажа обновится после прошлых тестов.
  await nap(1200);
  const was = sent.character.length;
  await press("F4", ring("Solid Loop", 60));
  await nap(300);
  assert.equal(sent.character.length, was);
  size(null, { w: 440, h: 300, fonts: 0, draw: 3 });
  await until(() => sent.character.length > was);
  assert.match(fs.readFileSync(path.join(home, "log.txt"), "utf8").trim().split("\n").findLast((l) => /"card"/.test(l)), /"fonts":0,"draw":3/);
});
test("F5 на вещи из импорта замечает новое гнездо и новую руну, F4 запоминает их сам", async () => {
  const was = ipc.character().build.file, file = path.join(root, "Builds", "Runes.xml");
  fs.writeFileSync(file, fs.readFileSync(path.join(root, "Builds", "Sample.xml"), "utf8").replace("<Import ", '<Import lastCharacterHash="runes" ').replace("{rune}", ""));
  ipc.save({ pobFile: file });
  ipc.forget("all");
  assert.match(fs.readFileSync(path.join(home, "log.txt"), "utf8"), /"removed":\d+,"why":"кнопка «Забыть»"/);
  const holes = () => { const x = ipc.character().runes.list.find((w) => w.place === "Body Armour"); return [x.empty, x.altered]; }, on = () => ipc.character().worn.find((w) => w.place === "Body Armour");
  const cold = () => JSON.parse(fs.readFileSync(path.join(home, "worn.json"), "utf8")).of["игрок:runes"]["Body Armour"].item.mods.filter((m) => m.ref === "#% to Cold Resistance").reduce((n, m) => n + m.value, 0);
  assert.deepEqual(holes(), [1, false]);
  await press("F5", shell("S S"));
  assert.deepEqual([card().worn, card().holes, holes(), ipc.character().marked], ["already", 2, [2, false], []]);
  assert.equal(on().name, "Грозовой панцирь", "русское имя узнаём и по F5");
  const rune = "+14% к сопротивлению холоду (rune)";
  await press("F4", shell("S S", rune));
  assert.deepEqual([card().mine, card().have], [true, "Новые руны учтены"], "F4 сам обновил надетое");
  assert.deepEqual([holes(), ipc.character().marked], [[1, false], ["Body Armour"]]);
  assert.equal(ipc.character().seen.some((s) => s.name === "Грозовой панцирь"), false, "сама себе не замена");
  await press("F5", shell("S S", rune));
  assert.deepEqual([card().worn, holes(), ipc.character().marked], ["already", [1, false], ["Body Armour"]]);
  assert.equal(cold(), 31, "холод руны в записи есть");
  // Дальше вещь отмечена вручную: те же два случая.
  await press("F5", shell("S S S", rune));
  assert.deepEqual([card().worn, card().holes, holes()], ["already", 2, [2, false]]);
  await press("F5", shell("S S S", "+28% к сопротивлению холоду (rune)"));
  assert.deepEqual([card().worn, holes()], ["new", [1, false]]);
  assert.equal(JSON.parse(fs.readFileSync(path.join(home, "worn.json"), "utf8")).of["игрок:runes"]["Body Armour"].item.sockets, 3);
  await press("F5", shell("S-S-S", "+28% к сопротивлению холоду (rune)"));
  assert.equal(holes()[0], null, "незнакомую запись гнёзд за пустоту не выдаём");
  ipc.save({ pobFile: was });
});
test("повторное F4 на надетой вещи: карточка есть и с движком, и без него", async () => {
  const text = ring("Solid Loop", 60);
  assert.deepEqual(await visits(text), ["Solid Loop", "Solid Loop", "Solid Loop"]);
  assert.ok(card().mine);
  engine.emit("exit", 1); // движок упал
  await tick();
  assert.deepEqual(await visits(text), ["Solid Loop", "Solid Loop", "Solid Loop"]);
});
test("своё место: карточку ставят мышью, отмена ничего не меняет, клавиши в это время молчат", async () => {
  ipc.save({ spot: "fixed" });
  assert.equal(ipc.character().profile.spot, "tooltip", "места ещё нет");
  ipc.moveCard("start", { name: "Образец" });
  assert.ok(card().moving);
  const sentBefore = sent.result.length;
  await press("F4", ring("Solid Loop", 60));
  assert.equal(sent.result.length, sentBefore);
  ipc.moveCard("cancel");
  assert.equal(ipc.character().profile.pin, null);
  ipc.moveCard("start", { name: "Образец" });
  ipc.moveCard("done");
  assert.deepEqual([ipc.character().profile.spot, ipc.character().profile.pin], ["fixed", { x: 0.25, y: 0.5 }]);
  ipc.save({ spot: "left" });
  assert.equal(ipc.character().profile.spot, "left");
});
test("F6 отмечает наличие, надетое отмечается само, продажа убирает вещь из советов, и всё это можно вернуть", async () => {
  const saved = (name) => JSON.parse(fs.readFileSync(path.join(home, "seen.json"), "utf8")).filter((s) => s.item.name === name).at(-1), id = (name) => saved(name).id;
  await press("F6", ring("Sixth", 61));
  assert.equal(card().have, "Отмечено: есть у тебя");
  await until(() => saved("Sixth")?.have === "yes");
  ipc.have([id("Sixth")], "stash");
  await press("F6", ring("Sixth", 61));
  await nap(60);
  assert.equal(saved("Sixth").have, "stash", "точную отметку F6 не меняет");
  await press("F4", ring("Seventh", 62));
  assert.equal(card().have, "");
  await until(() => saved("Seventh"));
  ipc.save({ pool: "own" });
  assert.ok(ipc.character().own.some((s) => s.name === "Sixth"));
  assert.ok(!ipc.character().own.some((s) => s.name === "Seventh"));
  ipc.save({ pool: "all" });
  assert.equal(ipc.character().own, null);
  ipc.have([id("Sixth"), id("Seventh")], "sold");
  assert.equal(row("Sixth"), undefined);
  assert.equal(ipc.character().lost.length, 2);
  ipc.undoHave();
  assert.equal(saved("Sixth").have, "stash");
  assert.equal(saved("Seventh").have, undefined);
  // Надел кольцо: и оно, и снятое ради него точно твои. Отменил отметку: про него опять ничего не известно.
  await press("F5", ring("Seventh", 62));
  assert.equal(saved("Seventh").have, "yes");
  const place = ipc.character().worn.find((w) => w.name === "Seventh").place;
  ipc.unwear(place);
  assert.equal(saved("Seventh").have, undefined);
  ipc.forget("all");
  assert.ok(saved("Sixth"));
  assert.equal(saved("Seventh"), undefined);
  assert.deepEqual(ipc.character().trust.map((t) => t.id), ["gear", "tree", "gems", "rewards"]);
});
test("талант, отмеченный взятым, уходит в расчёт, переживает перезапись файла отметок и снимается", async () => {
  const file = () => JSON.parse(fs.readFileSync(path.join(home, "worn.json"), "utf8"));
  const before = Object.keys(file().of);
  ipc.talent(64, 0);
  assert.deepEqual(ipc.character().way.marks.map((m) => m.id), [64]);
  assert.ok(Object.values(file().talents).some((t) => t[64]));
  assert.deepEqual(Object.keys(file().of), before, "отметки вещей на месте");
  ipc.talent(64, null);
  assert.deepEqual(ipc.character().way.marks, []);
  assert.ok(Array.isArray(ipc.character().next));
});

// --- OVR-AUDIT-002 ---
const stored = (name) => { try { return JSON.parse(fs.readFileSync(path.join(home, "seen.json"), "utf8")).filter((s) => s.item.name === name); } catch { return []; } };
// Отвечает движком на всё, кроме того, что оставили без ответа: вещь даёт столько урона, сколько записано в gives.
const gives = { Alpha: 1300, Beta: 1200, Gamma: 1250 };
const nameOf = (item) => JSON.stringify(item).match(/Alpha|Beta|Gamma/)?.[0];
function serve(hold = () => false) {
  const seenCmds = [];
  const timer = setInterval(() => {
    for (let i = 0; i < asked.length; i++) {
      const q = asked[i];
      if (hold(q)) continue;
      asked.splice(i--, 1);
      seenCmds.push(q);
      const dps = (items) => Math.max(1000, ...items.map((x) => gives[nameOf(x)] || 900));
      if (q.cmd === "swap") swap(q, gives[nameOf(q.item)] || 900, 1000);
      else if (q.cmd === "start") reply(q, {});
      else if (q.cmd === "load") reply(q, { base, skill: "Bow Shot", skills: ["Bow Shot"], unknown: [] });
      else if (["sets", "runes"].includes(q.cmd)) reply(q, { list: q.sets.map((s) => { const n = dps((s.items || s).map((x) => q.items[x.key])), o = { ...numbers(n, 1000), HitDPS: n, HitBossDPS: n }; return q.cmd === "runes" && q.later ? { ...o, later: o } : o; }) });
      else reply(q, { error: "не в этом тесте" });
    }
  }, 2);
  return { cmds: seenCmds, stop: () => clearInterval(timer) };
}
const shownNames = (r) => r.list.flatMap((s) => s.items.map((i) => i.name));

test("OVR-003: продал, увидел в игре снова, вернул как было: прежнее наличие на месте", async () => {
  const s = serve();
  try {
    await press("F6", ring("Alpha", 71));
    await until(() => stored("Alpha")[0]?.have === "yes");
    const { id } = stored("Alpha")[0];
    ipc.have([id], "stash");
    ipc.have([id], "sold");
    await press("F4", ring("Alpha", 71));
    await until(() => stored("Alpha")[0]?.have === undefined);
    assert.equal(stored("Alpha")[0].id, id, "запись та же");
    ipc.undoHave();
    assert.deepEqual(stored("Alpha").map((x) => x.have), ["stash"]);
    // Отметка новее той, которую отменяют, остаётся.
    ipc.have([id], "sold");
    await press("F5", ring("Alpha", 71));
    ipc.undoHave();
    assert.equal(stored("Alpha")[0].have, "yes");
    ipc.unwear(ipc.character().worn.find((w) => w.name === "Alpha").place);
  } finally { s.stop(); }
});
test("перековал надетое и нажал F5: прежний вид уходит из советов, отмена возвращает", async () => {
  const s = serve(), forged = (life, cold, fire) => `${ring("Omega", life)}\n+${cold}% to Cold Resistance\n+${fire}% to Fire Resistance`;
  try {
    await press("F5", forged(50, 20, 10));
    const place = ipc.character().worn.find((w) => w.name === "Omega").place, [first] = stored("Omega");
    await press("F5", forged(80, 30, 25));
    await until(() => stored("Omega").length === 2);
    const now = Object.fromEntries(stored("Omega").map((x) => [x.id === first.id ? "old" : "new", x.have]));
    assert.deepEqual(now, { old: "reforged", new: "yes" });
    assert.deepEqual(ipc.character().worn.filter((w) => w.name === "Omega").map((w) => w.place), [place], "встала на то же место");
    assert.ok(!ipc.character().seen.some((x) => x.id === first.id));
    ipc.unwear(place);
    assert.equal(stored("Omega").find((x) => x.id === first.id).have, "yes");
    ipc.unwear(place);
    for (const x of stored("Omega")) ipc.forget(x.id);
  } finally { s.stop(); }
});
test("OVR-001: после продажи ни комплект, ни замены к рунам проданное не советуют, и ответ тот же, что с нуля", async () => {
  const s = serve();
  try {
    await press("F4", ring("Alpha", 71));
    await press("F4", ring("Beta", 72));
    await press("F4", ring("Gamma", 73));
    await until(() => ipc.character().settled);
    const ask = async () => { ipc.sets(); ipc.runes(); return until(() => { const c = ipc.character(); ipc.sets(); ipc.runes(); return c.sets && c.runes.result && !c.runes.result.busy && !c.runes.result.partial && c; }); };
    const all = await ask();
    assert.ok(shownNames(all.sets).includes("Alpha"));
    assert.ok(all.runes.result.next.some((x) => x.name === "Alpha"));
    // Вкладки закрыты, заново никто не спрашивает.
    ipc.have([row("Alpha").id], "sold");
    const after = ipc.character();
    assert.equal(after.sets, null);
    assert.ok(!after.runes.result?.next.length);
    const fresh = await ask();
    assert.ok(!shownNames(fresh.sets).includes("Alpha") && shownNames(fresh.sets).length);
    assert.ok(!fresh.runes.result.next.some((x) => x.name === "Alpha"));
    // Смена выбора «из чего советовать» это тоже другие кандидаты.
    ipc.save({ pool: "own" });
    assert.equal(ipc.character().sets, null);
    assert.ok(!ipc.character().runes.result?.next.length);
    ipc.save({ pool: "all" });
    ipc.undoHave();
    assert.deepEqual(shownNames((await ask()).sets), shownNames(all.sets));
  } finally { s.stop(); }
});
test("OVR-002: после F5 комплект и руны ждут только свои вещи, а итог тот же, что после полного расчёта", async () => {
  const s = serve();
  try {
    ipc.have(["Alpha", "Beta"].map((n) => row(n).id), "yes");
    ipc.save({ pool: "own" });
    // Чужая история: смотрел, но не твоё. Комплекту она не нужна.
    for (let i = 0; i < 60; i++) await press("F4", ring(`Delta${i}`, 75).replace("Item Class: Rings", "Item Class: Amulets").replace("Gold Ring", "Gold Amulet"));
    await until(() => ipc.character().settled);
    await press("F5", ring("Gamma", 73));
    const now = await until(() => { ipc.sets(); const c = ipc.character(); return c.sets && c; });
    assert.equal(now.settled, false, "история ещё не посчитана");
    assert.ok(shownNames(now.sets).includes("Alpha"));
    const set = await until(() => { ipc.runes(); const r = ipc.character().runes.result; return r && !r.busy && !r.partial && r; });
    const full = await until(() => { const c = ipc.character(); return c.settled && c; });
    ipc.sets();
    assert.deepEqual((await until(() => ipc.character().sets)).list, now.sets.list);
    ipc.runes();
    assert.deepEqual((await until(() => { const r = ipc.character().runes.result; return r && !r.busy && !r.partial && r; })).next, set.next);
    assert.ok(full);
  } finally { s.stop(); ipc.save({ pool: "all" }); }
});
test("вещь не для билда: вместо ошибки видно, что её нельзя выбрасывать; следующая ошибка карточку не держит", async () => {
  await press("F4", "Item Class: Wands\nRarity: Rare\nWand\nWithered Wand\n--------\nItem Level: 81\n--------\n+4 to Level of all Chaos Spell Skills\n55% more Spell Damage\n28% increased Cast Speed");
  assert.equal(card().error, undefined); assert.equal(card().advice.label, "Может стоить дорого, проверь"); assert.equal(card().foreign, true); assert.equal(card().market.warn, "Не продавай торговцу");
  await press("F4", "просто текст");
  assert.ok(card().error); assert.equal(card().market, undefined);
});

test("вещь с сайта торговли: читаем буфер один раз, в «есть у меня» она не попадает", async () => {
  clip = "просто текст";
  assert.match((await ipc.shopItem()).error, /Ctrl\+A/);
  clip = ring("From Site", 90);
  clip += "\n--------\nNote: ~price 5 exalted\n";
  const { ids: [id] } = await ipc.shopItem(), r = { id };
  const good = ipc.character().shop.find((x) => x.id === id);
  assert.equal(good.cost, 5); assert.equal(good.ask.firm, true);
  assert.equal(row("From Site").have, "shop");
  assert.ok(!ipc.character().own?.some((x) => x.id === r.id));
  // Купил и отметил: отметка обычная, повторное чтение с сайта её не портит.
  ipc.have([r.id], "yes");
  await ipc.shopItem();
  assert.equal(row("From Site").have, "yes");
  ipc.forget(r.id);
});
test("страница поиска целиком: сколько прочитано, лучшие по сумме, продавец", async () => {
  const one = (i) => `Site${i}\nGold Ring\nRing\nItem Level: 60\n+${10 + i} to maximum Life\nSum: ${i}\n~b/o ${i + 1} exalted\nseller${i}#1000 listed an hour ago\n`;
  clip = `Showing 63 results\n${Array.from({ length: 63 }, (_, i) => one(i)).join("")}`;
  const r = await ipc.shopItem();
  assert.deepEqual([r.read, r.left, r.ids.length], [63, 3, 60]);
  assert.equal(row("Site0"), undefined); assert.ok(row("Site62"));
  assert.equal(ipc.character().shop.find((x) => x.id === row("Site62").id).ask.seller, "seller62#1000");
  for (const id of r.ids) ipc.forget(id);
});
test("F4 на сайте торговли: читает скопированное один раз, сам ничего не нажимает, отвечает поверх браузера", async () => {
  const before = stamp, reads = electron.clipboard.readText;
  let read = 0;
  electron.clipboard.readText = () => { read++; return reads(); };
  title = "Trade - Path of Exile — Яндекс Браузер";
  try {
    const game = keys.F4;
    await until(() => keys.F4 !== game);
    await press("F4", "просто текст");
    assert.match(card().error, /Ctrl\+A/);
    clip = `Showing 2 results\n${[1, 2].map((i) => `Shop${i}\nGold Ring\nRing\nItem Level: 60\n+${50 + i} to maximum Life\nSum: ${i}\n~b/o ${i} exalted\nseller${i}#1000 listed an hour ago\n`).join("")}`;
    await keys.F4();
    assert.equal(read, 2); assert.equal(stamp, before, "сами Ctrl+C не нажимаем");
    assert.equal(card().site.all, 2);
    // Ответ дополняется сам, пока движок считает, без новых чтений.
    await until(() => { const i = asked.findIndex((q) => q.cmd === "swap"); if (i >= 0) swap(asked.splice(i, 1)[0], 1300, 1000); return card().site?.best; });
    assert.match(card().site.best.name, /^Shop/); assert.equal(read, 2);
    // Видео об игре в том же браузере: клавишу отдаём.
    title = "Path of Exile 2 гайд - YouTube - Google Chrome";
    await until(() => !held.has("F4"));
  } finally { title = "Path of Exile 2"; electron.clipboard.readText = reads; }
  const site = keys.F4;
  await until(() => keys.F4 !== site);
  for (const n of ["Shop1", "Shop2"]) ipc.forget(row(n).id);
});
test("поиск открываем, только когда польза свойств посчитана, и только на сайт торговли", async () => {
  assert.match((await ipc.shop("Ring 1")).error, /ещё не посчитана/);
  assert.match((await ipc.shop("https://example.com")).error, /ещё не посчитана/);
  assert.deepEqual(opened, []);
  await ipc.save({ budget: -5, money: "рубли" });
  const p = ipc.character().profile;
  assert.equal(p.budget, 0); assert.equal(p.money, "exalted");
});
test("похожую вещь F4 за надетую не принимает, а случайный F5 отменяется вторым нажатием", async () => {
  const bow = (name, cold, extra = [], ilvl = 70) => ["Item Class: Bows", "Rarity: Rare", name, "Warmonger Bow", "--------", "Requires: Level 10", "--------", "Sockets: S S", "--------", `Item Level: ${ilvl}`, "--------", ...extra, `Adds 10 to ${cold} Cold Damage`, "+50 to maximum Life", "+20 to Dexterity", "13% increased Critical Hit Chance"].join("\n");
  const mine = () => JSON.parse(fs.readFileSync(path.join(home, "worn.json"), "utf8")).of["игрок:"]?.["Weapon 1"] || Object.values(JSON.parse(fs.readFileSync(path.join(home, "worn.json"), "utf8")).of).map((m) => m["Weapon 1"]).find(Boolean), rune = "Adds 1 to 60 Lightning Damage (rune)";
  // Отвечает на всё, что движок спросил раньше, пока не дойдёт до загрузки персонажа.
  const loaded = async (b) => { for (;;) { const q = await until(() => asked.shift()); if (q.cmd === "load") return reply(q, { base: b, skill: "Bow Shot", skills: ["Bow Shot"], unknown: [] }); if (q.cmd === "swap") swap(q, 900, 1000); else reply(q, { error: "не в этом тесте" }); } };
  await press("F5", bow("Strong Horn", 90));
  await loaded(base);
  const time = mine().time;
  await press("F4", bow("Strong Horn", 90, [rune], 71));
  assert.equal(mine().item.mods.filter((m) => m.rune).length, 0, "другой уровень предмета: это не она");
  assert.notEqual(card().advice.label, "Это твоя вещь", "и F5 на ней не просим");
  await press("F4", bow("Strong Horn", 90, [rune]));
  assert.deepEqual([card().have, mine().item.mods.filter((m) => m.rune).length, mine().time], ["Новые руны учтены", 1, time]);
  await loaded(base);
  await press("F5", bow("Weak Song", 12));
  assert.deepEqual([card().worn, card().slip], ["new", null], "чисел ещё нет");
  await loaded(numbers(500, 1000));
  await until(() => card().slip);
  assert.deepEqual(card().slip, { name: "Strong Horn", fell: [{ name: "урон", from: 1000, to: 500 }] });
  await press("F4", bow("Weak Song", 12));
  assert.equal(card().slip.name, "Strong Horn", "предупреждение видно и по F4");
  await press("F5", bow("Weak Song", 12));
  assert.deepEqual([card().worn, card().have, mine().item.name, mine().item.mods.filter((m) => m.rune).length], [undefined, "На тебе снова «Strong Horn»", "Strong Horn", 1]);
  await loaded(base);
  // Движок свободен: слабее надетой, значит одно F5 ничего не меняет, а второе подтверждает.
  const answers = async (job) => { let on = true; job.finally(() => { on = false; }); while (on) { const q = asked.shift(); if (!q) { await tick(); continue; } if (q.cmd === "load") reply(q, { base, skill: "Bow Shot", skills: ["Bow Shot"], unknown: [] }); else if (q.cmd === "swap") reply(q, { base, own: q.item.own, slots: Object.fromEntries(q.slots.map((s) => [s, numbers(400, 1000)])), unknown: [] }); else reply(q, { error: "не в этом тесте" }); } await job; };
  await answers(until(() => ipc.character().exact.on));
  await answers(press("F5", bow("Sad Song", 11)));
  assert.deepEqual([card().worn, card().ask, mine().item.name], [undefined, true, "Strong Horn"]);
  // Вещь торговца с ценой не надевается и вторым нажатием, а F6 не называет её твоей.
  const sold = `${bow("Shop Song", 14)}\n--------\nNote: ~b/o 1 chance`;
  for (let i = 0; i < 2; i++) { await answers(press("F5", sold)); assert.deepEqual([card().worn, card().ask, mine().item.name], [undefined, false, "Strong Horn"]); }
  await answers(press("F6", sold));
  assert.equal(card().have, "");
  await answers(press("F5", bow("Sad Song", 11)));
  assert.deepEqual([card().worn, mine().item.name], ["new", "Sad Song"]);
  // Купленное из нового набора надевается сразу, и второе F5 его не снимает.
  await answers(press("F6", bow("Kit Song", 10)));
  for (const worn of ["new", "already"]) { await answers(press("F5", bow("Kit Song", 10))); assert.deepEqual([card().worn, mine().item.name], [worn, "Kit Song"]); await answers(until(() => ipc.character().exact.on)); }
  ipc.draft(); ipc.unwear("Weapon 1");
});
test("вещь торговца запоминается с ценой, а без цены в сумке становится обычной находкой", async () => {
  const text = (ask) => ["Item Class: Rings", "Rarity: Rare", "Stall Loop", "Gold Ring", "--------", "Item Level: 60", "--------", "+41 to maximum Life", "+17% to Fire Resistance", ...(ask ? ["--------", `Note: ~b/o ${ask}`] : [])].join("\n");
  await press("F4", text("5 chaos"));
  let r = row("Stall Loop");
  assert.deepEqual([r.have, r.stall, r.price.amount, r.price.currency], ["shop", true, 5, "chaos"]);
  assert.equal(ipc.character().shop.find((x) => x.id === r.id).stall, true);
  assert.equal(ipc.character().pick, null, "это не страница сайта, победителя на ней не ищем");
  await press("F4", text());
  r = row("Stall Loop");
  assert.deepEqual([r.have, r.stall, r.price], [undefined, false, null]);
  ipc.forget(r.id);
});
test("путевой камень: F4 отвечает без записи в историю, строка поиска пишется в буфер только по кнопке", async () => {
  const before = ipc.character().seen.length;
  await press("F4", ["Item Class: Waystones", "Rarity: Rare", "Dire Road", "Waystone (Tier 12)", "--------", "Item Level: 70", "--------", "Monsters deal 19% of Damage as Extra Chaos", "Monster Damage Penetrates 14% Elemental Resistances"].join("\n"));
  assert.match(card().advice.label, /^(Можно идти|Можно с подготовкой|Можно, но осторожно|Не иди)$/);
  assert.equal(ipc.character().seen.length, before);
  const r = ipc.mapSearch();
  assert.equal(r.group, 2, "группа уровней последнего прочитанного камня");
  assert.deepEqual(electron.clipboard.wrote, []);
  ipc.mapSearch(3, true);
  assert.deepEqual(electron.clipboard.wrote, ipc.mapSearch(3).line ? [ipc.mapSearch(3).line] : []);
  assert.equal(ipc.mapSearch(99).group, 2);
});
test("«Отчего умер»: отметка хранится у персонажа, повтор в ту же минуту её заменяет", () => {
  ipc.died("cold"); ipc.died("fire");
  let d = ipc.character().death;
  assert.equal(d.told.cause, "fire"); assert.equal(Object.values(ipc.character().profile.deaths).flat().length, 1);
  ipc.died("toString"); assert.equal(ipc.character().death.told.cause, "fire");
  ipc.died(null);
  d = ipc.character().death;
  assert.equal(d.told, null); assert.ok(d.causes.length > 5);
});
test("«Было и стало»: F4 до и после сферы, повторное F4 ответ не стирает", async () => {
  const text = (...l) => ["Item Class: Rings", "Rarity: Rare", "Forge Loop", "Gold Ring", "--------", "Item Level: 61", "--------", "+41 to maximum Life", "+17% to Fire Resistance", ...l].join("\n");
  await press("F4", text());
  assert.equal(card().forged, null);
  await press("F4", text("+20% to Cold Resistance"));
  assert.deepEqual(card().forged.change, { gone: [], came: ["+20% to Cold Resistance"], moved: [] });
  await press("F4", text("+20% to Cold Resistance"));
  assert.equal(card().forged.change.came.length, 1);
  await press("F4", ring("Other Loop", 30));
  assert.equal(card().forged, null);
  for (const n of ["Forge Loop", "Other Loop"]) ipc.forget(row(n).id);
});

test("уровень, указанный рукой, действует, пока файл его не догнал, и файл не меняет", async () => {
  const was = (await ipc.character()).build.level, at = async (n) => { await ipc.save({ levelNow: n }); return ipc.character(); };
  const up = await at(was + 3);
  assert.equal(up.now.level, was + 3); assert.equal(up.build.level, was);
  assert.equal((await at(was - 1)).now.level, was, "ниже файла не опускаем");
  assert.equal((await at(0)).now.level, was);
});

test("свои цели и сохранённые сборки переживают запись на диск", async () => {
  await ipc.save({ aim: "custom" });
  await ipc.save({ mix: { add: true } }); await ipc.save({ mix: { name: "Боссы", w: { boss: 100 } } });
  const file = () => JSON.parse(fs.readFileSync(path.join(home, "profile.json"), "utf8"));
  assert.deepEqual([file().mixes.map((m) => m.name), file().mixId, file().mixes[1].w.boss], [["Моя цель", "Боссы"], "m2", 100]);
  await ipc.save({ mix: { id: "m1" } });
  assert.equal(ipc.character().mixes.at, "m1"); assert.equal(file().mixes[1].w.boss, 100);
  assert.equal(ipc.snap({ name: "До лука" }).ok, true);
  const s = ipc.character().snaps;
  assert.deepEqual([s.list.length, s.list[0].name, s.open.rows.length], [1, "До лука", 0]);
  assert.match(fs.readFileSync(path.join(home, "snaps.json"), "utf8"), /До лука/);
  ipc.snap({ remove: s.list[0].id });
  assert.equal(ipc.character().snaps.list.length, 0);
});

test("F3 на панелях игры обновляет персонажа без импорта, отмена возвращает файл", async () => {
  for (const q of asked.splice(0)) reply(q, { error: "не в этом тесте" });
  const tree = [[46990, 50459], [50459, 7], [7, 8], [8]].map(([id, ...links]) => ({ id, x: 0, y: 0, type: "Normal", any: id === 8 || undefined, links })), next = (cmd) => until(() => { for (const q of asked.splice(0)) { if (q.cmd === cmd) return q; reply(q, { error: "не в этом тесте" }); } return null; }), loaded = async (more = {}) => { const q = await next("load"); reply(q, { base, skill: "Bow Shot", skills: ["Bow Shot"], unknown: [], map: tree, gems: [{ name: "Voltaic Mark", own: q.gems["Voltaic Mark"] || 13, full: (q.gems["Voltaic Mark"] || 13) + 1 }], ...more }); await tick(); await tick(); return q; };
  const rect = { x: 0, y: 0, width: 1920, height: 1080 }, view = () => ipc.character();
  const at = (text, x, y) => text.split(" ").map((t, i, all) => ({ text: t, x: x + all.slice(0, i).join(" ").length * 9 + (i ? 9 : 0), y, w: t.length * 9, h: 14 }));
  const look = async (...answers) => { looks.length = 0; const done = keys.F3(); for (const a of answers) { const q = await until(() => looks.shift()); if (q.cmd === "read") eye.emit("message", { id: q.id, taken: true, rect }); eye.emit("message", { id: q.id, ...a(q) }); } await done; };
  // Расчёт ещё не знает дерева: просим заново, сменив этап туда и обратно.
  fs.utimesSync(view().build.file, new Date(1e12), new Date(1e12)); ipc.save({ pobFile: view().build.file });
  engine.emit("exit"); await tick();
  const { stage } = view().profile; ipc.save({ stage: view().stages.find((x) => x.id !== stage).id }); reply(await next("start"), {}); await loaded(); ipc.save({ stage }); await loaded();
  const was = view().build.level, words = (level) => [at(`Уровень ${level} Снайпер`, 78, 129), at("Сила", 413, 129), at("105", 541, 129), at("Ловкость", 413, 153), at("95", 541, 153), at("Интеллект", 413, 177), at("100", 541, 177), at("Огонь", 114, 480), at("75% (81%)", 226, 480)];
  const hero = (level) => () => ({ panel: "hero", h: 1080, rect, passes: [words(level), words(level)] });
  await look(hero(was - 1)); assert.equal(view().now.level, was, "персонаж ниже уровнем чужой");
  await look(hero(was + 2));
  assert.equal(view().now.level, was + 2); assert.equal(view().build.level, was); assert.equal(view().sync.check.game.fire, 81); assert.equal(view().sync.need, 2);
  await look(() => ({ panel: "tree", rect }), (q) => { assert.equal(q.cmd, "tree"); assert.deepEqual(q.have, [46990, 50459]); return { tree: { added: [7, 8], removed: [46990], seen: 9 } }; });
  const q = await loaded({ marked: [7, 8] });
  assert.deepEqual([q.talents, q.gone], [[{ id: 7 }, { id: 8, pick: 2 }], [46990]]);
  // Сила выше расчёта на 5, ловкость ниже на 5: на новом узле выбрана сила.
  assert.deepEqual((await loaded({ marked: [7, 8] })).talents, [{ id: 7 }, { id: 8, pick: 1 }]);
  assert.deepEqual(view().sync.edits.slice(0, 2).map((e) => [e.kind, e.name]), [["hero", `Уровень ${was + 2}`], ["tree", "Взято: 2 таланта, снято: 1 талант"]]);
  const rows = [at("Умения", 300, 62), at("Вместимость камней поддержки", 200, 105), at("Выстрел из лука", 167, 350), at("Уровень: 16", 337, 352), at("Вольтова метка", 167, 200), at("Уровень: 16", 337, 202)], name = require("../src/data/gems.json")["Voltaic Mark"]; rows[4] = at(name, 167, 200);
  await look(() => ({ panel: "skills", h: 1080, rect, passes: [rows, rows] }));
  assert.deepEqual((await loaded()).gems, { "Voltaic Mark": 15 });
  assert.ok(view().sync.edits.some((e) => e.kind === "gems" && /\+2$/.test(e.name)));
  fs.utimesSync(view().build.file, new Date(1e12), new Date(1e12));
  const disk = JSON.parse(fs.readFileSync(path.join(home, "sync.json"), "utf8")); assert.ok(Object.values(disk.of).some((r) => r.scan?.gems["Voltaic Mark"]?.level === 15));
  for (const kind of ["hero", "tree", "gems"]) ipc.scanUndo(kind);
  const back = await loaded(); assert.deepEqual([back.talents, back.gone, back.gems, view().now.level, view().sync.check], [[], [], {}, was, null]);
  assert.ok(!view().sync.edits.some((e) => ["hero", "tree", "gems"].includes(e.kind)));
});
