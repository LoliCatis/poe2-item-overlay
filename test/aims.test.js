"use strict";
// Цели и рейтинг мест: одна мерка на всё окно. Вещи и числа здесь выдуманные.
const test = require("node:test");
const assert = require("node:assert/strict");
const aims = require("../src/aims");
const { parseItem } = require("../src/item");
const { searchFor, fullGoals } = require("../src/trade");
const { roomPlan, bestFind } = require("../src/room");
const { wantsOf, guideShare, locksOf, cleanLocks } = require("../src/wants");
const { slotsOf, colsOf, reachOf, PLACES } = require("../src/slots"), { alertsOf, sheetOf, nextOne } = require("../src/board");
const { GUIDES } = require("../src/build");

const SET = GUIDES.farmer.set, make = (cls, base, head, ...mods) => parseItem([`Item Class: ${cls}`, "Rarity: Rare", "Test Thing", base, "--------", ...head, "Item Level: 70", "--------", ...mods].join("\n"));
const e = (damage, life, was = {}, now = {}) => ({ damage, life, was, now });

test("урон и защита по весам цели, внутри них ничего не складывается дважды", () => {
  const swap = e(10, -4, { rate: 2, crit: 5 }, { rate: 3, crit: 9 });
  assert.equal(aims.gain(swap, "even"), 10 * 1 + -4 * 0.5 + -4 * 0.5);
  assert.equal(aims.gain(swap, "glass"), 10 - 0.2, "рост скорости атаки и крита уже внутри урона");
  assert.equal(aims.gain({ ...swap, boss: 30 }, "boss"), 30 * 2 - 4);
});
test("каждая цель меняет порядок сама: бег важен фарму, редкость добыче, мана боссам", () => {
  const list = { damage: e(8, 0), run: e(0, 0, { run: 0 }, { run: 10 }), loot: e(0, 0, { loot: 0 }, { loot: 12 }), life: e(0, 9), mana: e(0, 0, { mana: { net: -10, seconds: 20 } }, { mana: { net: -5, seconds: 40 } }) };
  const first = (aim) => Object.entries(list).sort((a, b) => aims.gain(b[1], aim) - aims.gain(a[1], aim))[0][0];
  assert.deepEqual(["farm", "loot", "life", "glass"].map(first), ["run", "loot", "life", "damage"]);
  assert.ok(aims.gain(list.mana, "boss") > 0 && aims.gain(list.mana, "clear") === 0);
});
test("своя цель от масштаба не зависит: 0–3 и 0–100 дают один порядок", () => {
  const w = (k) => aims.of({ aim: "custom", custom: { damage: 2 * k, life: 1 * k, hits: 0 } }).w;
  assert.deepEqual(w(1), w(1.5));
  assert.deepEqual(aims.cleanCustom({ damage: 0, boss: 0, life: 0, hits: 0, pool: 0, resist: 0 }), aims.START, "без единой цели выбирать не из чего");
});
test("старые настройки переходят в цели и второй раз не переделываются", () => {
  assert.equal(aims.migrate({ focus: "life" }).aim, "life");
  assert.equal(aims.migrate({ focus: "even" }, { guide: true }).aim, "guide");
  assert.equal(aims.migrate({ aim: "glass", focus: "even" }).aim, "glass");
  const old = aims.migrate({ focus: "damage" });
  assert.equal(old.aim, "custom");
  assert.deepEqual(aims.migrate({ ...old, modes: true, focus: "life" }), old);
});

const worth = { "Adds # to # Lightning damage to Attacks": { damage: 12, life: 0, at: 20 }, "#% increased Attack Speed": { damage: 6, life: 0, at: 12 }, "# to maximum Life": { damage: 0, life: 9, at: 100 }, "#% to Cold Resistance": { damage: 0, life: 6, at: 28 }, "#% increased Movement Speed": { damage: 0, life: 0, at: 30, run: 20 } };
const quiver = make("Quivers", "Broadhead Quiver", [], "+1 to Level of all Projectile Skills", "14% increased Attack Speed", "Gain 13 Mana per enemy killed");
const gloves = make("Gloves", "Barbed Bracers", ["Evasion Rating: 100"], "+40 to maximum Life", "+20% to Cold Resistance");
const now = { level: 66, fire: 75, cold: 60, lightning: 75, chaos: 10, str: 90, dex: 130, int: 50, needs: { str: 35, dex: 90, int: 20 }, caps: {} };
const look = (item, more = {}) => searchFor({ slot: item.slot, worth }, item, { now, focus: "guide", ...more });
const fullOf = (item) => fullGoals(SET, [{ ...item, place: "X", markedAt: 0 }], now, { since: 1 });

