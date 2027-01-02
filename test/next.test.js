"use strict";
// «Твои следующие улучшения»: порядок, причины и отсутствие выдуманного.
const test = require("node:test");
const assert = require("node:assert/strict");
const { nextSteps, aboutFind } = require("../src/next");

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

test("самое низкое сопротивление меняется после рун: сказано и нынешнее, и будущее", () => {
  const s = nextSteps({ runes: { ...runes(17, 74), variants: [{ ...runes(17, 74).variants[0], e: { damage: 0, life: 17, now: { full: { fire: 73, cold: 74, lightning: 90 } } } }] }, holes: 3, now: { fire: 73, cold: 45, lightning: 90 } }).find((x) => x.kind === "fire");
  assert.match(s.why.join("; "), /сейчас 73%.*сейчас ниже всех холод, 45%. С рунами будет 74%, и ниже всех окажется огонь/);
});

test("воображаемая находка так и названа: свойства, расход маны и то, чего расчёт не видит", () => {
  const room = [{ slot: "bow", place: "Weapon 1", damage: 40, life: 0, want: ["100% увеличение физического урона", "10% повышение скорости атаки"], cost: { was: 60.7, now: 79 }, seen: 15, better: false, hidden: ["21% шанс повтора"] }];
  const why = nextSteps({ room }).find((s) => s.kind === "find").why.join(". ");
  for (const part of [/такой вещи у тебя нет/, /100% увеличение физического урона; 10% повышение/, /просмотренных на это место: 15, лучше надетого среди них нет/, /с 60,7 до 79 в секунду/, /«21% шанс повтора», поэтому прибавка может быть завышена/]) assert.match(why, part);
  const plain = nextSteps({ room: [{ ...room[0], cost: { was: 60, now: 61 }, hidden: [], better: true }] }).find((s) => s.kind === "find").why.join(". ");
  assert.doesNotMatch(plain, /маны|завышена|просмотренных|дух/);
  // Ради такой находки пришлось бы отдать дух: в список дел она не идёт, а на своём месте об этом сказано.
  const amulet = { ...room[0], slot: "amulet", place: "Amulet", spirit: { was: 133, now: 100 } };
  assert.equal(nextSteps({ room: [amulet, room[0]] }).find((s) => s.kind === "find").slot, "bow");
  assert.match(aboutFind(amulet).join(), /дух упал бы с 133 до 100/);
  assert.match(aboutFind({ ...room[0], charms: { was: 3, now: 1 } }).join(), /мест под обереги стало бы 1 вместо 3/);
  assert.doesNotMatch(aboutFind({ ...room[0], charms: { was: 1, now: 1 } }).join(), /обереги/);
  assert.match(aboutFind({ ...room[0], slot: "belt", charms: { was: 3, now: 3 } }).join(), /на одно меньше, станет 2 вместо 3/, "прикидка взяла средний пояс, настоящий бывает беднее");
});
test("находка собрана из двух лучших префиксов и двух лучших суффиксов", () => {
  const { bestFind } = require("../src/room"), add = (n) => ({ says: n, refs: [n], at: 1, mods: [n] });
  const plan = { blank: {}, adds: { prefix: ["a", "b", "c"].map(add), suffix: ["x", "y", "z"].map(add) } };
  const r = bestFind(plan, [1, 5, 3, 9, 0, 2].map((damage) => ({ damage, life: 0 })), "even");
  assert.deepEqual([r.mods, r.want], [["b", "c", "x", "z"], ["x", "b", "c", "z"]]);
});

test("список улучшений называет руны с числом после кампании и равный набор", () => {
  const v = (key, name) => ({ key, modes: [], places: [{ place: "Helmet", runes: [{ name, n: 1 }] }], e: { damage: 0, life: 20, now: {}, later: { damage: 0, life: 25.2 } } });
  const s = nextSteps({ holes: 1, runes: { picked: "a", twin: "b", variants: [v("a", "Руна ледника"), v("b", "Руна пустыни")] } }).find((x) => x.kind === "runes");
  assert.match(s.title, /ледника/);
  assert.match(s.why.join("; "), /после кампании живучесть \+25%; не хуже и «Руна пустыни»/);
});
