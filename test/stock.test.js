"use strict";
// Что у игрока есть на самом деле: отметки, предел истории и разные вещи с одним именем.
const test = require("node:test");
const assert = require("node:assert/strict");
const { remember, clean, rank } = require("../src/seen");
const stock = require("../src/stock");
const { candidates } = require("../src/optimizer");
const { DEFAULT_PROFILE } = require("../src/build");
const { parseItem } = require("../src/item");

const ring = (name, lines, level = 70) => parseItem(`Item Class: Rings\nRarity: Rare\n${name}\nGold Ring\n--------\nRequires: Level 10\n--------\nItem Level: ${level}\n--------\n${[].concat(lines).join("\n")}`);
const LIFE = "+50 to maximum Life", COLD = "+20% to Cold Resistance", FIRE = "+21% to Fire Resistance", MANA = "+40 to maximum Mana", DEX = "+12 to Dexterity", INT = "+13 to Intelligence";

test("разные вещи с одним именем и основой не сливаются, а перекованная остаётся одной записью", () => {
  const first = remember([], ring("Doom Loop", [LIFE, COLD, FIRE]));
  assert.equal(remember(first, ring("Doom Loop", [LIFE, COLD, FIRE], 71)).length, 2, "другой уровень предмета");
  assert.equal(remember(first, ring("Doom Loop", [MANA, DEX, INT])).length, 2, "ни одного общего свойства");
  assert.equal(remember(first, ring("Doom Loop", [LIFE, COLD, MANA])).length, 1, "сменили одно свойство");
  assert.equal(remember(first, ring("Doom Loop", ["+61 to maximum Life", "+28% to Cold Resistance", FIRE])).length, 1, "сменили только числа");
});

test("отметка переходит к перекованной вещи, а проданная, увиденная снова, опять без отметки", () => {
  let seen = remember([], ring("Doom Loop", [LIFE, COLD, FIRE]));
  seen = stock.put(seen, [seen[0].id], "stash");
  assert.equal(remember(seen, ring("Doom Loop", [LIFE, COLD, MANA]))[0].have, "stash");
  seen = stock.put(seen, [seen[0].id], "sold");
  assert.equal(remember(seen, ring("Doom Loop", [LIFE, COLD, FIRE]))[0].have, undefined);
});

test("предел истории не трогает отмеченное и надетое, сначала уходит проданное", () => {
  const list = Array.from({ length: 6 }, (_, i) => ({ id: i, item: {} }));
  list[0].have = "later"; list[3].have = "sold";
  assert.deepEqual(stock.trim(list, (s) => s.id === 1, 4).map((s) => s.id), [0, 1, 4, 5]);
  const mine = list.map((s) => ({ ...s, have: "yes" }));
  assert.equal(stock.trim(mine, undefined, 4).length, 6);
});

test("отметка «надето» чужую не затирает и при отмене снимает только свою", () => {
  const seen = [{ id: 1 }, { id: 2, have: "stash", haveAt: 5 }], worn = stock.put(seen, [1, 2], "yes", "wear", 9);
  assert.deepEqual(worn, [{ id: 1, have: "yes", haveAt: 9, haveBy: "wear" }, { id: 2, have: "stash", haveAt: 5 }]);
  assert.deepEqual(stock.release(stock.release(worn, 1), 2), seen);
});

test("старая история читается как есть, неизвестная отметка отбрасывается", () => {
  const item = ring("Doom Loop", [LIFE]), [a, b] = clean([{ id: 1, time: 1, item }, { id: 2, time: 1, item, have: "нечто" }]);
  assert.equal(a.have, undefined);
  assert.equal("have" in b, false);
});

test("проданная вещь не участвует в советах и не затмевает остальные", () => {
  const good = ring("Good Loop", ["+90 to maximum Life", "+40% to Cold Resistance", "+40% to Fire Resistance"]), weak = ring("Weak Loop", ["+60 to maximum Life", "+30% to Cold Resistance"]);
  const seen = remember(remember([], good), weak), text = (list) => rank(list, DEFAULT_PROFILE, []).find((r) => r.name === "Weak Loop").advice.why;
  assert.match(text(seen), /среди просмотренных есть лучше: Good Loop/);
  assert.match(text(stock.put(seen, [seen[0].id], "yes")), /^есть лучше: Good Loop|, но есть лучше: Good Loop/);
  const without = stock.put(seen, [seen[0].id], "sold");
  assert.equal(rank(without, DEFAULT_PROFILE, []).length, 1);
  assert.doesNotMatch(text(without), /Good Loop/);
});

// TC-12 из базы знаний: поодиночке обе вещи делают хуже, вместе лучше. Отбор кандидатов не должен их терять.
test("слабые поодиночке вещи доходят до подбора комплекта", () => {
  const was = { fire: 60, cold: 40, lightning: 70 }, one = (id, slot, place, life) => ({ id, name: String(id), slot, sure: { level: "high" }, compare: { place, name: "старое", exact: { damage: 0, hit: 0, life, broken: [], was, now: was } } });
  assert.deepEqual(candidates([one(1, "amulet", "Amulet", -1), one(2, "ring", "Ring 1", -8)]).list.map((x) => x.id).sort(), [1, 2]);
});
