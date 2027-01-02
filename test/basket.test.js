"use strict";
const { test } = require("node:test"), assert = require("node:assert/strict");
const { baskets, measure } = require("../src/basket");
let seed = 7; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
function brute(goods, budget) {
  const places = [...new Set(goods.map((x) => x.place))];
  const go = (n, left, used) => { if (n === places.length) return 0; let best = go(n + 1, left, used); for (const x of goods) if (x.place === places[n] && x.cost <= left && !used.includes(x.id) && x.value >= 1) best = Math.max(best, x.value + go(n + 1, left - x.cost, [...used, x.id])); return best; };
  return go(0, budget, []);
}
test("набор на общий бюджет совпадает с полным перебором", () => {
  for (let n = 0; n < 40; n++) {
    const goods = Array.from({ length: 24 }, (_, id) => ({ id, place: `p${id % 4}`, cost: Math.round(rnd() * 100), value: Math.round(rnd() * 40) })), [best] = baskets(goods, 120);
    assert.equal(best.value, brute(goods, 120)); assert.ok(best.cost <= 120);
  }
});
test("одно кольцо на две руки не надеваем, невыгодное и дорогое не берём", () => {
  const ring = [{ id: 1, place: "Ring 1", cost: 5, value: 9 }, { id: 1, place: "Ring 2", cost: 5, value: 9 }];
  assert.deepEqual(baskets(ring, 50).map((s) => s.items.length), [1, 1]);
  assert.deepEqual(baskets([{ id: 1, place: "Belt", cost: 60, value: 9 }, { id: 2, place: "Boots", cost: 1, value: 0.5 }], 50), []);
});
test("движок выбирает набор, где закрыты сопротивления, хотя сумма у него меньше", () => {
  const list = [{ items: [{ id: 1, place: "Belt" }], cost: 9, value: 30 }, { items: [{ id: 2, place: "Belt" }], cost: 8, value: 25 }], full = { fire: 75, cold: 75, lightning: 75, chaos: 30, spirit: 100 };
  const now = { 1: { ...full, cold: 20 }, 2: full }, g = measure({ list, base: { Belt: 5, Helmet: 7 } }, (r) => ({ damage: 0, life: 10, was: full, now: now[r.id], broken: [] }));
  const ask = g.next().value.list;
  assert.deepEqual(ask[1].items, [{ place: "Helmet", id: 7 }, { place: "Belt", id: 1 }], "место занято новой вещью, остальной набор на месте");
  const { best } = g.next([{ id: 0 }, { id: 1 }, { id: 2 }]).value;
  assert.deepEqual([best.items[0].id, best.lacks], [2, []]);
});
