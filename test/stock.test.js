"use strict";
// Что у игрока есть на самом деле: отметки, предел истории и разные вещи с одним именем.
const test = require("node:test");
const assert = require("node:assert/strict");
const { remember, clean, rank, twins, merge } = require("../src/seen");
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
  assert.equal(remember(first, ring("Doom Loop", [LIFE, COLD, FIRE, MANA])).length, 1, "добавили свойство");
  assert.equal(remember(first, ring("Doom Loop", [LIFE, FIRE])).length, 1, "убрали свойство");
  assert.equal(remember(first, ring("Doom Loop", [LIFE, COLD, "+30% to Fire Resistance"])).length, 1, "сменили одно число");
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

test("OVR-004: у похожих вещей разные числа: это две вещи, а не одна", () => {
  const seen = remember([], ring("Doom Loop", [LIFE, COLD, FIRE])), other = ring("Doom Loop", ["+61 to maximum Life", "+28% to Cold Resistance", "+30% to Fire Resistance"]);
  const own = stock.put(seen, [seen[0].id], "stash"), both = remember(own, other);
  assert.deepEqual(both.map((s) => s.have), ["stash", undefined]);
  // Снова посмотрел на первую: вторая на месте, номер и отметка первой тоже.
  const again = remember(both, ring("Doom Loop", [LIFE, COLD, FIRE]));
  assert.deepEqual(again.map((s) => [s.id, s.have]), [[both[1].id, undefined], [both[0].id, "stash"]]);
});
test("числа сменились у всех свойств сразу: храним обе записи, а игрок может сказать, что это одна вещь", () => {
  const own = stock.put(remember([], ring("Doom Loop", [LIFE, COLD, FIRE])), [], ""), first = stock.put(own, [own[0].id], "stash", "", 5);
  const both = remember(first, ring("Doom Loop", ["+61 to maximum Life", "+28% to Cold Resistance", "+30% to Fire Resistance"])), [a, b] = both;
  assert.deepEqual(twins(both), { [b.id]: a.id });
  const one = merge(both, b.id, a.id);
  assert.deepEqual(one.map((s) => [s.id, s.have, s.haveAt]), [[b.id, "stash", 5]]);
  assert.equal(merge(stock.put(both, [b.id], "yes"), b.id, a.id)[0].have, "yes", "своя отметка новой записи важнее");
  assert.deepEqual(twins(remember(first, ring("Gale Loop", [LIFE, COLD, FIRE]))), {});
});
test("край разброса отличает вещи, а руна нет", () => {
  const adds = (n) => `Adds ${n} Fire damage to Attacks`;
  const two = remember(remember([], ring("Doom Loop", [adds("3 to 10"), "+50 to maximum Life"])), ring("Doom Loop", [adds("4 to 9"), "+55 to maximum Life"]));
  assert.equal(two.length, 2);
  // Магическая и уникальная вещь с новой руной это та же вещь, отметка не теряется.
  const magic = (rune) => parseItem(`Item Class: Body Armours\nRarity: Magic\nHealthy Gladiator Armour\n--------\nArmour: 300\n--------\nSockets: S S\n--------\nItem Level: 70\n--------\n${rune ? "+14% to Cold Resistance (rune)\n--------\n" : ""}+50 to maximum Life`);
  const seen = remember([], magic(false)), own = stock.put(seen, [seen[0].id], "yes"), after = remember(own, magic(true));
  assert.deepEqual(after.map((s) => [s.id, s.have]), [[own[0].id, "yes"]]);
});
test("страница с сайта не вытесняет просмотренное в игре: у торговли свой предел", () => {
  const list = [{ id: 1 }, { id: 2 }, { id: 3, have: "shop" }, { id: 4, have: "shop" }, { id: 5, have: "shop" }];
  assert.deepEqual(stock.trim(list, undefined, 2, 2).map((s) => s.id), [1, 2, 4, 5]);
  assert.deepEqual(stock.trim([...list, { id: 6 }], undefined, 2, 3).map((s) => s.id), [2, 3, 4, 5, 6]);
});
test("вещи торговцев не вытесняют находки, цена хранится, купленная становится находкой", () => {
  const { remember } = require("../src/seen");
  const thing = (name, n) => ({ slot: "ring", name, base: "Кольцо", rarity: "rare", props: { ilvl: 70 }, requires: {}, unknown: [], sockets: 0, v: 3, mods: [{ ref: "# to maximum Life", value: n, text: `+${n}` }, { ref: "# to maximum Mana", value: n + 1, text: `+${n + 1}` }] });
  const ask = { amount: 5, currency: "chaos", firm: false };
  let list = Array.from({ length: stock.LIMIT }, (_, i) => i).reduce((l, i) => remember(l, thing(`Находка ${i}`, 10 + i), 1000 + i), []);
  const first = list[0].id;
  for (let i = 0; i < stock.STALLS + 30; i++) list = remember(list, thing(`Чужое ${i}`, 500 + i), 5000 + i, undefined, "", ask);
  assert.equal(list.filter((s) => !s.have).length, stock.LIMIT); assert.ok(list.some((s) => s.id === first));
  const goods = list.filter((s) => s.stall);
  assert.equal(goods.length, stock.STALLS); assert.deepEqual([goods.at(-1).have, goods.at(-1).ask.amount, goods.at(-1).ask.at], ["shop", 5, 5000 + stock.STALLS + 29]);
  // Купил: в сумке цены уже нет.
  const bought = remember(list, thing(`Чужое ${stock.STALLS}`, 500 + stock.STALLS), 9000).at(-1);
  assert.deepEqual([bought.have, bought.stall, bought.ask, bought.found], [undefined, undefined, undefined, true]);
  // Свою находку выставил на прилавок: она остаётся находкой, но цена видна.
  const mine = remember(list, thing("Находка 3", 13), 9001, undefined, "", ask).at(-1);
  assert.deepEqual([mine.have, mine.stall, mine.ask.amount], [undefined, undefined, 5]);
  // Отметку игрока цена не трогает, вещь из набора чужие не вытесняют.
  const own = remember(stock.put(list, [first], "stash"), thing("Находка 0", 10), 9002, undefined, "", ask).at(-1);
  assert.equal(own.have, "stash");
  const kept = goods[0].id;
  for (let i = 0; i < 100; i++) list = remember(list, thing(`Ещё ${i}`, 900 + i), 9100 + i, (s) => s.id === kept, "", ask);
  assert.ok(list.some((s) => s.id === kept));
  assert.equal(stock.where(list.at(-1)), "у торговца за 5 сфер хаоса");
});
