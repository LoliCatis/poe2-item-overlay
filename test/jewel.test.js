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

const lost = (lines, more = []) => parseItem(["Класс предмета: Самоцветы", "Редкость: Редкий", "Вражеский осколок", "Утерянный изумруд", S, "Радиус: Малый", S, "Уровень предмета: 70", S, ...lines, ...more].join("\n"));
const SMALL = "Малые пассивные умения в радиусе также дают: ", BIG = "Значимые пассивные умения в радиусе также дают: ";
test("каждое свойство самоцвета понятно, и «в радиусе также дают» тоже", () => {
  const DATA = require("../src/data/market.json"), { matchLine, russian } = require("../src/item"), { lines } = require("../src/english");
  const refs = new Set(DATA.tables.filter((t) => t.slot === "jewel").flatMap((t) => Object.keys(t.mods)).flatMap((k) => k.split(" + ")).filter((r) => !/Radius/.test(r)));
  assert.ok(refs.size > 130);
  for (const ref of refs) for (const [en, ru] of [["", ""], ["Small Passive Skills in Radius also grant ", SMALL], ["Notable Passive Skills in Radius also grant ", BIG]]) {
    const said = russian(ref, [4, 4]), hit = matchLine(ru + said);
    assert.equal(hit?.ref, en + ref, ru + said);
    assert.ok(lines(hit)[0].startsWith(en), ref);
  }
  const slow = matchLine(BIG + "4% ослабление влияния замедления от отрицательных эффектов на вас");
  assert.equal(lines(slow)[0], "Notable Passive Skills in Radius also grant 4% reduced slowing potency of debuffs on you");
});
test("непонятое свойство ответа не отменяет, только смягчает его", () => {
  const odd = lost([SMALL + "2% увеличение урона самострелами"], [BIG + "7% совсем новое свойство"]), at = (damage) => () => ({ places: [out("Jewel 2", damage, 0, { points: 0, near })], missed: [...odd.unknown], exact: true, parts: [{ damage: -damage, life: 0 }] });
  assert.equal(odd.unknown.length, 1);
  const none = one(at(0), [odd]);
  assert.equal(none.advice.label, "Скорее не нужен"); assert.match(none.advice.why, /Одно свойство я не учёл/);
  assert.equal(one(at(5), [odd]).advice.label, "Вероятно поможет");
  // Без радиуса числа были бы нулевыми, тут ответа и правда нет.
  assert.equal(one(() => ({ ...at(0)(), missed: ["Радиус"] }), [odd]).advice.label, "Недостаточно данных");
});
test("старая запись с непонятым свойством узнаётся без нового нажатия", () => {
  const { clean } = require("../src/seen"), old = { ...lost([SMALL + "2% увеличение урона луками"]), unknown: [BIG + "4% ослабление влияния замедления от отрицательных эффектов на вас"] };
  const [s] = clean([{ id: 1, time: 1, item: old }]);
  assert.deepEqual([s.item.mods.length, s.item.unknown.length], [2, 0]);
});
test("рынок: самоцвет для разных билдов рядовой, три свойства для одного нет", () => {
  const { worth } = require("../src/value"), see = (...l) => worth(lost(l));
  const plain = see(SMALL + "2% увеличение урона самострелами", SMALL + "2% увеличение урона копьями", BIG + "4% ослабление влияния замедления от отрицательных эффектов на вас");
  assert.deepEqual([plain.label, plain.keep], ["Рядовой", false]); assert.match(plain.why, /разных билдов: самострелы, копья/);
  const good = see(SMALL + "2% увеличение урона луками", SMALL + "2% увеличение урона от атак", BIG + "2% повышение скорости атаки");
  assert.ok(good.keep); assert.deepEqual(good.builds, ["лучники"]);
  // Огонь и холод в одном билде не складываются.
  assert.equal(see(SMALL + "2% увеличение урона от огня", SMALL + "2% увеличение урона от холода", BIG + "2% повышение скорости сотворения чар").keep, false);
  // Незнакомое решает, только если без него почти набралось.
  assert.equal(see(SMALL + "2% увеличение урона луками", BIG + "7% совсем новое свойство").label, "Рядовой");
  assert.equal(see(SMALL + "2% увеличение урона луками", SMALL + "2% увеличение урона от атак", BIG + "7% совсем новое свойство").label, "Не уверен в цене");
});
test("скорость приспешников нужна призывателю, а не тому, кто сам атакует и творит чары", () => {
  const { jewelWorth } = require("../src/jewelworth"), refs = ["Minions have #% increased Attack and Cast Speed", "Minions deal #% increased Damage", "Minions have #% increased Critical Hit Chance"];
  const w = jewelWorth({ mods: refs.map((ref) => ({ ref, text: ref })) });
  assert.deepEqual([w.level, w.builds], ["hope", ["призыватели"]]);
});
test("атаки и чары в один билд не складываются, даже у тотемов и ловушек", () => {
  const { jewelWorth } = require("../src/jewelworth");
  const jewel = (...refs) => ({ rarity: "rare", unknown: [], mods: refs.map((ref) => ({ ref, text: ref, value: 10 })) });
  assert.equal(jewelWorth(jewel("#% increased Attack Damage", "#% increased Cast Speed", "#% increased Totem Damage")).level, "plain");
  assert.equal(jewelWorth(jewel("#% increased Attack Damage", "#% increased Cast Speed", "#% increased Trap Damage")).level, "plain");
  const totem = jewelWorth(jewel("#% increased Attack Damage", "#% increased Attack Speed", "#% increased Totem Damage"));
  assert.equal(totem.level, "hope"); assert.ok(totem.builds.includes("билды на тотемах"));
});
