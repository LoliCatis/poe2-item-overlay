"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { worth, warn } = require("../src/value");
const { parseItem } = require("../src/item");

const item = (cls, base, lines, { ilvl = 82, rarity = "Rare", extra = "", name = "Test Name" } = {}) =>
  parseItem(`Item Class: ${cls}\nRarity: ${rarity}\n${rarity === "Rare" ? `${name}\n` : ""}${base}\n--------\n${extra}Item Level: ${ilvl}\n--------\n${lines.map((l) => (typeof l === "string" ? l : `{ ${l[0]} Modifier "x" }\n${l[1]}`)).join("\n")}`);
const see = (...a) => worth(item(...a));

test("жезл мага хаоса понят, хотя для лучника он не нужен", () => {
  const w = see("Wands", "Withered Wand", [["Prefix", "+4 to Level of all Chaos Spell Skills"], ["Prefix", "55% more Spell Damage"], ["Suffix", "28% increased Cast Speed"]]);
  assert.equal(w.level, "dear"); assert.deepEqual(w.builds, ["маги хаоса"]); assert.equal(warn(w), "Не продавай торговцу");
});
test("одно выдающееся свойство уже повод проверить", () => {
  assert.equal(see("Boots", "Rawhide Boots", ["35% increased Movement Speed"]).level, "dear");
  assert.equal(see("Amulets", "Gold Amulet", ["+3 to Level of all Projectile Skills"]).level, "dear");
  assert.equal(see("Amulets", "Gold Amulet", ["+48 to Spirit"]).level, "dear");
});
test("слабая вещь названа слабой без предупреждения", () => {
  const w = see("Rings", "Iron Ring", ["+6 to Dexterity", "+15 to maximum Mana"]);
  assert.equal(w.level, "low"); assert.equal(warn(w), "");
});
test("непонятое, неопознанное и незнакомая основа: не мусор, а проверка", () => {
  assert.equal(see("Rings", "Iron Ring", ["+6 to Dexterity", "7% increased Something Unheard"]).level, "check");
  assert.equal(see("Rings", "Unheard Ring", ["+6 to Dexterity"]).level, "check");
  const u = worth(parseItem("Item Class: Rings\nRarity: Rare\nIron Ring\n--------\nItem Level: 80\n--------\nUnidentified"));
  assert.equal(u.level, "check"); assert.ok(warn(u));
});
test("встроенное свойство основы и руны ценности не добавляют", () => {
  const a = see("Amulets", "Gold Amulet", ["19% increased Rarity of Items found (implicit)", "+6 to Dexterity"]);
  assert.equal(a.level, "low");
  const b = see("Boots", "Rawhide Boots", ["+45% to Cold Resistance (rune)", "+6 to Dexterity"]);
  assert.equal(b.good.length, 0);
});
test("волшебная с сильным свойством и хорошая основа высокого уровня сохраняются", () => {
  assert.equal(see("Bows", "Heavy Bow of Testing", [["Prefix", "+5 to Level of all Projectile Skills"]], { rarity: "Magic" }).level, "base");
  const top = Object.entries(require("../src/data/market.json").bases).find(([, b]) => b[2] >= 65 && b[1] >= 0 && !b[3].length)[0];
  assert.equal(see("Two Hand Maces", top, [], { rarity: "Normal" }).level, "base");
  assert.equal(see("Two Hand Maces", top, [], { rarity: "Normal", ilvl: 60 }).level, "low");
});
test("дорогая вещь не дешевеет от лишнего слабого свойства", () => {
  const lines = ["+145 to maximum Life", "+44% to Fire Resistance", "+44% to Cold Resistance"], order = ["low", "plain", "check", "hope", "base", "combo", "dear"];
  let was = -1;
  for (let i = 0; i <= lines.length; i++) { const n = order.indexOf(see("Amulets", "Gold Amulet", [...lines.slice(0, i), "+6 to Dexterity"]).level); assert.ok(n >= was, `${i}: ${n} < ${was}`); was = n; }
});
test("в ценности нет ни цены, ни валюты: баллы в деньги не переводим", () => {
  const w = see("Amulets", "Gold Amulet", ["+3 to Level of all Projectile Skills", "+150 to maximum Life"]);
  assert.doesNotMatch(JSON.stringify(w), /дивайн|экзальт|div/);
});
test("у каждого правила есть номер и источник", () => {
  const d = require("../src/data/demand.json"), all = [...d.archetypes, ...d.combos, ...d.alone];
  assert.equal(new Set(all.map((x) => x.id)).size, all.length);
  for (const x of all) assert.match(x.src, /^(SRC|HYP)-\d+/);
});
test("обычное копирование без строк о префиксах не теряет предупреждение", () => {
  const w = see("Bows", "Heavy Bow of Testing", ["+5 to Level of all Projectile Skills"], { rarity: "Magic" });
  assert.equal(w.level, "base"); assert.ok(warn(w));
  assert.equal(see("Bows", "Heavy Bow", ["+5 to Level of all Projectile Skills", "+20 to Dexterity"]).level, "hope");
  assert.match(see("Rings", "Iron Ring", ["+6 to Dexterity"]).craft, /не меньше 5/);
});

