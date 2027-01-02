"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const o = require("../src/outfit");
const it = (id, slot, level = 1, have) => ({ id, have, item: { slot, requires: { level } } });
const seen = [it(1, "ring"), it(2, "ring"), it(3, "ring"), it(4, "helmet", 72), it(5, "helmet", 60, "sold"), it(6, "jewel")];
const at = (fire, chaos = 30) => ({ fire, cold: 75, lightning: 75, chaos }), e = (from, to, more = {}) => ({ damage: 0, life: 0, hit: 0, broken: [], was: at(from), now: at(to), later: { damage: 0, life: 0, was: at(from - 10), now: at(to - 10) }, ...more });
test("набор собирается по местам, уровень вещи не мешает", () => {
  let d = o.add({}, seen[3]);
  assert.deepEqual(d, { Helmet: 4 });
  for (const i of [0, 1, 2]) d = o.add(d, seen[i]);
  assert.deepEqual(d, { Helmet: 4, "Ring 2": 2, "Ring 1": 3 });
  assert.equal(o.add(d, seen[5]), d);
  assert.deepEqual(o.put(d, "Helmet", null), { "Ring 2": 2, "Ring 1": 3 });
  assert.deepEqual(o.put(d, "Ring 1", 2), { Helmet: 4, "Ring 1": 2 });
  assert.equal(o.level([seen[0].item, seen[3].item]), 72);
});
test("проданное, чужое место и мусор в набор не попадают", () => {
  assert.deepEqual(o.clean({ Helmet: 5, "Ring 1": 1, "Ring 2": 1, Gloves: 2, Belt: "x" }, seen), { "Ring 1": 1 });
  assert.deepEqual(o.clean(null, seen), {});
});
test("кольцо примеряем на свободное место, а если заняты оба, на каждое", () => {
  assert.deepEqual(o.tryOn({ "Ring 1": 1 }, seen[1].item), ["Ring 2"]);
  assert.equal(o.tryOn({ "Ring 1": 1, "Ring 2": 2 }, seen[2].item).length, 2);
});
test("чего не хватает, считаем после кампании", () => {
  assert.deepEqual(o.lacks(e(60, 75)).map((x) => [x.key, x.have, x.need]), [["fire", 65, 75]]);
  assert.deepEqual(o.lacks(e(60, 85, { broken: ["5 силы"] })).map((x) => x.name), ["5 силы"]);
  const e2 = e(85, 85); Object.assign(e2.was, { spirit: 133, mana: { seconds: 46 } }); Object.assign(e2.now, { spirit: 100, mana: { seconds: 9 } });
  assert.deepEqual(o.lacks(e2).map((x) => x.key), ["spirit", "mana"]);
});
test("закрытая дыра в сопротивлениях решает, нехватка характеристик запрещает", () => {
  const p = { focus: "even", min: 3 }, say = (x) => o.verdict([{ place: "Helmet", e: x }], p);
  assert.equal(say(e(50, 75)).yes, true);
  assert.match(say(e(50, 75)).why, /закроет ещё 25%/);
  assert.equal(say(e(75, 50)).yes, false);
  assert.equal(say(e(50, 75, { broken: ["5 силы"] })).yes, false);
  assert.equal(say(e(75, 75)).yes, false);
  assert.equal(o.verdict([], p), null);
});
test("движок считает набор целиком и вещь в нём", () => {
  const q = o.measure({ set: { Helmet: 4, Belt: 7 }, extra: -1, places: ["Belt"] }, (a, b) => ({ n: `${a.n}-${b.n}`, broken: [] })), ask = q.next().value.list;
  assert.deepEqual(ask.map((x) => x.items), [[], [{ place: "Helmet", id: 4 }, { place: "Belt", id: 7 }], [{ place: "Helmet", id: 4 }, { place: "Belt", id: -1 }]]);
  assert.deepEqual(q.next([{ n: 0 }, { n: 1 }, { n: 2 }]).value, { sum: { n: "1-0", broken: [] }, picks: [{ place: "Belt", e: { n: "2-1", broken: [] }, whole: { n: "2-0", broken: [] } }] });
});
test("купленное кольцо не занимаем, пока есть старое", () => {
  assert.deepEqual(o.add({}, seen[0], ["Ring 1"]), { "Ring 2": 1 });
  assert.deepEqual(o.add({}, seen[0], ["Ring 2"]), { "Ring 1": 1 });
  assert.deepEqual(o.add({ "Ring 2": 1 }, seen[1], ["Ring 1"]), { "Ring 2": 2 });
  assert.deepEqual(o.add({}, seen[0], ["Ring 1", "Ring 2"]), { "Ring 1": 1 });
  assert.deepEqual(o.tryOn({}, seen[0].item, ["Ring 1"]), ["Ring 2"]);
});
test("дыра, ставшая глубже, закрывает «бери» и в наборе", () => {
  const full = (x) => ({ ...x, full: { fire: x.fire, cold: x.cold, lightning: x.lightning } }), was = full({ fire: 60, cold: 75, lightning: 75, chaos: 30 }), now = full({ fire: 79, cold: 75, lightning: 48, chaos: 30 });
  const v = o.verdict([{ place: "Gloves", e: { damage: 14, life: 0, hit: 14, broken: [], was, now } }], { focus: "even", min: 2 });
  assert.equal(v.yes, false);
  assert.match(v.why, /откроет дыру/);
});
test("новый набор говорит, в каком порядке надевать и чего не хватает", () => {
  const dex = (list) => 100 + list.reduce((n, i) => n + (i.id === 2 ? 30 : 0), 0), asks = (id) => (id === 1 ? [{ key: "dex", need: 130, own: 0 }] : []);
  const run = (set) => { const g = o.measure({ set, asks, order: true }, (a, b) => ({ damage: a.n - b.n, life: 0, now: { dex: a.dex }, was: { dex: b.dex }, broken: [] })); let s = g.next(); while (!s.done) s = g.next(s.value.list.map((x) => ({ n: x.items.reduce((n, i) => n + (i.id === 1 ? 30 : 1), 0), dex: dex(x.items) }))); return s.value; };
  assert.deepEqual(run({ "Weapon 1": 1, "Ring 1": 2 }).order.map((x) => x.place), ["Ring 1", "Weapon 1"]);
  const poor = run({ "Weapon 1": 1, Belt: 3 });
  assert.deepEqual([poor.order.map((x) => x.place), poor.stuck, poor.sum.broken], [["Belt"], [{ place: "Weapon 1", lack: ["30 ловкости"] }], ["30 ловкости"]]);
});
