"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { panelOf, hero, skills } = require("../src/panels");

// Слова с их местом на экране высотой 1080. Персонаж выдуман.
const at = (text, x, y, h = 14) => text.split(" ").map((t, i, all) => ({ text: t, x: x + all.slice(0, i).join(" ").length * 9 + (i ? 9 : 0), y, w: t.length * 9, h }));
const HERO = { level: "54", str: "88", dex: "140", int: "61", life: "1204", mana: "512", spirit: "100", fire: "75% (91%)", cold: "-12% (-12%)", lightning: "40% (40%)", chaos: "0% (0%)" };
const panel = (v = HERO, skip = []) => [["Герой", 305, 60, 18], [`Уровень ${v.level} Снайпер`, 78, 129], ["Сила", 413, 129], [v.str, 541, 129], ["Ловкость", 413, 153], [v.dex, 541, 153], ["Интеллект", 413, 177], [v.int, 541, 177], ["Здоровье", 72, 267], [v.life, 92, 291], ["Мана", 391, 267], [v.mana, 396, 291], ["Дух", 546, 267], [v.spirit, 546, 291],
  ["Броня", 157, 376], ["33%", 162, 398], ["Уклонение", 298, 376], ["42%", 319, 398], ["Сопротивления", 284, 435], ["Огонь", 114, 480], [v.fire, 226, 480], ["Холод", 396, 480], [v.cold, 509, 480], ["Молния", 114, 539], [v.lightning, 226, 539], ["Хаос", 396, 539], [v.chaos, 509, 539], ["Мана", 45, 662, 20], ["Мана", 45, 692], [v.mana, 588, 692]]
  .filter(([t]) => !skip.includes(t)).map((a) => at(...a));

test("панель героя: уровень, характеристики и полные сопротивления, с минусом и сверх предела", () => {
  const p = panel(), found = panelOf(p, 1920, 1080);
  assert.equal(found.kind, "hero"); assert.ok(found.box.w < 700 && found.box.h < 870);
  assert.deepEqual(hero([p, p, []], 1080), { str: 88, dex: 140, int: 61, life: 1204, mana: 512, spirit: 100, fire: 91, cold: -12, lightning: 40, chaos: 0, level: 54, who: "снайпер" });
  const half = p.map((l) => l.map((w) => ({ ...w, x: w.x * 2, y: w.y * 2, w: w.w * 2, h: w.h * 2 })));
  assert.equal(hero([half, half], 2160).fire, 91);
});
test("подпись не прочиталась: число берём с его места, но только если панель стоит как обычно", () => {
  const p = panel(HERO, ["Сила", "Мана", "Хаос"]);
  assert.deepEqual([hero([p, p], 1080).str, hero([p, p], 1080).mana, hero([p, p], 1080).chaos], [88, 512, 0]);
  const moved = p.map((l) => l.map((w) => ({ ...w, x: w.x + 200 })));
  assert.equal(hero([moved, moved], 1080).str, null);
});
test("чтения разошлись или число невозможно: лучше пусто, чем неверно", () => {
  const a = panel(), b = panel({ ...HERO, level: "64", life: "1284", fire: "15% (91%)" }), r = hero([a, b], 1080);
  assert.deepEqual([r.level, r.life, r.fire, r.dex], [null, null, null, 140]);
  const odd = panel({ ...HERO, fire: "40% (91%)", cold: "75% (15%)" }); assert.deepEqual([hero([odd, odd], 1080).fire, hero([odd, odd], 1080).cold], [null, null]);
  assert.equal(hero([a, b, a], 1080).level, 54); // два из трёх
});
const NAMES = [["Стрела молнии", "Lightning Arrow"], ["Очередь", "Barrage"], ["Громоотвод", "Lightning Rod"]];
const list = (rows) => [at("Умения", 300, 62), at("Вместимость камней поддержки:", 214, 105), ...rows.flatMap(([n, l], i) => [at(n, 167, 200 + i * 149), at(`Уровень: ${l}`, 337, 202 + i * 149), at("УВС: 5 146", 467, 199 + i * 149)])];
test("панель умений: уровни по именам, чужое и непрочитанное в расчёт не идёт", () => {
  const p = list([["Стрела молнии", 15], ["Очередь", 14], ["Что-то другое", 9]]);
  assert.equal(panelOf(p, 1920, 1080).kind, "skills");
  assert.deepEqual([...skills([p, p], NAMES)], [{ name: "Lightning Arrow", level: 15 }, { name: "Barrage", level: 14 }]);
  assert.equal(skills([p, list([["Стрела молнии", 16]])], NAMES)[0].level, null);
});
test("дерево узнаём по заголовку, а список наград и обычный экран панелью не считаем", () => {
  assert.equal(panelOf([at("Пассивные умения", 880, 25, 18)], 1920, 1080).kind, "tree");
  const prize = [at("Рунотворческие комбинации", 250, 62), at("Неогранённый камень умения (Уровень 19)", 120, 200), at("Неогранённый камень поддержки (Уровень 5)", 120, 250), at("Неогранённый камень умения Уровень: 18", 120, 300)];
  for (const p of [prize, prize.slice(1), [at("Древняя руна осколков (1)", 300, 300)], [at("Здоровье +40", 300, 300), at("Сила +10", 300, 330), at("Огонь 20%", 300, 360)], []]) assert.equal(panelOf(p, 1920, 1080), null);
});
test("чужие умения считаем, число с буквой не берём, тысячи с пробелом читаем целиком", () => {
  const p = list([["Стрела молнии", 15], ["Ледяная стрела", 9], ["Огненный шар", 7]]); assert.equal(skills([p, p], NAMES, ["Ледяная стрела", "Огненный шар", "Очередь"]).strange, 2);
  const h = panel({ ...HERO, life: "1 422", mana: "51Z" }), r = hero([h, h], 1080); assert.deepEqual([r.life, r.mana], [1422, null]);
});
