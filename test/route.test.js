"use strict";
// План прокачки: маленькое выдуманное дерево, ответы движка подставные.
const test = require("node:test");
const assert = require("node:assert/strict");
const { chart, search, STEPS } = require("../src/route");
const { planView, activeTalents, cleanTalents, treeKey } = require("../src/talents");

// 1 взят. От него: 2 (пустой) → 3 (сильный урон), 4 (живучесть), 5 ключевой талант → 6.
const node = (id, links, more) => ({ id, links, x: id * 100, y: 0, type: "Normal", name: `N${id}`, text: [`${id}% increased Damage`], ...more });
const NODES = () => [node(1, [2, 4, 5], { taken: true }), node(2, [3]), node(3, []), node(4, []), node(5, [6], { type: "Keystone" }), node(6, [])];
const GIVES = { 2: [0, 0], 3: [20, 0], 4: [0, 5], 5: [500, 500], 6: [500, 500] };
const answer = (ids, over = {}) => { const g = { ...GIVES, ...over }, mul = (k) => (ids.reduce((n, id) => n * (1 + g[id][k] / 100), 1) - 1) * 100, d = mul(0); return { damage: d, hit: d, boss: d, hitBoss: d, life: mul(1), broken: [] }; };
function drive(way, over, asked = []) {
  const g = search({ map: chart(NODES()), way, gains: new Map() });
  let r = g.next();
  while (!r.done) { if (r.value.sets) asked.push(...r.value.sets); r = g.next(r.value.sets?.map((s) => answer(s, over))); }
  return r.value.steps;
}

test("направление решает, что идёт первым, а пустой узел берём только ради того, что за ним", () => {
  assert.deepEqual(drive("damage").map((s) => s.id), [2, 3, 4]);
  assert.equal(drive("life")[0].id, 4);
  assert.deepEqual(drive("damage", { 3: [0, 0] }).map((s) => s.id), [4]);
});
test("через ключевые таланты путь не идёт, и больше восьми шагов план не тянет", () => {
  const asked = [];
  drive("even", {}, asked);
  assert.ok(asked.every((s) => !s.includes(5) && !s.includes(6) && s.length <= STEPS));
});
test("ничего полезного рядом: план пустой, а не натянутый", () => {
  assert.deepEqual(drive("even", { 3: [0, 0], 4: [0, 0] }), []);
});

const TREE = { tree: "1_0", nodes: [1, 7] }, later = { tree: "1_0", nodes: [1, 2, 7] };
test("отметка «взято» живёт до нового импорта и не считается дважды", () => {
  const marks = cleanTalents({ 2: { at: 5, of: treeKey(TREE) }, 9: { at: 1, of: treeKey(TREE), pick: 2 }, x: { at: 1, of: "a" }, 8: "нет" });
  assert.deepEqual(activeTalents(marks, TREE), [{ id: 9, pick: marks[9].pick }, { id: 2 }].map((m) => (m.pick ? m : { id: m.id })));
  assert.deepEqual(activeTalents(marks, later), [], "новый файл знает всё сам");
  assert.equal(treeKey({ tree: "1_0", nodes: [7, 1] }), treeKey(TREE), "порядок узлов не важен");
});
test("пока план пересчитывается, показан остаток прежнего без взятого узла", () => {
  const steps = drive("damage"), map = chart(NODES()).all, fresh = planView({ way: "damage", found: { steps }, chart: map });
  assert.deepEqual([fresh.old, fresh.steps[0].goal !== undefined, fresh.steps.map((s) => s.id)], [false, true, [2, 3, 4]]);
  const old = planView({ way: "damage", found: null, old: { steps, chart: map }, marks: [{ id: 2 }], busy: true });
  assert.deepEqual([old.old, old.ready, old.steps.map((s) => s.id)], [true, true, [3, 4]]);
  assert.equal(Math.round(old.steps[0].add.damage), 20);
});
test("маршрут по гайду сам добирает мелкий узел по дороге и обходит недоступное", () => {
  const { chart, search, ROUTES } = require("../src/route"), [a, b] = ROUTES.farmer.order;
  const n = (id, links, more = {}) => ({ id, links, type: "Normal", text: [], ...more });
  const map = chart([n(1, [2], { taken: true }), n(2, [1, a]), n(a, [2]), n(3, [4]), n(4, [3, b]), n(b, [4])]);
  const go = search({ map, way: "farmer", gains: new Map() }), ask = go.next().value.sets;
  assert.deepEqual(ask, [[2], [2, a]]);
  assert.deepEqual(go.next([{ life: 1 }, { life: 2 }]).value.steps.map((x) => x.id), [2, a]);
});
