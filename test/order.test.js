"use strict";
const test = require("node:test"), assert = require("node:assert");
const { arrange, unaided, shortOf } = require("../src/order");

// Персонаж понарошку: ловкость и сила от вещей, лук уже надет и требует своё.
const NAMES = { str: "силы", dex: "ловкости" };
function dress(units, { str = 100, dex = 100, worn = {}, most } = {}) {
  let asked = 0;
  const raw = (us) => ({ us, str: us.reduce((n, u) => n + (u.str || 0), str), dex: us.reduce((n, u) => n + (u.dex || 0), dex) });
  const compare = (a) => ({ now: a, broken: Object.keys(NAMES).flatMap((k) => { const need = Math.max(0, worn.gone?.(a.us) ? 0 : worn[k] || 0, ...a.us.flatMap((u) => (u.asks || []).filter((x) => x.key === k).map((x) => x.need))); return need > a[k] ? [`${need - a[k]} ${NAMES[k]}`] : []; }) });
  const g = arrange(units, { count: function* (sets) { return yield sets; }, asks: (u) => u.asks, gain: (a) => a.us.at(-1).gain || 0, compare, base: raw([]) });
  let s = g.next();
  while (!s.done) { asked += s.value.length; s = g.next(s.value.map(raw)); }
  return { path: s.value.path.map((p) => p.u.id), off: s.value.path.map((p) => p.off), stuck: s.value.stuck.map((x) => [x.u.id, ...x.lack]), asked };
}
const bow = { id: "лук", gain: 30, asks: [{ key: "dex", need: 130, own: 0 }] };

test("порядок: кольцо с ловкостью раньше лука, хотя лук полезнее", () => {
  const r = dress([bow, { id: "кольцо", gain: 2, dex: 30 }]);
  assert.deepEqual(r.path, ["кольцо", "лук"]);
  assert.deepEqual(r.stuck, []);
});
test("порядок: вещь не помогает надеть саму себя", () => {
  const own = { id: "лук", gain: 30, dex: 20, asks: [{ key: "dex", need: 110, own: 20 }] };
  assert.deepEqual(dress([own]).stuck, [["лук", "10 ловкости"]]);
  assert.deepEqual(unaided(own.asks, { now: { dex: 120 }, broken: [] }).broken, ["10 ловкости"]);
  assert.deepEqual(shortOf(own.asks, { now: { dex: 130 }, broken: [] }), []);
});
test("порядок: вещь, которая отнимает характеристики, идёт после", () => {
  const r = dress([{ id: "амулет", gain: 50, dex: -20 }, { ...bow, asks: [{ key: "dex", need: 100, own: 0 }] }, { id: "кольцо", gain: 1, dex: 20 }]);
  assert.equal(r.stuck.length, 0);
  assert.equal(r.path.length, 3);
});
test("порядок: старый лук на время может перестать действовать, в конце нет", () => {
  // Ловкости старому луку хватает впритык, пояс её отнимает, новый лук требует силу, которую даёт пояс.
  const r = dress([{ id: "новый лук", gain: 20, asks: [{ key: "str", need: 120, own: 0 }] }, { id: "пояс", gain: 1, dex: -20, str: 20 }], { worn: { dex: 100, gone: (us) => us.some((u) => u.id === "новый лук") } });
  assert.deepEqual(r.path, ["пояс", "новый лук"]);
  assert.deepEqual(r.off, [["20 ловкости"], []]);
});
test("порядок: замкнутый круг называем, а не советуем, и не зависаем", () => {
  const r = dress([{ id: "А", str: 30, asks: [{ key: "dex", need: 120, own: 0 }] }, { id: "Б", dex: 30, asks: [{ key: "str", need: 120, own: 0 }] }, { id: "В", gain: 1 }]);
  assert.deepEqual(r.path, ["В"]);
  assert.deepEqual(r.stuck, [["А", "20 ловкости"], ["Б", "20 силы"]]);
  const many = Array.from({ length: 11 }, (_, i) => ({ id: i })).concat({ id: "нет", asks: [{ key: "dex", need: 500, own: 0 }] });
  const big = dress(many);
  assert.equal(big.path.length, 11); assert.ok(big.asked < 400, String(big.asked));
});
test("из двух нехваток одной характеристики верна большая", () => {
  const asks = [{ key: "dex", need: 163, own: 15 }];
  assert.deepEqual(unaided(asks, { now: { dex: 128 }, broken: ["35 ловкости", "5 духа"] }).broken, ["50 ловкости", "5 духа"]);
  assert.deepEqual(unaided(asks, { now: { dex: 148 }, broken: ["35 ловкости"] }).broken, ["35 ловкости"]);
});
