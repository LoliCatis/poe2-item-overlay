"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { adviseTree } = require("../src/tree");
const t = (id, points, damage, life, more = {}) => ({ id, name: `T${id}`, points, damage, life, broken: [], others: [], text: ["10% increased Attack Speed"], ...more });

test("дерево: выгоду считаем на очко, сломанное и бесполезное не советуем", () => {
  const tree = { used: 90, take: [t(1, 5, 10, 0), t(2, 2, 6, 0), t(3, 1, 0, 0), t(4, 1, 50, 0, { broken: ["3 силы"] }), t(25482, 3, 0, 8)], taken: [] };
  const a = adviseTree(tree, "even");
  assert.deepEqual(a.take.map((x) => x.id), [2, 25482, 1]);
  assert.equal(a.take[1].name, "Бык");
  assert.match(a.take[0].stats[0], /10% .*скорости атаки/);
  assert.equal(adviseTree(tree, "life").take[0].id, 25482);
});
test("дерево: почти бесполезным называем только понятое, короткое и ничего не держащее", () => {
  const taken = [t(1, 2, -0.1, 0), t(2, 2, -3, 0), t(3, 2, 0, 0, { odd: true }), t(4, 2, 0, 0, { others: [{ id: 9, name: "X" }] }), t(5, 9, 0, 0), t(6, 1, 0, 0, { other: true })];
  const a = adviseTree({ used: 9, take: [], taken }, "even");
  assert.deepEqual(a.weak.map((x) => x.id), [1]);
  assert.deepEqual(a.unknown, ["T3"]);
});
