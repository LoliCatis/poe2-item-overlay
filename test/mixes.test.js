"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const mixes = require("../src/mixes"), aims = require("../src/aims");

const base = (custom, more = {}) => ({ aim: "custom", custom: aims.cleanCustom(custom), kept: {}, ...more });
test("прежняя своя цель становится первым набором, советы остаются прежними", () => {
  const was = base({ damage: 2, life: 1, hits: 1 }), p = mixes.apply(was, {});
  assert.equal(p.mixes.length, 1); assert.equal(p.mixId, "m1");
  const a = aims.of(was).w, b = aims.of(p).w;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) assert.ok(Math.abs((a[k] || 0) - (b[k] || 0)) < 0.06, `${k}: ${a[k]} и ${b[k]}`);
  const again = mixes.apply({ ...p }, JSON.parse(JSON.stringify(p)));
  assert.deepEqual([again.mixes, again.custom], [p.mixes, p.custom], "повторная загрузка ничего не меняет");
});
test("своя цель отложенного билда не теряется", () => {
  const p = mixes.apply(base({ damage: 2, life: 1 }, { kept: { farmer: base({ boss: 3, life: 1 }), b1: { ...base({ life: 3 }), aim: "even" } } }), {});
  assert.equal(p.mixes.length, 2); assert.equal(p.kept.farmer.mixId, "m2"); assert.equal(p.kept.b1.mixId, undefined);
});
test("наборы: добавить копию, назвать, подвинуть ползунок, удалить", () => {
  let p = mixes.apply(base({ damage: 2, life: 1 }), {});
  const did = (op) => { const next = mixes.change(p, op); if (next) p = mixes.apply({ ...p, ...next }, { ...p, ...next }); return next; };
  did({ add: true }); assert.equal(p.mixId, "m2"); assert.deepEqual(p.mixes[1].w, p.mixes[0].w);
  did({ name: "  Боссы  " }); did({ w: { boss: 250, run: 40.4, чужое: 5 } });
  assert.deepEqual([p.mixes[1].name, p.mixes[1].w.boss, p.mixes[1].w.run, "чужое" in p.mixes[1].w], ["Боссы", 100, 40, false]);
  assert.equal(p.mixes[0].w.run, 0, "соседний набор не тронут"); assert.ok(aims.of(p).w.run > 0);
  did({ id: "m2", remove: true }); assert.equal(p.mixId, "m1");
  assert.equal(did({ id: "m1", remove: true }), null, "последний не удаляем");
  while (p.mixes.length < mixes.LIMIT) did({ add: true });
  assert.equal(did({ add: true }), null);
  assert.equal(mixes.change(p, { id: "m99" }), null);
});
test("мусор в файле и цель без урона и защиты", () => {
  const p = mixes.apply(base({}), { mixes: [null, { id: "x" }, { id: "m3", name: 5, w: "нет" }, { id: "m3", w: {} }], mixId: "m77" });
  assert.deepEqual(p.mixes.map((m) => [m.id, m.name]), [["m3", "Моя цель"]]); assert.equal(p.mixId, "m3");
  assert.ok(mixes.empty(p.mixes[0].w)); assert.ok(aims.of(p).w.damage > 0, "считать всё равно можно");
});
