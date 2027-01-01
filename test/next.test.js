"use strict";
// «Твои следующие улучшения»: порядок, причины и отсутствие выдуманного.
const test = require("node:test");
const assert = require("node:assert/strict");
const { nextSteps } = require("../src/next");

const item = (id, life, more) => ({ id, name: `Вещь ${id}`, slot: "ring", advice: { label: "Надень", why: "", go: true }, compare: { name: "старая", exact: { damage: 0, life } }, ...more });
const runes = (life, cold) => ({ picked: "a", variants: [{ key: "a", places: [{ place: "Helmet", runes: [{ name: "Руна ледника", n: 1 }] }, { place: "Body Armour", runes: [{ name: "Руна ледника", n: 2 }] }], e: { damage: 0, life, now: { full: { fire: 80, cold, lightning: 90 } } } }] });
const NOW = { fire: 80, cold: 45, lightning: 90, chaos: 10 };
const way = { ready: true, old: false, steps: [{ name: "Осознанность", stats: ["24% увеличение уклонения"], add: { damage: 0, life: 4 } }] };
const kinds = (x) => nextSteps(x).map((s) => s.kind);

test("сначала то, что можно сделать сразу, потом талант, потом поиск", () => {
  assert.deepEqual(kinds({ list: [item(1, 9, { have: "yes" })], runes: runes(17, 73), holes: 3, way, room: [{ slot: "bow", place: "Weapon 1", damage: 55, life: 0 }], now: NOW, check: 0 }), ["runes", "wear", "talent", "cold", "find"]);
});
test("своя вещь важнее просмотренной, а про просмотренную сказано, что наличие не известно", () => {
  const [a] = nextSteps({ list: [item(1, 30), item(2, 9, { have: "stash" })], now: {} });
  assert.equal(a.id, 2);
  const [b] = nextSteps({ list: [item(1, 30)], now: {} });
  assert.match(b.why.join(), /есть ли она у тебя, не отмечено/);
});
test("закрытое рунами сопротивление искать не посылаем, а запас на конец кампании помним", () => {
  const cold = (n, drop) => nextSteps({ runes: runes(17, n), holes: 3, now: NOW, drop }).find((s) => s.kind === "cold" || s.kind === "fire");
  assert.match(cold(60, 0).title, /холоду: не хватает 15%/);
  assert.match(cold(60, 0).why[0], /сейчас 45%, с рунами будет 60%/);
  assert.equal(cold(76, 0), undefined);
  assert.match(cold(78, 10).title, /холоду: не хватает 7%/);
});
test("пока ничего не посчитано, советов нет, и старый план за свежий не выдаём", () => {
  assert.deepEqual(nextSteps({}), []);
  assert.deepEqual(kinds({ way: { ...way, old: true } }), []);
  assert.deepEqual(kinds({ runes: runes(17, 73), holes: 0 }), []);
});
test("вещь, которая отнимает дух, в список дел не попадает", () => {
  const x = item(1, 30, { have: "yes" });
  Object.assign(x.compare.exact, { was: { spirit: 133 }, now: { spirit: 100 } });
  assert.deepEqual(kinds({ list: [x] }), []);
});
