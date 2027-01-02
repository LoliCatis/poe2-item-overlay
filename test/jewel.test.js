"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { parseItem } = require("../src/item");
const { toEnglish } = require("../src/english");
const { judge } = require("../src/judge");
const { rank, remember } = require("../src/seen");
const { parsePobItem } = require("../src/pob");
const { mark, mergeWorn, cleanMarks } = require("../src/wear");
const { options, potential } = require("../src/potential");
const { DEFAULT_PROFILE: P } = require("../src/build");
const S = "--------";
const TEXT = ["Класс предмета: Самоцветы", "Редкость: Редкий", "Гнев бури", "Изумруд", S, "Уровень предмета: 60", S,
  '{ Префикс "Снайпера" (Уровень: 1) — Урон }', "12(10-20)% увеличение урона снарядов", '{ Суффикс "Мастерства" (Уровень: 1) — Атака, Скорость }', "4(2-4)% повышение скорости атаки",
  S, "Поместите в активное гнездо самоцвета в дереве пассивных умений. Чтобы вынуть, щёлкните по нему правой кнопкой."].join("\n");
const item = parseItem(TEXT), worn = { base: {} };
const out = (place, damage, life, socket) => ({ place, damage, life, speed: 0, broken: [], warn: [], was: {}, now: {}, socket });
const exactOf = (...places) => () => ({ places, missed: [], exact: true, wornMissed: 0, parts: [{ damage: -4, life: 0 }, { damage: -0.01, life: 0 }] });
const near = { id: 28975, name: "Pure Power" };
const one = (exact, list = [item], w = []) => rank(list.reduce((s, i) => remember(s, i), []), P, w, true, exact)[0];

test("самоцвет разбирается и переводится для движка", () => {
  assert.deepEqual([item.slot, item.affixes, item.unknown], ["jewel", { prefix: 1, suffix: 1 }, []]);
  assert.deepEqual(toEnglish(item).head.slice(0, 3), ["Rarity: Rare", "Item", "Emerald"]);
  const magic = parseItem(TEXT.replace("Редкий", "Волшебный").replace("Гнев бури\nИзумруд", "Меткий изумруд мастерства"));
  assert.equal(toEnglish(magic).head[1], "Emerald");
  // Утерянному нужен радиус: без него расчёт был бы нулевым.
  const lost = TEXT.replace("\nИзумруд", "\nУтерянный изумруд");
  assert.deepEqual(toEnglish(parseItem(lost)).missed, ["Радиус"]);
  const wide = toEnglish(parseItem(lost.replace("Уровень предмета: 60", "Радиус: Большой\n" + S + "\nУровень предмета: 60")));
  assert.ok(wide.head.includes("Radius: Large") && !wide.missed.length);
  // Рубиновое кольцо и рубиновый оберег не самоцветы.
  assert.equal(parsePobItem("Rarity: RARE\nX\nRuby Ring\nImplicits: 0").slot, "ring");
  assert.equal(parsePobItem("Rarity: MAGIC\nRuby Charm\nImplicits: 0").slot, "charm");
});
test("без движка самоцвет не сравниваем, с ним называем гнездо и вклад каждого свойства", () => {
  assert.deepEqual(one(() => null).advice.label, "Недостаточно данных");
  const r = one(exactOf(out("Jewel 1", 1, 0, { points: 0, has: "Old", near }), out("Jewel 2", 5, 0, { points: 0, near }), out("Jewel 3", 90, 0, { points: 6, near })));
  assert.deepEqual([r.advice.label, r.compare.place], ["Вставь", "Jewel 2"]);
  assert.match(r.compare.where, /Пустое гнездо рядом с талантом «[А-Я]/);
  assert.deepEqual(r.stats.map((s) => s.label), ["Отлично", "Не влияет"]);
  assert.equal(r.grade, "good");
});
test("закрытое гнездо: сначала открыть, слабый самоцвет не нужен", () => {
  assert.match(one(exactOf(out("Jewel 3", 9, 0, { points: 4, near }))).advice.why, /открой гнездо: 4 очка/);
  assert.equal(one(exactOf(out("Jewel 3", 0, 0, { points: 0, near }))).advice.label, "Не нужен");
  assert.equal(one(exactOf(out("Jewel 3", -5, 0, { points: 0, has: "Old", near }))).advice.label, "Не нужен");
  assert.equal(one(exactOf()).advice.label, "Придержи");
});
test("отмеченный самоцвет остаётся в своём гнезде", () => {
  const m = mark({}, item, [], P, "Jewel 2");
  assert.equal(m.place, "Jewel 2");
  assert.deepEqual(Object.keys(cleanMarks(JSON.parse(JSON.stringify(m.marks)))), ["Jewel 2"]);
  const on = mergeWorn([], m.marks);
  assert.equal(on[0].place, "Jewel 2");
  assert.equal(rank(remember([], item), P, on, true).length, 0);
});
test("улучшение: у самоцвета по два места, свойств без расчёта не обещаем", () => {
  const o = options(item, P);
  assert.deepEqual(o.free, { prefix: 1, suffix: 1 });
  assert.ok(o.adds.length > 20);
  assert.equal(potential(item, judge(item, P), P, null), null);
});
