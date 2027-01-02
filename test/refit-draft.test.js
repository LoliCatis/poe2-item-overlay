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
  assert.equal(fullGoals(set, worn, now, { got: [{ ...gloves("Новые", 40), place: "Gloves" }] }).need.fire, 0);
});
