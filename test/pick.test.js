"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { pickBest, hiddenLosses } = require("../src/pick");

// Оценка как в rank: «Надень» получает только лучшая из переданных, остальные «Норм». Спорные остаются спорными.
const judge = (list) => {
  const top = list.filter((s) => s.g >= 15).sort((a, b) => b.g - a.g)[0];
  return list.map((s) => ({ id: s.id, name: `N${s.id}`, slot: "ring", compare: { place: "Ring 2", exact: { damage: s.g, life: 0 } }, advice: s === top ? { label: "Надень", go: true } : { label: s.g >= 15 ? "Норм" : s.g > 0 ? "Спорная замена" : "Хуже надетой", go: false } }));
};
const good = (id, g, cost) => ({ s: { id, g }, cost });
const pick = (list, limit = null) => pickBest(list, { limit, judge });

test("дорогая вещь не отнимает победу у той, что по карману", () => {
  const r = pick([good(1, 25, 100), good(2, 16, 33), good(3, 11, 7)], 50);
  assert.deepEqual([r.best.id, r.sure, r.dear, r.beyond], [2, true, 1, null]);
  assert.equal(pick([good(1, 25, 100), good(2, 16, 33)]).best.id, 1);
});
test("лучше надетой только дорогие: так и говорим, а не «ни одна не лучше»", () => {
  const r = pick([good(1, 25, 100), good(2, -3, 5)], 50);
  assert.equal(r.best, null); assert.equal(r.beyond.id, 1);
  assert.equal(pick([good(2, -3, 5), good(3, -5, 90)], 50).beyond, null);
});
test("цена неизвестна, а предел есть: не предлагаем, без предела можно", () => {
  const list = [good(1, 25, null), good(2, 11, 3)];
  const r = pick(list, 5);
  assert.deepEqual([r.best.id, r.sure, r.unpriced], [2, false, 1]);
  assert.equal(pick(list).best.id, 1); assert.equal(pick([]), null);
});
test("потери, которых нет в числах: похищение маны названо, здоровье и урон нет", () => {
  const LEECH = "Leeches #% of Physical Damage as Mana", old = { mods: [{ ref: LEECH, value: 5.72, values: [5.72], text: "x" }, { ref: "# to maximum Life", value: 40, values: [40], text: "y" }, { ref: "Adds # to # Fire damage to Attacks", value: 5, values: [3, 7], text: "z" }] };
  const lost = hiddenLosses(old, { mods: [] });
  assert.equal(lost.length, 1); assert.match(lost[0], /5[.,]72%.*ман/i);
  assert.deepEqual(hiddenLosses(old, { mods: [{ ref: LEECH, value: 6 }] }), []);
  assert.match(hiddenLosses(old, { mods: [{ ref: LEECH, value: 2 }] })[0], /на новой 2/);
});
test("удобная, но бесполезная в числах вещь не повод платить", () => {
  const easy = (list) => list.map((s) => ({ id: s.id, name: "N", slot: "boots", compare: { place: "Boots", exact: { damage: s.g, life: 0 } }, advice: { label: "Надень с оговоркой", go: true } }));
  assert.equal(pickBest([good(1, -0.4, 200)], { judge: easy }).best, null);
  assert.equal(pickBest([good(1, 1.4, 200)], { judge: easy }).best.id, 1);
});
test("новый набор: побеждает сумма целей, а не прибавка к нынешним вещам", () => {
  const { pickBest } = require("../src/pick"), e = (life) => ({ exact: { damage: 0, life }, place: "Ring 1" });
  const rows = [{ id: 1, advice: { go: true }, compare: e(30) }, { id: 2, advice: { go: false, label: "Не нужна" }, compare: e(-2) }, { id: 3, advice: {}, compare: e(1), need: "не хватает ловкости" }];
  const score = { 1: 5, 2: 20, 3: 90 }, goods = rows.map((r) => ({ s: { id: r.id }, cost: 1 }));
  const r = pickBest(goods, { judge: (s) => rows.filter((x) => s.some((y) => y.id === x.id)), forSet: (x) => score[x.id] });
  assert.equal(r.best.id, 2); assert.equal(r.sure, true);
  assert.equal(pickBest(goods, { judge: () => rows, forSet: () => -1 }).best, null);
});
