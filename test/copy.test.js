"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { copyItem } = require("../src/copy");
const { parseItem } = require("../src/item");
const { judge } = require("../src/judge");
const { parseBuild, pickBuild, buildFolders } = require("../src/pob");
const { DEFAULT_PROFILE: BASE } = require("../src/build");
const DEFAULT_PROFILE = { ...BASE, target: "leveling" }; // быстрая оценка по гайду

// Текст набран по скриншоту из русской игры: лук, который окно не узнало.
const bow = fs.readFileSync(path.join(__dirname, "bow-ru.txt"), "utf8").replace(/\r?\n/g, "\r\n");

// События: [через сколько мс, что стало в буфере]; null значит «занят».
function fake(events, before = "старый текст", active = true) {
  let ms = 0, pressed = false, presses = 0;
  const past = () => (pressed ? events.filter(([at]) => at <= ms) : []);
  return {
    active: () => active,
    press: () => { pressed = true; presses++; }, presses: () => presses,
    stamp: () => 7 + past().filter((e) => !e[2]).length,
    hasText: () => { const e = past().at(-1); return e ? e[1] !== "" : !!before; },
    read: async () => { const e = past().at(-1); if (e && e[1] === null) throw new Error("busy"); return e ? e[1] : before; },
    sleep: async (n) => { ms += n; },
  };
}
const run = async (...a) => { const f = fake(...a); const r = await copyItem(f); assert.equal(f.presses(), 1); return r; };

test("буфер очищен раньше, чем записан текст", async () => {
  const r = await run([[20, ""], [160, bow]]);
  assert.equal(r.reason, "item");
  assert.equal(r.text, bow);
});
test("буфер занят: одно чтение, сами не повторяем", async () => {
  const r = await run([[20, null], [300, bow, true]]);
  assert.deepEqual([r.reason, r.log.reads], ["empty", 1]);
});
test("активно другое окно: Ctrl+C не нажимаем и буфер не читаем", async () => {
  const f = fake([[20, bow]], "пароль", false);
  const r = await copyItem(f);
  assert.deepEqual([r.reason, r.text, r.log.reads, f.presses()], ["away", "", 0, 0]);
});
test("читаем один раз за нажатие", async () => {
  assert.equal((await run([[20, ""], [60, "x"], [100, bow]])).log.reads, 1);
  assert.equal((await run([[20, "чужое"], [400, bow]])).log.reads, 1);
});
test("прошлая вещь записалась с опозданием: берём ту, что пришла следом", async () => {
  const r = await run([[20, bow.replace("Разрушительная выемка", "Прошлый лук")], [80, bow]]);
  assert.match(r.text, /Разрушительная выемка/);
});
test("причины отказа различаются", async () => {
  assert.equal((await run([])).reason, "silent");
  assert.equal((await run([[20, ""]])).reason, "empty");
  assert.equal((await run([[20, "пароль"]])).reason, "foreign");
  assert.equal((await run([[20, "Редкость: Камень\r\nОгненный шар\r\n--------\r\nУровень: 5"]])).reason, "unknown");
});
test("русский лук со скриншота разбирается целиком, метка кодировки не мешает", async () => {
  assert.equal((await run([[20, "\ufeff" + bow]])).reason, "item");
  const item = parseItem("\ufeff" + bow);
  assert.deepEqual([item.slot, item.name, item.base, item.unknown], ["bow", "Разрушительная выемка", "Лук с двойными плечами", []]);
  assert.equal(judge(item, DEFAULT_PROFILE).dps, "DPS 205");
});

test("ушёл в другое окно, пока ждали: буфер не читаем", async () => {
  const f = fake([[20, bow]]);
  let checks = 0;
  const r = await copyItem({ ...f, active: () => checks++ === 0 });
  assert.deepEqual([r.reason, r.text, r.log.reads, f.presses()], ["away", "", 0, 1]);
});

const sample = parseBuild(fs.readFileSync(path.join(__dirname, "pob-sample.xml"), "utf8"));
test("пустой билд персонажем не считается, даже выбранный", () => {
  const builds = { new: { ...sample, name: "Unnamed build", level: 1, worn: [], imported: false }, me: { ...sample, name: "me", imported: true } };
  const list = [{ file: "new" }, { file: "me" }], read = (e) => builds[e.file];
  assert.equal(pickBuild(list, read).build.name, "me");
  assert.deepEqual(pickBuild(list.slice(0, 1), read), { build: null, empty: "Unnamed build", foreign: "" });
  assert.deepEqual(pickBuild(list, read, "new"), { build: null, empty: "Unnamed build", foreign: "" });
  builds.guide = { ...sample, name: "guide", imported: false };
  assert.deepEqual(pickBuild([{ file: "guide" }], read), { build: null, empty: "", foreign: "guide" });
  assert.equal(pickBuild([{ file: "guide" }], read, "guide").build.name, "guide");
  assert.deepEqual(pickBuild([], read), { build: null, empty: "", foreign: "" });
});
test("находим папку билдов переносного Path of Building", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "poe2-"));
  fs.mkdirSync(path.join(root, "PoB"));
  fs.writeFileSync(path.join(root, "PoB", "Settings.xml"), '<PathOfBuilding2><Misc a="1" buildPath="D:/Мои &amp; билды/"/></PathOfBuilding2>');
  assert.deepEqual(buildFolders(root), [path.join(root, "PoB", "Builds"), "D:/Мои & билды/"]);
  assert.deepEqual(buildFolders(path.join(root, "нет")), []);
});