test("обязательное в окне это ровно условия поиска", () => {
  const search = look(quiver, { full: fullOf(quiver) }), req = wantsOf({ slot: "quiver", item: quiver, r: { worth, made: [] }, search, aim: aims.resolve("guide"), gear: SET.gear, guideFirst: true });
  assert.deepEqual(req.must.map((x) => [x.name, x.now, x.goal, x.ok]), [["уровень снарядов", 1, 1, true], ["скорость атаки", 14, 14, true]]);
  const and = search.query.stats.find((s) => s.type === "and").filters.map((f) => f.value.min);
  assert.deepEqual(and, req.must.map((x) => x.goal));
  assert.deepEqual(req.want.map((x) => [x.name, x.now, x.goal]), [["скорость снарядов", 0, 36], ["урон умений лука", 0, 36], ["урон молнией", 0, 30.5]]);
  assert.deepEqual(req.keep.map((x) => [x.name, x.now]), [["мана за убийство", 13]]);
});
test("закреплённое держится на любой ступени поиска и в выборе вещи", () => {
  const ids = ["#% increased Attack Speed"], locks = locksOf(ids, { slot: "gloves", item: gloves, gear: SET.gear, worth });
  assert.deepEqual(locks, { "#% increased Attack Speed": 14 }, "на надетом нет, держим число гайда");
  for (const step of [0, 1, 2, 3]) assert.ok(look(gloves, { locks, step }).asks.some((a) => a.ref === ids[0] && a.min === 14), `ступень ${step}`);
  const s = look(gloves, { locks });
  assert.equal(s.fits(gloves), false);
  assert.equal(s.fits(make("Gloves", "Barbed Bracers", ["Evasion Rating: 100"], "15% increased Attack Speed")), true);
  assert.equal(look(gloves).fits(gloves), true);
});
test("закрепить то, чего сайт не найдёт, нельзя, а мусор в настройках пропадает", () => {
  // 17 сложились из основы (8) и свойства (9): одним свойством столько не бывает, держим то, что написано в «Ищем».
  const ALL = "#% to all Elemental Resistances", ring = make("Rings", "Prismatic Ring", [], "+9% to all Elemental Resistances", "+8% to all Elemental Resistances");
  assert.deepEqual(locksOf([ALL], { slot: "ring", item: ring, worth: { [ALL]: { at: 13 } } }), { [ALL]: 13 });
  assert.deepEqual(locksOf(["#% Surpassing chance to Pierce a target"], { slot: "quiver", item: make("Quivers", "Broadhead Quiver", [], "100% chance to Pierce an Enemy"), worth: { "#% Surpassing chance to Pierce a target": { at: 500 } } }), {});
  assert.deepEqual(cleanLocks({ Gloves: ["# to maximum Life", "# to maximum Life", 5, "ерунда"], Нос: ["# to maximum Life"], Belt: "x" }, ["Gloves", "Belt"]), { Gloves: ["# to maximum Life"] });
  assert.deepEqual(cleanLocks(null, ["Gloves"]), {});
});

