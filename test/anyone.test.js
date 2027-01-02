"use strict";
// Окно для любого персонажа: виды вещей, руки, этапы, перевод вещей. Без отдельных билдов.
const test = require("node:test");
const assert = require("node:assert/strict");
const { placesFor, handsFull, frees, settle, groupOf, WEAPONS, NAMES } = require("../src/places");
const { actAt, FRESH } = require("../src/build");
const { parseItem } = require("../src/item");
const { toEnglish } = require("../src/english");
const { slotsOf } = require("../src/slots");
const WEAPON_DATA = require("../src/data/weapons.json"), KNOWN = require("../src/data/known.json"), ICONS = require("fs").readFileSync(require.resolve("../src/icons"), "utf8"), TRADE = require("../src/data/trade.json");

const on = (main, off) => [main && { place: "Weapon 1", slot: main, name: main }, off && { place: "Weapon 2", slot: off, name: off }].filter(Boolean);
test("двуручное занимает обе руки, колчан только к луку", () => {
  assert.deepEqual(placesFor("shield", on("staff")), []);
  assert.match(handsFull("shield", on("staff")), /обе руки/);
  assert.match(handsFull("quiver", on("wand", "focus")), /только с луком/);
  assert.match(handsFull("shield", on("bow", "quiver")), /только колчан/);
  assert.deepEqual(placesFor("quiver", on("bow")), ["Weapon 2"]);
  assert.deepEqual(placesFor("focus", on("wand", "shield")), ["Weapon 2"]);
  assert.deepEqual(placesFor("staff", on("wand", "focus")), ["Weapon 1"]);
});
test("двуручное снимает вторую руку, а законная пара из самого билда остаётся", () => {
  assert.equal(frees("staff", on("wand", "focus")).slot, "focus");
  assert.equal(frees("sceptre", on("wand", "focus")), null);
  assert.deepEqual(settle(on("staff", "focus")).map((w) => w.slot), ["staff"]);
  assert.equal(settle(on("mace2", "shield"), on("mace2", "shield")).length, 2);
  assert.equal(frees("sword2", on("mace2", "shield")), null, "«Кровь гиганта»: двуручный меч щит не снимет");
  assert.equal(frees("staff", on("mace2", "shield")).slot, "shield");
  assert.equal(settle(on("axe2", "shield"), on("mace2", "shield")).length, 2);
  assert.equal(groupOf("spear", on("wand", "focus")), groupOf("wand", on("wand", "focus")), "оружие сравнивают между собой");
});
test("у каждого вида оружия есть имя, значок и раздел торговли", () => {
  for (const s of WEAPONS) assert.ok(NAMES[s] , s);
  for (const s of WEAPONS) assert.ok(new RegExp(`^\\s*"?${s}"?:`, "m").test(ICONS), `значок ${s}`);
  assert.ok(Object.keys(WEAPON_DATA).length > 300);
  for (const w of Object.values(WEAPON_DATA)) assert.ok(w.aps > 0);
  assert.ok(TRADE);
});
test("оружие любого вида разбирается и переводится для расчёта", () => {
  const kinds = { "Wands|Withered Wand": "wand", "Staves|Ashen Staff": "staff", "Foci|Twig Focus": "focus", "Quarterstaves|Wrapped Quarterstaff": "quarterstaff", "Spears|Hardwood Spear": "spear", "Crossbows|Makeshift Crossbow": "crossbow" };
  for (const [k, slot] of Object.entries(kinds)) {
    const [cls, base] = k.split("|"), item = parseItem(`Item Class: ${cls}\nRarity: Rare\nTest Thing\n${base}\n--------\nItem Level: 70\n--------\n+30% to Fire Resistance`);
    assert.equal(item?.slot, slot, k); assert.ok(toEnglish(item), k);
  }
});
test("в рейтинге места по оружию: у посоха нет второй руки, у лука есть колчан", () => {
  const rows = (w) => slotsOf({ worn: w, aim: require("../src/aims").AIMS.find((a) => a.id === "even") || require("../src/aims").AIMS[0] }).map((r) => r.place);
  assert.ok(!rows(on("staff")).includes("Weapon 2")); assert.ok(rows(on("bow")).includes("Weapon 2")); assert.ok(rows(on("wand", "focus")).includes("Weapon 2"));
});
test("штраф сопротивлений кампании зависит от уровня, новичка до предела не гоним", () => {
  assert.deepEqual([1, 16, 33, 46, 54, 61].map((l) => actAt(l).penalty + 0), [0, -10, -20, -30, -40, -50]);
  assert.ok(actAt(4).enough < actAt(61).enough); assert.equal(actAt(0).penalty, -50);
  assert.deepEqual([FRESH.dex, FRESH.fire, FRESH.numbersAt], [0, 0, 0], "чужих чисел нет");
});
test("метки свойств: только точно, примерно, не умеем", () => {
  assert.deepEqual([...new Set(Object.values(KNOWN.stats))].sort(), ["approx", "exact", "none"]);
  assert.equal(KNOWN.stats["# to maximum Life"], "exact"); assert.ok(KNOWN.unknown.length);
});
