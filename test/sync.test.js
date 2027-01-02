"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { snapshot, step, diff, compare, cleanRecord, readGame } = require("../src/sync");
const { REWARDS, rewards, resistOf } = require("../src/rewards");

const item = (place, name, value) => ({ place, slot: "ring", name, mods: [{ ref: "# to maximum Life", value }] });
const file = (time, more = {}) => ({ file: "C:/b/Hero.xml", time, level: 66, life: 1500, mana: 700, spirit: 100, str: 100, dex: 100, int: 60, penalty: -50, fire: 79, cold: 27, lightning: 81, chaos: 10, talents: { nodes: [1, 2, 3] }, ...more });
const TOLD = { 49308: 0, 49123: 0 }, talents = (nodes) => ({ tree: "1_0", nodes, picks: {} });
const list = (nodes, told, no) => rewards({ talents: talents(nodes), imported: true, level: 66, now: { fire: 79, cold: 27, lightning: 81 }, drop: 10, told, no }).list;

test("новый импорт: видно, что было и что стало; пересохранение без перемен свежести не добавляет", () => {
  const ring = [item("Ring 1", "Старое", 10)];
  const a = step(undefined, snapshot(file(100), ring));
  assert.equal(diff(a.was, a.now, { penalty: -50, rewards: REWARDS }), null);
  const b = step(a, snapshot(file(200), ring));
  assert.deepEqual([b.now.time, b.now.changed, b.was], [200, 100, null]);
  const c = step(b, snapshot(file(300, { fire: 89, level: 67, talents: { nodes: [1, 2, 4, 49123] } }), [item("Ring 1", "Новое", 20)]));
  const d = diff(c.was, c.now, { penalty: -50, rewards: REWARDS });
  assert.deepEqual([d.from, d.to], [100, 300]);
  assert.deepEqual(d.rows.map((r) => [r.key, r.from, r.to]), [["level", 66, 67], ["fire", 79, 89]]);
  assert.deepEqual([d.rewards, d.talents], [["Ядро пламени"], { added: 1, removed: 1 }]);
  assert.deepEqual(d.items, [{ place: "Ring 1", slot: "ring", from: "Старое", to: "Новое" }]);
  assert.equal(step(c, c.now), c, "тот же файл ничего не пишет");
});
test("смена этапа не выглядит как перемена сопротивлений", () => {
  const a = step(undefined, snapshot(file(100), []));
  const b = step(a, snapshot(file(200, { penalty: -60, fire: 69, cold: 17, lightning: 71 }), []));
  assert.equal(b.was, null);
});
test("сверка с игрой: сходится, предел, неотмеченная и лишняя награда, не тот этап", () => {
  const calc = { fire: 89, cold: 27, lightning: 81, chaos: 10 }, caps = { fire: 75, cold: 27, lightning: 75, chaos: 10 };
  const half = list([], { 49123: 0 });
  const r = compare({ fire: 79, cold: 27, lightning: 91, chaos: 10 }, calc, caps, half, "leveling");
  assert.deepEqual(r.rows.map((x) => x.state), ["off", "ok", "off", "ok"]);
  assert.equal(r.rows[0].drop.id, 49123);
  assert.deepEqual([r.rows[2].add.id, r.rows[2].add.pick], [49308, 0]);
  assert.deepEqual([r.ok, r.full, r.stage], [false, false, false]);
  const top = compare({ fire: 75, cold: 27 }, calc, caps, half, "leveling");
  assert.deepEqual([top.rows.map((x) => x.state), top.ok, top.full], [["capped", "ok"], false, false]);
  assert.ok(top.capped);
  // Расчёт ниже предела, игра показывает предел: награду по такой разнице не угадываем.
  const near = compare({ fire: 75 }, { ...calc, fire: 65 }, { ...caps, fire: 65 }, list([], {}), "leveling");
  assert.deepEqual([near.rows[0].state, near.rows[0].add, near.ok], ["capped", undefined, false]);
  assert.equal(compare({ fire: 89 }, calc, caps, half, "leveling").ok, true);
  assert.ok(compare({ fire: 79, cold: 17, lightning: 71 }, calc, caps, half, "leveling").stage);
});
test("награда: отметка и отказ, в импорте вторая не считается", () => {
  const find = (l, id) => l.find((r) => r.id === id);
  assert.ok(find(list([], {}, [49308]), 49308).denied);
  assert.deepEqual(resistOf(TOLD, talents([])), { lightning: 10, fire: 10 });
  assert.deepEqual(resistOf(TOLD, talents([49308])), { fire: 10 });
  assert.deepEqual(resistOf(TOLD, talents([49308, 49123])), {});
  const both = list([49308, 49123], TOLD, [49308]);
  assert.deepEqual([find(both, 49308).state, find(both, 49308).closed, find(both, 49308).denied], ["import_confirmed", true, false]);
});
test("испорченный sync.json не роняет программу", () => {
  for (const raw of [null, 1, [], { now: 1, was: {}, at: 5, no: "x", check: [] }, { now: { time: 1, changed: 1, nodes: [], worn: [null] } }]) {
    assert.deepEqual(cleanRecord(raw, [49308]), { now: null, was: null, at: {}, no: [], check: null, scan: require("../src/fresh").clean(null) });
  }
  assert.equal(readGame({ fire: "", cold: null }), null);
  assert.deepEqual(readGame({ fire: "89", cold: "abc", chaos: -900 }), { fire: 89, chaos: -200 });
});
