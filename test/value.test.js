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
