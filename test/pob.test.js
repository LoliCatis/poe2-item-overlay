"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { parseBuild, listBuilds } = require("../src/pob");
const { parseItem } = require("../src/item");
const { judge, inspect } = require("../src/judge");
const { DEFAULT_PROFILE: BASE } = require("../src/build");
const DEFAULT_PROFILE = { ...BASE, target: "leveling" }; // быстрая оценка по гайду
const s = require("../src/sample");
// Файл создан самим Path of Building, вещи в нём придуманы.
const xml = fs.readFileSync(path.join(__dirname, "pob-sample.xml"), "utf8");
const b = parseBuild(xml);

test("персонаж из файла PoB", () => {
  assert.equal(b.level, 66);
  assert.equal(b.className, "Deadeye");
  assert.deepEqual([b.str, b.dex, b.int, b.life, b.mana], [7, 15, 7, 937, 308]);
  assert.deepEqual([b.fire, b.cold, b.lightning, b.chaos], [-40, -20, -32, 0]);
  assert.deepEqual(b.worn.map((w) => [w.place, w.slot]), [["Weapon 1", "bow"], ["Body Armour", "body_armour"], ["Ring 1", "ring"], ["Ring 2", "ring"]]);
  assert.deepEqual(b.worn.flatMap((w) => w.unknown), []);
});
test("диапазоны PoB превращаются в числа", () => {
  const body = b.worn.find((w) => w.slot === "body_armour");
  const v = Object.fromEntries(body.mods.map((m) => [m.ref, m.value]));
  assert.deepEqual(v, { "#% to Fire Resistance": 12, "# to maximum Life": 75, "#% increased Evasion Rating": 45, "#% to Cold Resistance": 17 });
});
test("недописанный и чужой файл не читаем", () => {
  assert.equal(parseBuild(xml.slice(0, -40)), null);
  assert.equal(parseBuild("<PathOfBuilding></PathOfBuilding>"), null);
});
test("сравнение с надетым нагрудником", () => {
  const r = judge(parseItem(s.chestRu), { ...DEFAULT_PROFILE }, b.worn);
  assert.equal(r.compare.verdict, "better");
  assert.match(r.stats.find((x) => x.ref === "# to maximum Life").deltaText, /\+85/);
  assert.match(r.stats.find((x) => x.ref === "#% increased Evasion Rating").deltaText, /−18/);
  // Холод 24: снимаем 17, добавляем 34.
  assert.deepEqual(r.compare.resists, [{ key: "cold", name: "холод", from: 24, to: 41 }]);
});
test("кольцо сравниваем со слабым из двух и показываем потери", () => {
  const ring = "Item Class: Rings\nRarity: Rare\nNew\nGold Ring\n--------\nItem Level: 60\n--------\n+120 to maximum Life\n+30% to Cold Resistance";
  const r = judge(parseItem(ring), DEFAULT_PROFILE, b.worn);
  assert.equal(r.compare.verdict, "better");
  assert.ok(["Grim Band", "Rune Loop"].includes(r.compare.name));
  assert.ok(r.compare.lost.every((t) => /[а-я]/i.test(t)), r.compare.lost.join());
});
test("надетая вещь узнаёт себя", () => {
  const ring = "Item Class: Rings\nRarity: Rare\nGrim Band\nGold Ring\n--------\nItem Level: 60\n--------\n10% increased Rarity of Items found (implicit)\n--------\nAdds 5 to 9 Fire damage to Attacks\n+15% to Cold Resistance";
  assert.equal(judge(parseItem(ring), DEFAULT_PROFILE, b.worn).compare.text, "Это сейчас на тебе");
  // То же имя, но другой ролл: это уже другая вещь, её надо сравнивать.
  assert.notEqual(judge(parseItem(ring.replace("+15%", "+40%")), DEFAULT_PROFILE, b.worn).compare.text, "Это сейчас на тебе");
});
test("список надетого на русском, слабые сверху", () => {
  const list = inspect(b.worn, DEFAULT_PROFILE);
  assert.equal(list.length, 4);
  for (let i = 1; i < list.length; i++) assert.ok(list[i].score >= list[i - 1].score);
  assert.ok(list.flatMap((x) => x.stats).every((x) => /[а-я]/i.test(x.text)));
});
test("поиск билдов: свежие сверху, пропавшая папка не мешает", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pob-"));
  fs.mkdirSync(path.join(dir, "sub"));
  fs.writeFileSync(path.join(dir, "old.xml"), xml);
  fs.writeFileSync(path.join(dir, "sub", "new.xml"), xml);
  fs.utimesSync(path.join(dir, "old.xml"), 1, 1);
  assert.deepEqual(listBuilds([dir, path.join(dir, "нет")]).map((x) => x.name), ["new", "old"]);
  fs.rmSync(dir, { recursive: true });
});
test("штраф к сопротивлениям берём из файла, без записи он как после кампании", () => {
  const xml = fs.readFileSync(path.join(__dirname, "pob-sample.xml"), "utf8");
  assert.equal(parseBuild(xml).penalty, -60);
  assert.equal(parseBuild(xml.replace('<ConfigSet id="1">', '<ConfigSet id="1"><Input name="resistancePenalty" number="-50"/>')).penalty, -50);
});
test("одна вещь с английским и русским именем узнаётся по свойствам", () => {
  const { sameItem } = require("../src/judge");
  const { parseItem } = require("../src/item");
  const { parsePobItem } = require("../src/pob");
  const ru = parseItem(fs.readFileSync(path.join(__dirname, "ring-ru.txt"), "utf8"));
  const en = (fire) => parsePobItem(`Rarity: RARE\nRune Seal\nRuby Ring\nItem Level: 60\nImplicits: 1\n{range:0.5}+25% to Fire Resistance\nAdds 1 to 38 Lightning damage to Attacks\n+68 to maximum Mana\n17% increased Rarity of Items found\n+19% to Lightning Resistance\n+${fire}% to Fire Resistance\nLeeches 5.72% of Physical Damage as Mana`);
  assert.ok(sameItem(ru, en(14)));
  assert.ok(!sameItem(ru, en(11)));
  assert.ok(!sameItem(en(14), { ...en(14), name: "Other Grip" }), "на одном языке разные имена значат разные вещи");
});
test("урон лука из билда считаем сами, он сходится с тем, что пишет игра", () => {
  const { parsePobItem } = require("../src/pob");
  const { parseItem } = require("../src/item");
  const game = parseItem(fs.readFileSync(path.join(__dirname, "bow-ru.txt"), "utf8")).props;
  const mine = parsePobItem("Rarity: RARE\nX\nDouble Limb Bow\nItem Level: 62\nQuality: 20\nImplicits: 1\n{rune}Adds 2 to 60 Lightning Damage\n50% increased Physical Damage\nAdds 22 to 36 Cold Damage\nAdds 4 to 68 Lightning Damage").props;
  assert.deepEqual([mine.phys, mine.ele, mine.aps], [game.phys, game.ele, game.aps]);
});
