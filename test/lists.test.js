"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { priceList, look, region, clean, NAMES, ENDINGS } = require("../src/lists");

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
  assert.equal(r[0].text, "2 экзальта за 1 шт."); assert.match(r[0].sub, /не прочитал/);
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
test("название на двух строках и слово перед числом: цены части нет", () => {
  for (const top of ["Совершенная", "1x Совершенная", "Совершеная"]) assert.ok(go([line(top), line("сфера превращения", 100, 128)]).every((x) => x.text === "?"), top);
  assert.deepEqual(go([line("Совершенная", 100), line("2x сфера превращения", 250)]).map((x) => x.text), ["?"]);
  assert.ok(go([line("Совершенная 2x сфера превращения")]).every((x) => x.text === "?"));
  assert.deepEqual(go([line("14x Сфера хаоса"), line("1x Сфера превращения", 100, 128), line("Божественная сфера (3)", 100, 156)]).map((x) => x.text), ["28 экзальтов", "0,1 экзальта", "3 дивайна"]);
});
test("разорвано любое название с ценной другой частью: цены части нет", () => {
  const priced = { priceOf: () => ({ div: 1 }), rates: market.rates };
  let n = 0;
  for (const v of NAMES.values()) {
    if (v.twin || v.levels) continue;
    const w = v.key.split(" ");
    for (let i = 1; i < w.length; i++) {
      const a = [line(w.slice(0, i).join(" ")), line(w.slice(i).join(" "), 100, 128)];
      const b = [[...a[0], ...line(w.slice(i).join(" "), a[0].at(-1).x + a[0].at(-1).w + 30)]];
      for (const x of [...priceList([a, a], priced), ...priceList([b, b], priced)]) { assert.equal(x.text, "?", v.key); n++; }
    }
  }
  assert.ok(n > 100, String(n));
});
test("число прочитано ненадёжно: цена только за штуку, и это сказано", () => {
  const per = (a, b) => { const r = go(a, b); assert.equal(r.length, 1, JSON.stringify(a)); if (r[0].text !== "?") assert.match(r[0].text, /за 1 шт/, a[0]?.map((w) => w.text).join(" ")); return r[0].text.replace(" за 1 шт.", ""); };
  for (const name of ["Сфера хаоса", "Божественная сфера"]) {
    const ok = [name === "Сфера хаоса" ? "2 экзальта" : "1 дивайн", "?"];
    for (const t of ["Ч4x @", "B4x @", "/4x @", "1 4x @", "1 0x @", "0x @", "@ 3", "@ (3", "@ З", "@ (1Ч)", "@ (1 4)", "@3"]) assert.ok(ok.includes(per([line(t.replace("@", name))])), t);
    assert.equal(per([line(`14x ${name}`)], []), ok[0]);
    for (const [t, x] of [["14x", 20], ["(3)", 400], ["14", 460]]) assert.ok(ok.includes(per([line(t, x), line(name, 110)])), t);
  }
  assert.equal(per([line("Ч4x Божественная сфера")]), "1 дивайн");
});
test("«ур» внутри слова это не уровень", () => {
  for (const v of NAMES.values()) if (!v.twin && !v.levels && v.key.length > 3 && v.key === clean(v.ru) && /^[^a-z]+$/.test(v.key)) assert.equal(one(v.ru)?.en, v.en, v.ru);
});
test("путевой камень: цена только по точному уровню", () => {
  assert.equal(one("Путевой камень (Ур. 15)").en, "Waystone (Tier 15)");
  for (const t of ["Путевой камень", "Путевой камень (Ур. 1S)", "Путевой камень (Ур. 99)"]) assert.equal(one(t).unsure, "level", t);
});
test("римская цифра могла потерять палочку: цену просим проверить", () => {
  const priced = { priceOf: () => ({ div: 1 }), rates: market.rates }, sub = (t) => priceList([[line(t)], [line(t)]], priced)[0].sub;
  assert.match(sub("Сонаправленность I"), /что не II/); assert.match(sub("Сонаправленность II"), /что не III/); assert.equal(sub("Сонаправленность III"), ""); assert.equal(sub("Сфера хаоса"), "");
});
test("место списка: по строкам и заголовку, с запасом, внутри кадра", () => {
  assert.equal(region([line("Инвентарь")], 1920, 1080), null);
  const r = region([line("Сфера хаоса (3)", 1500, 500), line("Рунотворческие комбинации", 1400, 400)], 1920, 1080);
  assert.ok(r.sure && r.x <= 1120 && r.y <= 160 && r.x + r.w <= 1920 && r.y + r.h >= 1000);
  assert.equal(region([line("Сфера хаоса", 10, 10)], 1920, 1080).sure, false);
});
test("огранённый камень в наградах: честное «нет цены», а не цена неогранённого", () => {
  for (const t of ["Уровень умения 20: Горькая смерть (1)", "1x Skill Level 20: Bitter Dead"]) assert.deepEqual(go([line(t)]).map((x) => [x.kind, x.sub]), [["none", "камень уже огранён"]], t);
});
test("строка видна в одном чтении: количество подтверждает беглое, но не другое число", () => {
  const a = [line("14x Сфера хаоса")], far = (t) => priceList([a, [], [line(t)]], market)[0];
  assert.equal(far("14x Сфера хаоса").n, 14); assert.equal(far("11x Сфера хаоса").n, null); assert.equal(far("Сфера хаоса").text, "2 экзальта за 1 шт.");
});
test("значок руны перед названием не мешает ни названию, ни числу в скобках", () => {
  for (const [t, n] of [["О Совершенная Сфера превращения (1)", 1], ["дв О Большая сфера царей (З)", 3]]) { const r = one(t); assert.ok(r.en && !r.unsure, t); assert.equal(r.n, n, t); }
});
test("беглое чтение видит полное название, крупное без первого слова: «?»", () => {
  const a = [line("Сфера превращения")];
  assert.equal(priceList([a, a, [line("Совершенная сфера превращения")]], market)[0].text, "?");
  assert.equal(priceList([a, a, a], market)[0].text, "0,1 экзальта");
});
test("строка обрезана краем куска: «?»", () => {
  const a = [line("Сфера хаоса", 100)];
  assert.equal(priceList([a, a, []], { ...market, box: { x: 99, y: 0, w: 900, h: 900 } })[0].text, "?");
  assert.notEqual(priceList([a, a, []], { ...market, box: { x: 0, y: 0, w: 900, h: 900 } })[0].text, "?");
});
