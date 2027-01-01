"use strict";
// Награды кампании: «пропущено» говорим, только когда это видно по импорту.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { REWARDS, rewards, cleanTold, forEngine, QUEST_POINTS } = require("../src/rewards");
const { parseBuild } = require("../src/pob");

const all = REWARDS.map((r) => r.id), LIGHTNING = 49308, FIRE = 49123, VORANA = 44745, TATTOO = 7855;
const now = { fire: 79, cold: 27, lightning: 81 };
const ask = (more) => rewards({ talents: { tree: "1_0", nodes: all, picks: {} }, imported: true, level: 66, now, drop: 10, ...more });
const without = (...ids) => ({ tree: "1_0", nodes: all.filter((id) => !ids.includes(id)), picks: {} });
const state = (r, id) => r.list.find((x) => x.id === id);

test("невзятая награда пройденной главы похожа на пропущенную, а экспедиция нет", () => {
  const r = ask({ talents: without(LIGHTNING, FIRE, VORANA) });
  assert.deepEqual([LIGHTNING, FIRE, VORANA].map((id) => state(r, id).state), ["verification_required", "verification_required", "upcoming"]);
  assert.equal(r.list.filter((x) => x.state === "import_confirmed").length, all.length - 3);
  assert.equal(state(r, LIGHTNING).zone, "Шпили Дешара");
  assert.equal(state(r, VORANA).helps, "");
});
test("до главы ещё не дошёл: это впереди, а не пропущено", () => {
  const r = ask({ talents: without(...all), level: 33 });
  assert.equal(state(r, LIGHTNING).state, "verification_required");
  assert.equal(state(r, FIRE).state, "upcoming");
  assert.equal(state(ask({ talents: without(...all), level: null }), LIGHTNING).state, "upcoming", "уровень неизвестен");
});
test("без импорта и на другом дереве ничего не утверждаем", () => {
  assert.ok(ask({ imported: false }).unknown);
  assert.ok(ask({ talents: null }).unknown);
  assert.ok(ask({ talents: { tree: "1_1", nodes: [], picks: {} } }).unknown);
});
test("что награда изменит: сейчас, после кампании и про запас", () => {
  const talents = without(LIGHTNING, FIRE, 34570);
  assert.match(state(ask({ talents }), LIGHTNING).helps, /после кампании без награды останется 71%, а с ней 81%/);
  assert.match(state(ask({ talents }), 34570).helps, /Холод сейчас 27%, станет 37%/);
  assert.match(state(ask({ talents, drop: 0 }), FIRE).helps, /с запасом/);
  assert.equal(state(ask({ talents }), FIRE).picks, null);
});
test("очки за задания считаем по потраченным и не называем их пропущенными", () => {
  assert.equal(QUEST_POINTS, 24);
  assert.deepEqual([ask({ used: 87 }).points.spent, ask({ used: 87 }).points.left], [22, 2]);
  assert.equal(ask({ used: 200 }).points.left, 0);
  assert.equal(ask({ used: 10 }).points.spent, 0);
  assert.equal(ask({}).points.spent, null);
});
test("отметка «уже взял» идёт в расчёт, пока её нет в импорте, чужие числа отбрасываются", () => {
  const told = cleanTold({ [LIGHTNING]: 0, [TATTOO]: 47471, [FIRE]: 5, 52660: 0, 1: 0, toString: 0 });
  assert.deepEqual(told, { [LIGHTNING]: 0, [TATTOO]: 47471 });
  const talents = without(LIGHTNING, TATTOO), r = ask({ talents, told });
  assert.deepEqual([state(r, LIGHTNING).state, state(r, TATTOO).state, state(r, TATTOO).bonus], ["user_confirmed", "user_confirmed", "+5% к сопротивлению огню"]);
  assert.deepEqual(forEngine(told, talents), [{ id: TATTOO, pick: 47471 }, { id: LIGHTNING }]);
  assert.deepEqual(forEngine(told, { tree: "1_0", nodes: all }), []);
  assert.equal(state(ask({ told }), LIGHTNING).state, "import_confirmed", "новый импорт главнее отметки");
});
test("узлы и выбор читаются из включённого дерева файла", () => {
  const xml = fs.readFileSync(path.join(__dirname, "pob-sample.xml"), "utf8");
  assert.deepEqual(parseBuild(xml).talents, { tree: "1_0", nodes: [46990, 50459], picks: {} });
  const two = xml.replace(/<Spec ([^>]*)nodes="[^"]*"([^>]*)>/, '<Spec $1nodes="1,7855"$2><Overrides><VariantOverride effectId="28411" nodeId="7855"/></Overrides>');
  assert.deepEqual(parseBuild(two).talents, { tree: "1_0", nodes: [1, 7855], picks: { 7855: 28411 } });
});