test("ровная вещь не теряется: сопротивления вместе и весь физический урон", () => {
  const ring = see("Rings", "Iron Ring", ["+100 to maximum Life", "+30% to Fire Resistance", "+30% to Cold Resistance", "+30% to Lightning Resistance"]);
  assert.ok(ring.keep); assert.deepEqual(ring.rules, ["VAL-R6"]); assert.match(ring.why, /сопротивлений вместе 90%, здоровье 100/);
  assert.equal(see("Rings", "Iron Ring", ["+40 to maximum Life", "+15% to Fire Resistance", "+15% to Cold Resistance", "+15% to Lightning Resistance"]).keep, false);
  const bow = ["Adds 22 to 38 Physical Damage", "12% increased Attack Speed"];
  assert.ok(see("Bows", "Dualstring Bow", ["130% increased Physical Damage", "45% increased Physical Damage", ...bow]).keep);
});
test("сильные свойства, спрос на которые не изучен, не зовём низким потенциалом", () => {
  const w = see("Sceptres", "Rattling Sceptre", ["Allies in your Presence have 15% increased Attack Speed", "Allies in your Presence have 15% increased Cast Speed"]);
  assert.notEqual(w.level, "low");
});
test("вещь, сильная для своего уровня, годится на прокачку, хотя до лучших ступеней ей далеко", () => {
  const lines = [["Prefix", "20% increased Movement Speed"], ["Suffix", "+25% to Cold Resistance"], ["Suffix", "+24% to Fire Resistance"]];
  const w = see("Boots", "Rawhide Boots", lines, { ilvl: 40 });
  assert.equal(w.level, "early"); assert.ok(w.keep); assert.deepEqual(w.rules, ["VAL-L1"]);
  // Те же числа на вещи для конца игры и на совсем ранней ничего не значат.
  assert.notEqual(see("Boots", "Rawhide Boots", lines, { ilvl: 82 }).level, "early");
  assert.notEqual(see("Boots", "Rawhide Boots", [["Prefix", "10% increased Movement Speed"], ["Suffix", "+8% to Cold Resistance"], ["Suffix", "+8% to Fire Resistance"]], { ilvl: 8 }).level, "early");
  assert.notEqual(see("Boots", "Rawhide Boots", lines.slice(1), { ilvl: 40 }).level, "early");
});
test("на свободное место называем то, что может выпасть и нужно тому же билду", () => {
  const bow = see("Bows", "Crude Bow", [["Prefix", "160% increased Physical Damage"]]);
  assert.match(bow.craft, /просится: \+\d+ к уровню всех камней умений снарядов или добавляет в среднем до/);
  // Суффиксы заняты: советуем только префиксы. Мест нет или стороны неизвестны: молчим.
  const ring = see("Rings", "Iron Ring", [["Prefix", "Adds 20 to 30 Cold damage to Attacks"], ["Suffix", "+45% to Cold Resistance"], ["Suffix", "+45% to Fire Resistance"], ["Suffix", "+45% to Lightning Resistance"]]);
  assert.doesNotMatch(ring.craft, /сопротивлению/);
  assert.doesNotMatch(see("Bows", "Crude Bow", ["160% increased Physical Damage"]).craft, /просится/);
});
test("самоцвет: единственная ступень не делает свойство редким (VAL-S2)", () => {
  const DATA = require("../src/data/market.json");
  const base = Object.entries(DATA.bases).find(([, x]) => DATA.tables[x[1]].slot === "jewel"), wants = new Set(require("../src/data/demand.json").archetypes.flatMap((a) => Object.keys(a.wants)));
  const dull = Object.entries(DATA.tables[base[1][1]].mods).filter(([ref, m]) => m.tiers.length === 1 && !wants.has(ref) && !ref.includes(" + ")).slice(0, 3);
  assert.equal(dull.length, 3);
  const w = worth({ slot: "jewel", rarity: "rare", base: base[0], name: "X", props: { ilvl: 60 }, unknown: [], mods: dull.map(([ref, m]) => ({ ref, value: m.tiers[0][1][0], text: ref })) });
  assert.equal(w.level, "plain");
});
test("броня против стихий: вещь придержи, даже если самому она не нужна", () => {
  const item = (n, ...more) => parseItem(["Класс предмета: Шлемы", "Редкость: Редкий", "Пробный шлем", "Большой шлем воина", "--------", "Уровень предмета: 75", "--------", `+${n}% брони также применяется к получаемому урону от стихий`, ...more].join("\n"));
  const one = worth(item(40));
  assert.equal(one.keep, true); assert.equal(one.level, "hope"); assert.deepEqual(one.builds, ["билды на броне"]); assert.equal(warn(one), "Не продавай торговцу");
  assert.equal(worth(item(22)).keep, false, "слабая ступень не повод беречь");
  const two = worth(item(40, "+150 к максимуму здоровья"));
  assert.equal(two.level, "combo"); assert.match(two.why, /броня против стихий/);
});
test("белые кольца, амулеты и луки с открытым главным свойством это основа, а не мусор", () => {
  const { parseItem } = require("../src/item"), { worth } = require("../src/value");
  const white = (cls, base, lvl) => worth(parseItem(`Item Class: ${cls}\nRarity: Normal\n${base}\n--------\nItem Level: ${lvl}`)).level;
  assert.deepEqual([74, 75, 82].map((l) => white("Rings", "Gold Ring", l)), ["low", "base", "base"]);
  assert.deepEqual([74, 75, 82].map((l) => white("Amulets", "Gold Amulet", l)), ["low", "base", "base"]);
  assert.deepEqual([80, 81, 82].map((l) => white("Bows", "Gemini Bow", l)), ["low", "base", "base"]);
  assert.equal(white("Foci", "Twig Focus", 60), "low");
  assert.equal(worth(parseItem("Item Class: Rings\nRarity: Normal\nGold Ring\n--------\nItem Level: 78")).why, "уровень предмета 78: на ней уже открыт лучший урон к атакам, такие берут под крафт");
});
test("лук с «Наследием Ливня перьев»: урон в секунду без завышения", () => {
  const { parseItem } = require("../src/item"), { bowDps } = require("../src/judge"), { nowOf } = require("../src/wants");
  const bow = (...m) => parseItem(["Item Class: Bows", "Rarity: Rare", "Test Song", "Gemini Bow", "--------", "Physical Damage: 100-200", "Attacks per Second: 2.00", "--------", "Item Level: 81", "--------", ...m, "--------", "100% increased Physical Damage"].join("\n"));
  const rune = bow("50% increased Attack Speed (rune)", "20% less Attack Damage (rune)");
  assert.equal(bowDps(rune), 240); assert.equal(nowOf(rune, "dps"), 240); assert.equal(bowDps(bow("10% increased Attack Speed (rune)")), 300);
});
