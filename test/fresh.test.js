"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fresh = require("../src/fresh");
const { activeTalents, cleanTalents } = require("../src/talents");

const talents = { tree: "1_0", nodes: [1, 2, 3] }, none = fresh.clean(null), nodes = [{ id: 4, any: true }, { id: 5, any: true }, { id: 6 }];
test("новые таланты становятся отметками, снятые помним отдельно, второй снимок их поправляет", () => {
  const a = fresh.putTree({ added: [4, 6], removed: [3] }, { talents, marks: {}, scan: none, nodes, at: 10 });
  assert.deepEqual(activeTalents(cleanTalents(a.marks), talents), [{ id: 4, pick: 2 }, { id: 6 }]);
  assert.deepEqual(fresh.goneNow(a.scan, talents), [3]); assert.deepEqual(fresh.takenNow(talents, a.marks, a.scan), [1, 2, 4, 6]);
  const b = fresh.putTree({ added: [3], removed: [6] }, { talents, ...a, nodes, at: 20 });
  assert.deepEqual([fresh.goneNow(b.scan, talents), Object.keys(b.marks)], [[], ["4"]]);
});
test("новый импорт с другим деревом или уровнем камня отменяет прочитанное с экрана", () => {
  const a = fresh.putTree({ added: [6], removed: [3] }, { talents, marks: {}, scan: none, nodes, at: 10 }), next = { tree: "1_0", nodes: [1, 2, 3, 6] };
  assert.deepEqual([fresh.goneNow(a.scan, next), activeTalents(a.marks, next)], [[], []]);
  const scan = { ...none, gems: { Barrage: { was: 13, level: 15, at: 1 } } };
  assert.deepEqual(fresh.gemsNow(scan, [{ name: "Barrage", level: 13 }]), { Barrage: 15 }); assert.deepEqual(fresh.gemsNow(scan, [{ name: "Barrage", level: 14 }]), {});
});
test("характеристику нового узла берём из панели героя, только когда сошлось точно", () => {
  const { marks } = fresh.putTree({ added: [4, 5], removed: [] }, { talents, marks: {}, scan: none, nodes, at: 10 }), on = activeTalents(marks, talents), calc = { str: 100, dex: 110, int: 50 };
  const picks = (h) => { const r = fresh.settle(marks, on, { at: 20, ...h }, calc); return r && [r[4].pick, r[5].pick, r[4].guess]; };
  assert.deepEqual(picks({ str: 105, dex: 105, int: 50 }), [1, 2, undefined]); assert.deepEqual(picks({ str: 105, dex: 100, int: 55 }), [1, 3, undefined]); assert.deepEqual(picks({ str: 100, dex: 110, int: 50 }), [2, 2, undefined]);
  for (const h of [{ str: 107, dex: 103, int: 50 }, { str: 105, dex: 110, int: 50 }, { str: 120, dex: 90, int: 50 }, { str: 105, dex: null, int: 50 }]) assert.equal(picks(h), null);
});
test("уровень камня: прибавку вещей вычитаем, двойников и падение не принимаем", () => {
  const skills = [{ name: "Barrage", level: 13 }, { name: "Arrow", level: 14 }, { name: "Twin", level: 5 }, { name: "Twin", level: 6 }], engine = [{ name: "Barrage", own: 13, full: 14 }, { name: "Arrow", own: 14, full: 14 }, { name: "Twin", own: 5, full: 5 }];
  const r = fresh.putGems([{ name: "Barrage", level: 16 }, { name: "Arrow", level: 13 }, { name: "Twin", level: 9 }], { skills, engine, scan: none, at: 5 });
  assert.deepEqual(r.scan.gems, { Barrage: { was: 13, level: 15, at: 5 } }); assert.deepEqual(r.low, ["Arrow"]);
  const back = fresh.putGems([{ name: "Barrage", level: 14 }], { skills, engine: [{ name: "Barrage", own: 15, full: 16 }], scan: r.scan, at: 6 }); assert.deepEqual(back.scan.gems, {});
});
test("потерянный минус не становится плюсом, испорченная запись не роняет программу", () => {
  const { hero, lost } = fresh.heroOf({ level: 71, chaos: 20, fire: 65 }, { chaos: -20, fire: 65 }, 1, "k");
  assert.deepEqual([hero.level, hero.chaos, hero.fire], [71, null, 65]); assert.ok(lost.includes("chaos"));
  assert.deepEqual(fresh.clean({ hero: { at: 1, level: 500 }, gone: { x: 1, 7: { at: 1 } }, gems: { A: { was: 1 } }, treeAt: "x" }), { hero: { at: 1, key: "", level: null, str: null, dex: null, int: null, life: null, mana: null, spirit: null, fire: null, cold: null, lightning: null, chaos: null }, gone: {}, gems: {}, treeAt: 0, gemsAt: 0 });
});