const row = (place, slot, more) => ({ place, slot, gain: 0, score: 0, damage: 0, life: 0, want: [], refs: [], made: [], about: [], ...more });
const worn = PLACES.map(([place, slot]) => ({ place, slot, name: place }));
test("в рейтинге всегда десять мест, а слабый пример не значит «лучше нет»", () => {
  const list = slotsOf({ worn, aim: aims.resolve("even"), ready: true, room: [row("Gloves", "gloves", { gain: 8, score: 8, damage: 8 }), row("Belt", "belt", { gain: -6, score: -6, damage: -1, life: -5 }), row("Boots", "boots", { gain: -2, score: -2, damage: 20, life: -22 })] });
  assert.equal(list.length, 10);
  assert.deepEqual(list.slice(0, 3).map((x) => [x.place, x.strong, x.level]), [["Gloves", false, "mid"], ["Boots", false, "trade"], ["Belt", true, "low"]]);
  assert.match(list[2].why.join(" "), /лучше на рынке может быть/);
  assert.equal(list[2].main.tone, "even");
  assert.ok(list.slice(3).every((x) => x.gain === null && x.score === null), "непосчитанное не ноль");
});
test("у каждой цели свои столбцы, не больше четырёх, и последний объясняет порядок", () => {
  for (const a of aims.AIMS) for (const set of [false, true]) { const cols = colsOf(aims.of({ aim: a.id }), set); assert.ok(cols.length > 1 && cols.length <= 4 && cols.every((c) => c.name.length <= 12), a.id); assert.equal(cols.some((c) => c.id === (a.id === "guide" && set ? "done" : "score")), true); }
  const was = { rate: 2, run: 20, flight: 30, mana: { net: -10, seconds: 30 } }, next = { rate: 2.5, run: 25, flight: 30, mana: null };
  const go = (aim, more) => slotsOf({ worn, aim: aims.resolve(aim), was, ready: true, set: true, room: [row("Weapon 2", "quiver", { now: next, score: 3, ...more })] })[0].cells;
  const farm = go("farm");
  assert.deepEqual([farm.run.text, farm.rate.text, farm.flight.text, farm.score.text], ["+5%", "+0,5", "", "+3"]);
  assert.deepEqual([go("boss").mana.text, go("boss").drain.text], ["хватит", ""], "секунд нет, число не выдумываем");
  assert.equal(go("guide", { set: { done: 0.58, guide: true } }).done.text, "58%");
});
test("доля гайда: среднее по его свойствам, сверх цели не засчитываем", () => {
  const r = (now, goal, from = "guide") => ({ now, goal, from });
  assert.equal(guideShare("ring", { must: [r(60, 30)], want: [r(10, 20), r(0, 9), r(99, 9, "calc")] }), 0.5);
  assert.equal(guideShare("bow", { must: [], want: [r(1, 2)] }), null, "лук любой самый сильный");
});
test("в новом наборе пример не теряет стихии старой вещи: их добирает остальной набор", () => {
  const plan = roomPlan([{ ...gloves, place: "Gloves" }], { level: 66 })[0], each = [...plan.adds.prefix, ...plan.adds.suffix].map((a) => ({ damage: a.refs[0] === "#% increased Attack Speed" ? 9 : 0, life: 0 }));
  const cold = (points) => bestFind(plan, each, "even", points).mods.flat().filter((l) => /Cold Resistance/.test(l));
  assert.deepEqual([cold(null), cold({})], [[], ["+20% to Cold Resistance"]]);
});
test("первым делом не советуем вещь, от которой по цели толку нет", () => {
  const next = [{ kind: "wear", title: "Примерь «A»", e: e(0, -4) }, { kind: "find", title: "" }], go = (v) => nextOne({ next: v, worth: (x) => aims.gain(x, "even"), min: 2 });
  assert.equal(go(next).act.kind, "find");
  assert.equal(go([{ ...next[0], e: e(9, 0) }]).act.kind, "wear");
  assert.equal(go([next[0]]), null);
});
test("предупреждаем об отставшем дереве и неизвестных талантах", () => {
  const sheet = sheetOf({ damage: 1, full: { fire: 80, cold: 80, lightning: 80 }, chaos: 50 }), keys = (tree) => alertsOf({ now: sheet, tree }).map((x) => x.key);
  assert.deepEqual(keys({ file: 66, level: 67, behind: 1, lost: 2, old: true }), ["nodes", "tree", "version"]);
  assert.deepEqual(keys({ file: 66, level: 66, behind: 0, lost: 0, old: false }), []);
});
test("шаг плана с живучестью в минус объясняет, что взамен крепче сильный удар", () => {
  const h = (n) => ({ hits: { physical: n, fire: n } }), s = { kind: "wear", name: "A", old: "B", e: e(0, -4, h(100), h(111)) };
  assert.deepEqual(nextOne({ full: { steps: [s] } }).why, ["Вместо «B»", "сильный удар +11%"]);
});

test("зачистка: скорость атаки видна, пустых столбцов нет, охват назван отдельно", () => {
  const was = { rate: 2, arrows: 2, pierce: 1, flight: 30, run: 20 }, room = [row("Gloves", "gloves", { damage: 20, gain: 20, score: 40, now: { ...was, rate: 2.3 } }), row("Boots", "boots", { gain: 5, score: 5, now: { ...was, run: 30 } })];
  assert.deepEqual(colsOf(aims.resolve("clear"), true, room, was).map((c) => c.id), ["damage", "rate", "run", "score"]);
  const list = slotsOf({ worn, aim: aims.resolve("clear"), was, ready: true, set: true, room });
  for (const id of ["damage", "rate", "run", "score"]) assert.ok(list.some((s) => s.cells[id].text), id);
  assert.match(reachOf({ ...was, flying: true }), /снарядов 2, пронзают целей: 1, скорость снарядов \+30%, она уже внутри урона/);
  assert.ok(!/уже внутри/.test(reachOf(was).split(". ")[0])); assert.equal(reachOf(null), "");
});
