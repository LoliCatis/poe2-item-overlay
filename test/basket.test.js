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
// Движок понарошку: пары вещей дают не сумму, а своё число, как настоящие сопротивления у предела.
const FINE = { fire: 75, cold: 75, lightning: 75, chaos: 30, spirit: 100 };
const play = (opts, of) => { const g = measure(opts, (r) => ({ damage: 0, life: 0, was: FINE, now: FINE, broken: [], ...r })); let step = g.next(), asked = []; while (!step.done) { asked.push(...step.value.list); step = g.next(step.value.list.map((s) => of(s.items))); } return { ...step.value, asked }; };
const { rate, shortlist } = require("../src/basket");
test("движок выбирает набор, где закрыты сопротивления, остальной новый набор остаётся на месте", () => {
  const goods = [{ id: 1, place: "Belt", cost: 9, value: 30 }, { id: 2, place: "Belt", cost: 8, value: 25 }];
  const r = play({ list: baskets(goods, 50), goods, budget: 50, base: { Belt: 5, Helmet: 7 } }, (items) => (items.some((i) => i.id === 1) ? { life: 20, now: { ...FINE, cold: 20 } } : items.some((i) => i.id === 2) ? { life: 15 } : {}));
  assert.deepEqual([r.best.items[0].id, r.best.lacks, r.best.cost], [2, [], 8]);
  assert.deepEqual(r.asked[1].items, [{ place: "Helmet", id: 7 }, { place: "Belt", id: 1 }]);
});
test("если ни одна покупка не лучше нынешнего, так и говорим, с причиной", () => {
  const goods = [{ id: 1, place: "Belt", cost: 9, value: 30 }], run = (e) => play({ list: baskets(goods, 50), goods, budget: 50 }, (items) => (items.length ? e : {}));
  assert.deepEqual(run({ life: 1 }).why, { id: 1, text: "пользы почти нет" });
  assert.equal(run({ damage: 60, life: -27 }).why.text, "живучесть упадёт на 27%");
  assert.equal(run({ life: 5, now: { ...FINE, fire: 1 } }).why.text, "огонь упадёт до 1%");
  assert.equal(run({ life: 48 }).best.items[0].id, 1);
});
test("выбор движка не хуже полного перебора, и вещь с малой суммой очков тоже доходит до примерки", () => {
  let off = 0;
  for (let n = 0; n < 60; n++) {
    const goods = Array.from({ length: 42 }, (_, id) => ({ id, place: `p${id % 3}`, cost: Math.round(rnd() * 100), value: rnd() * 5 - 2 })), power = goods.map(() => [rnd() * 50 - 20, rnd() * 50 - 20, rnd() * 60 - 20]), budget = [20, 60, 200][n % 3];
    const of = (items) => { const sum = (k) => items.reduce((t, i) => t + power[i.id][k], 0), over = sum(2); return { damage: sum(0), life: sum(1), now: { ...FINE, fire: Math.min(75, 40 + over) }, was: { ...FINE, fire: 40 } }; };
    const full = (items) => rate({ broken: [], ...of(items) }, 10);
    let top = full([]);
    const go = (p, items, left) => { if (p === 3) { top = Math.max(top, full(items)); return; } go(p + 1, items, left); for (const x of goods) if (x.place === `p${p}` && x.cost <= left) go(p + 1, [...items, x], left - x.cost); };
    go(0, [], budget);
    const near = shortlist(goods.map((x) => ({ ...x, e: { broken: [], ...of([x]) } }))), r = play({ list: baskets(near, budget), goods: near, budget }, of), got = r.none ? full([]) : r.best.score;
    assert.ok(r.none || r.best.cost <= budget);
    if (top - got > (r.none ? 3 : 1)) off++;
  }
  assert.ok(off <= 2, `хуже перебора в ${off} из 60`);
});
test("мана: запрет тот же, что на карточке, а нынешняя нехватка его не включает", () => {
  const goods = [{ id: 1, place: "Belt", cost: 9, value: 30 }], run = (had, left) => play({ list: baskets(goods, 50), goods, budget: 50 }, (items) => ({ was: { ...FINE, mana: { seconds: had } }, now: { ...FINE, mana: { seconds: items.length ? left : had } }, ...(items.length ? { damage: 48 } : {}) }));
  assert.equal(run(60, 20).why.text, "мана кончится за 20 с стрельбы");
  assert.equal(run(null, 29).why.text, "мана кончится за 29 с стрельбы");
  for (const [had, left] of [[20, 20], [20, 15], [60, 40]]) assert.equal(run(had, left).best.items[0].id, 1, `${had} → ${left}`);
});
test("покупку, которую не надеть, не берём, а нехватку прежних вещей набора на неё не сваливаем", () => {
  const goods = [{ id: 1, place: "Belt", cost: 9, value: 30 }], now = { ...FINE, str: 50, dex: 50 }, want = (id, key) => (x) => (x === id ? [{ key, need: 70, own: 0 }] : []);
  const run = (asks, e) => play({ list: baskets(goods, 50), goods, budget: 50, base: { Helmet: 7 }, asks }, (items) => ({ now, ...(items.some((i) => i.id === 1) ? e : {}) }));
  assert.equal(run(want(1, "str"), { life: 15 }).why.text, "не хватит 20 силы");
  assert.equal(run(want(7, "dex"), { life: 1 }).why.text, "пользы почти нет");
  assert.equal(run(want(7, "dex"), { life: 15 }).best.items[0].id, 1);
});
test("прожорливый лук доходит до набора вместе с колчаном, который бережёт ману", () => {
  const dry = { ...FINE, mana: { net: -60, seconds: 10 } }, calm = { ...FINE, mana: { net: -12, seconds: 60 } }, was = { ...FINE, mana: { net: -12, seconds: 60 } };
  const bow = { id: 1, place: "Weapon 1", cost: 5, value: 40, e: { damage: 40, life: 0, broken: [], was, now: dry } }, mild = { id: 3, place: "Belt", cost: 5, value: 5, e: { damage: 0, life: 5, broken: [], was, now: calm } };
  const quiver = { id: 2, place: "Weapon 2", cost: 5, value: 1, e: { damage: 1, life: 0, broken: [], was, now: { ...FINE, mana: null } } }, goods = [bow, mild, quiver];
  assert.ok(shortlist(goods).includes(quiver));
  const r = play({ list: baskets(goods, 50), goods, budget: Infinity }, (items) => { const on = (id) => items.some((i) => i.id === id); return { was, damage: on(1) ? 40 : on(2) ? 1 : 0, life: on(3) ? 5 : 0, now: on(1) ? (on(2) ? calm : dry) : calm }; });
  assert.deepEqual(r.best.items.map((x) => x.id).sort(), [1, 2, 3]);
});
