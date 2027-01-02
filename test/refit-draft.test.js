"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { fullGoals } = require("../src/trade"), { parseItem } = require("../src/item"), { GUIDES } = require("../src/build");
const gloves = (name, n) => parseItem(`Класс предмета: Перчатки\nРедкость: Редкий\n${name}\nИскусные наручи\n--------\nУклонение: 100\n--------\nУровень предмета: 54\n--------\n+${n}% к сопротивлению огню\n`);
test("вещь нового набора заменяет надетую в целях поиска", () => {
  const worn = [{ ...gloves("Старые", 30), place: "Gloves", markedAt: 5 }], now = { fire: 70, cold: 75, lightning: 75, chaos: 30 }, set = GUIDES.farmer.set;
  assert.equal(fullGoals(set, worn, now).need.fire, 5);
  const got = [{ ...gloves("Новые", 10), place: "Gloves" }], g = fullGoals(set, worn, now, { got });
  assert.equal(g.need.fire, 25);
  assert.equal(g.left, 0);
  // Ловкость для нового лука ищем на остальных вещах, а требования снятого уже не важны.
  const bow = (n) => ({ slot: "bow", place: "Weapon 1", mods: [], requires: { dex: n } }), me = { ...now, str: 101, dex: 141, int: 58 };
  assert.equal(fullGoals(set, [bow(200)], me, { got: [bow(163)] }).attrs.dex, 22);
  assert.equal(fullGoals(set, worn, now, { got: [{ ...gloves("Новые", 40), place: "Gloves" }] }).need.fire, 0);
});
