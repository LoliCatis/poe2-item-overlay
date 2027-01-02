"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { priceList, look, NAMES, ENDINGS } = require("../src/lists");

const H = 20;
// Строка на экране: слова шириной по 10 точек на букву, между ними обычный пробел.
const line = (text, x = 100, y = 100) => { let at = x; return text.split(" ").map((t) => { const w = { text: t, x: at, y, w: t.length * 10, h: H }; at += w.w + 6; return w; }); };
const market = { priceOf: (n) => ({ "Chaos Orb": { div: 0.02 }, "Divine Orb": { div: 1 }, "Orb of Transmutation": { div: 0.001 }, "Perfect Orb of Transmutation": { div: 0.5 }, "Uncut Skill Gem (Level 19)": { div: 3, few: true } })[n] || null, rates: { exalted: 100, chaos: 50 } };
const go = (a, b = a) => priceList([a, b], market), one = (text) => look({ text, x: 0, y: 0, w: 1, h: 1 });

test("стопка: сколько всего и за штуку, самое дорогое отмечено", () => {
  const r = go([line("14x Сфера хаоса"), line("Божественная сфера (3)", 100, 150)]);
  assert.deepEqual(r.map((x) => [x.text, x.best]), [["28 экзальтов", undefined], ["3 дивайна", true]]);
  assert.equal(r[0].sub, "14 шт. по 2 экзальта");
});
test("число прочли по-разному: цена только за штуку", () => {
  const r = go([line("14x Сфера хаоса")], [line("11x Сфера хаоса")]);
  assert.equal(r[0].text, "2 экзальта"); assert.match(r[0].sub, /за 1 шт/);
});
test("чужие буквы, ё, склеенная «ж» и буквы вместо цифр не мешают", () => {
  for (const [t, en, n] of [["Cфера xаоcа", "Chaos Orb", 1], ["14хСфера хаоса", "Chaos Orb", 14], ["Сфера хаоса (З)", "Chaos Orb", 3], ["Сфера хаоса x1", "Chaos Orb", 1], ["Руна >кивучести (1)", "Rune of Vitality", 1], ["IOX Divine Orb", "Divine Orb", 10], ["Студеный расплав", "Chilling Flux", 1]]) { const r = one(t); assert.equal(r?.en, en, t); assert.equal(r.n, n, t); }
});
test("камень: уровень только точный, иначе «?»", () => {
  assert.equal(go([line("Неогранённый камень умения (Уровень 19)")])[0].text, "3 дивайна");
  for (const t of ["Неогранённый камень умения (Уровень l9)", "Неогранённый камень умения"]) { const r = go([line(t)])[0]; assert.equal(r.text, "?", t); assert.equal(r.div, undefined); }
  assert.equal(go([line("Неогранённый камень умения (Уровень 19)")], [line("Неогранённый камень умения (Уровень 18)")])[0].text, "?");
  assert.equal(one("Уровень умения 20: Горькая смерть"), null); // уже огранённая награда
});
test("пропавшее начало названия не превращает дорогое в дешёвое", () => {
  assert.equal(go([line("Совершенная сфера превращения")], [line("сфера превращения")])[0].text, "?");
  assert.equal(go([line("e7 сфера превращения")])[0].text, "?");
  assert.equal(go([line("1x Сфера превращения")])[0].text, "0,1 экзальта");
  const torn = [...line("Cоврш"), ...line("сфера превращения", 185)]; // начало не разобрано и стоит вплотную
  assert.equal(go([torn])[0]?.text, "?");
});
test("соседние столбцы не склеиваются, обычный текст цен не получает", () => {
  assert.equal(go([[...line("Сфера хаоса"), ...line("Божественная сфера", 400)]]).length, 2);
  assert.deepEqual(go([line("Большая руна"), line("Валютный обмен"), line("Продам сфера хаоса дёшево"), line("Рунотворческие комбинации")]), []);
});
test("ошибка в одной букве никогда не делает из товара другой", () => {
  let saved = 0, all = 0;
  const names = [...NAMES.values()].filter((v) => /[а-я]/.test(v.key) && !v.twin && !v.levels);
  for (let i = 0; i < names.length; i += 3) for (let k = i % 4; k < names[i].key.length; k += 4) {
    const t = (names[i].key.slice(0, k) + names[i].key.slice(k + 1)).trim(), r = one(t);
    if (t === names[i].key) continue;
    all++;
    if (!r || r.unsure) continue;
    if (r.exact && NAMES.has(r.v.key) && r.v.key === t) continue; // само по себе другое настоящее имя
    assert.equal(r.v.en, names[i].en, t); saved++;
  }
  assert.ok(saved > all * 0.6, `${saved} из ${all}`);
  assert.ok(ENDINGS.has("сфера превращения"));
});
test("слухи только рядом с заголовком, спорный остров не называем", () => {
  assert.deepEqual(go([line("Конец круга...")]), []);
  const r = go([line("Слухи об острове"), line("Конец круга...", 100, 150), line("Что-то нечисто...", 100, 200)]);
  assert.deepEqual(r.map((x) => [x.text, x.sub]), [["Разросшиеся джунгли", "босс Медведь"], ["остров неясен", "источники расходятся"]]);
});
