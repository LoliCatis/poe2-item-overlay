"use strict";
// Какая панель игры на снимке и какие числа на ней. Только счёт, текст читает ocr-worker.js.
// Главное правило то же, что у цен: число берём, если его одинаково прочитали хотя бы два раза. Иначе лучше сказать, что не прочитал.
const { clean } = require("./lists");

// Одна буква ошибки прощается слову от пяти букв, две от семи.
function near(a, b) {
  if (a === b) return true;
  const limit = b.length >= 7 ? 2 : b.length >= 5 ? 1 : 0;
  if (!limit || Math.abs(a.length - b.length) > limit) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const cur = [i]; for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
  return prev[b.length] <= limit;
}
// Высота слова нужна как мера расстояний. Пятно рядом с буквами её раздувает, поэтому слишком высокие слова равняем на остальные.
function flat(lines) {
  const all = lines.flat().filter((w) => w.text.trim()), tall = all.map((w) => w.h).sort((a, b) => a - b)[all.length >> 1] || 1;
  // «1 422» Windows отдаёт двумя словами: соединяем, иначе вышло бы 1.
  for (const w of [...all]) {
    if (!/^\d{3}$/.test(w.text)) continue;
    const head = all.find((x) => x !== w && /^[1-9]\d{0,1}$/.test(x.text) && Math.abs(x.y + x.h / 2 - w.y - w.h / 2) < 0.5 * tall && w.x - x.x - x.w > -2 && w.x - x.x - x.w < 0.7 * tall);
    if (head) { all.splice(all.indexOf(head), 1); all[all.indexOf(w)] = { ...w, text: head.text + w.text, x: head.x, w: w.x + w.w - head.x }; }
  }
  return all.map((w) => ({ ...w, key: clean(w.text), cx: w.x + w.w / 2, cy: w.y + w.h / 2, h: Math.min(w.h, 1.6 * tall) }));
}
const named = (words, name) => words.filter((w) => near(w.key, name));
const row = (a, b) => Math.abs(a.cy - b.cy) < 0.7 * Math.max(a.h, b.h);
const digits = (s) => String(s).replace(/(?<=\d)[oOоО]|[oOоО](?=\d)/g, "0").replace(/(?<=\d)[зЗ]|[зЗ](?=\d)/g, "3").replace(/[−–—]/g, "-");
const whole = (s, max) => { const m = /^[^\p{L}\d]{0,2}(\d{1,5})[^\p{L}\d]?$/u.exec(digits(s).replace(/(?<=\d)[\s.,](?=\d{3}\b)/g, "")); return m && Number(m[1]) <= max ? Number(m[1]) : null; };

const HERO = ["сопротивления", "здоровье", "уклонение", "ловкость", "интеллект", "сила", "мана", "огонь", "холод", "молния", "хаос", "дух", "броня"];
const has = (words, list) => list.filter((n) => words.some((w) => near(w.key, n)));
// Что открыто: «hero», «skills», «tree» или пусто. Где: место панели на снимке, его прочитаем крупнее.
function panelOf(lines, w, h) {
  const words = flat(lines), side = words.filter((x) => x.cx < 0.66 * h), all = clean(lines.map((l) => l.map((x) => x.text).join(" ")).join(" "));
  const box = { x: 0, y: 0, w: Math.min(w, Math.round(0.64 * h)), h: Math.round(0.8 * h) };
  if (has(side, ["ловкость", "интеллект"]).length && has(side, ["сопротивления", "уклонение", "броня"]).length && has(side, HERO).length >= 7) return { kind: "hero", box };
  // В списке наград тоже бывает «Уровень 19» и «поддержки», поэтому смотрим на заголовок и на то, где стоят уровни.
  const u = 1080 / h, title = named(side.filter((x) => Math.abs(x.cx * u - 334) < 60 && Math.abs(x.cy * u - 69) < 25), "умения").length || /вместимость/.test(all);
  if (title && !/рунотворческ/.test(all) && rowsOf(side.filter((x) => x.cy * u > 150)).filter((r) => Math.abs(r.at * u - 338) < 30).length >= 2) return { kind: "skills", box };
  const top = words.filter((x) => x.cy < 0.07 * h && Math.abs(x.cx - w / 2) < 0.3 * h);
  if (named(top, "пассивные").length || /осталось очков/.test(all)) return { kind: "tree" };
  return null;
}
// Число под подписью, посередине. Ниже на панели те же слова стоят заголовками, там под ними числа нет.
function under(words, name, max) {
  for (const l of named(words, name)) {
    const n = words.filter((x) => x.cy > l.cy && x.cy - l.cy < 2.4 * l.h && Math.abs(x.cx - l.cx) < 1.6 * l.h).map((x) => whole(x.text, max)).find((x) => x != null);
    if (n != null) return n;
  }
  return null;
}
const right = (words, l, reach) => words.filter((x) => x !== l && row(x, l) && x.x >= l.x + l.w - 2 && x.x - l.x - l.w < reach * l.h).sort((a, b) => a.x - b.x);
function beside(words, name, max) {
  for (const l of named(words, name)) { const n = right(words, l, 9).map((x) => whole(x.text, max)).find((x) => x != null); if (n != null) return n; }
  return null;
}
// «75% (97%)»: что действует и сколько всего. Числа проверяют друг друга: действует меньше, только когда упёрлось в предел.
function pair(line) {
  const text = digits(line.map((x) => x.text).join("")).replace(/[oоOО]\/[oоOО0]|[°º]\/[oоOО0]/g, "%").replace(/\s/g, ""), m = /(-?\d{1,3})%+[([{]?(-?\d{1,3})%/.exec(text) || /^(-?\d{1,3}?)(?:%|96)[([{](-?\d{1,3}?)(?:%|96)[)\]}]?$/.exec(text); // знак процента Windows иногда читает как 96
  if (!m) return null;
  const now = Number(m[1]), sum = Number(m[2]);
  return (now === sum ? now <= 90 : now < sum && now >= 75 && now <= 90) ? { sum } : null;
}
function resist(words, name) {
  for (const l of named(words, name)) {
    const line = right(words, l, 15), stop = line.findIndex((x) => HERO.some((n) => near(x.key, n))), r = pair(stop < 0 ? line : line.slice(0, stop));
    if (r) return r;
  }
  return null;
}
// Где что стоит на панели героя, в точках экрана высотой 1080. Панель прижата к левому краю и растёт вместе с высотой.
const LABELS = { здоровье: [107, 274], мана: [409, 274], дух: [559, 274], ловкость: [443, 160], интеллект: [448, 185], огонь: [134, 487], холод: [418, 487], молния: [140, 546], хаос: [413, 546] };
const LEVEL = { x: 68, y: 122, w: 206, h: 28 }; // строка «Уровень 67 Снайпер»
const PLACES = { str: [553, 136, 2000], dex: [553, 160, 2000], int: [549, 184, 2000], life: [108, 298, 30000], mana: [409, 298, 30000], spirit: [559, 298, 2000] }, BARS = { fire: [225, 320, 487], cold: [508, 604, 487], lightning: [225, 320, 546], chaos: [508, 604, 546] };
const SKIN = [["str", "сила"], ["dex", "ловкость"], ["int", "интеллект"]], BELOW = [["life", "здоровье", 30000], ["mana", "мана", 30000], ["spirit", "дух", 2000]], FOUR = [["fire", "огонь"], ["cold", "холод"], ["lightning", "молния"], ["chaos", "хаос"]];
// h: высота всего снимка. Подпись не прочиталась, а панель стоит как обычно: берём число с его места.
function readHero(lines, h) {
  const words = flat(lines), u = 1080 / h, at = (w, x, y, dx, dy) => Math.abs(w.cx * u - x) < dx && Math.abs(w.cy * u - y) < dy, out = {};
  const usual = Object.entries(LABELS).filter(([n, [x, y]]) => named(words, n).some((w) => at(w, x, y, 14, 9))).length >= 3;
  const spot = (k) => { const [x, y, max] = PLACES[k], got = usual ? words.filter((w) => at(w, x, y, 22, 9)).map((w) => whole(w.text, max)).filter((n) => n != null) : []; return got.length === 1 ? got[0] : null; };
  for (const [k, n] of SKIN) out[k] = beside(words, n, 2000) ?? spot(k);
  for (const [k, n, max] of BELOW) out[k] = under(words, n, max) ?? spot(k);
  for (const [k, n] of FOUR) { const [a, b, y] = BARS[k]; out[k] = (resist(words, n) ?? (usual ? pair(words.filter((w) => w.x * u > a && (w.x + w.w) * u < b && Math.abs(w.cy * u - y) < 12).sort((p, q) => p.x - q.x)) : null))?.sum ?? null; }
  const l = named(words, "уровень").find((x) => x.cy * u < 230 && x.cx * u < 200 && right(words, x, 3).length), line = l ? right(words, l, 12).filter((x) => x.cx * u < 275) : usual ? words.filter((w) => Math.abs(w.cy * u - 136) < 9 && w.x * u > 125 && w.cx * u < 265).sort((a, b) => a.x - b.x) : [], n = line.length ? whole(line[0].text, 100) : null;
  out.level = n || null;
  out.who = n ? line.slice(1, 4).map((x) => x.key).filter((x) => /^[а-яa-z]{4,}$/.test(x)).join(" ") : "";
  return out;
}
// Строки умений: { name, level }. Полоса ниже, с камнями, состоит из значков, её не прочитать.
function rowsOf(words) {
  return named(words, "уровень").map((l) => {
    const n = right(words, l, 4).map((x) => whole(x.text, 40)).find((x) => x != null) ?? whole(l.text.replace(/^.*[:.]/, ""), 40);
    const name = words.filter((x) => x !== l && row(x, l) && x.x + x.w <= l.x + 2 && l.x - x.x < 20 * l.h && /\p{L}{3}|^(из|на|в|с|и|к|по)$/u.test(x.key)).sort((a, b) => a.x - b.x).map((x) => x.key).join(" ");
    return name && n ? { name, level: n, at: l.x } : null;
  }).filter(Boolean);
}
// Из трёх чтений берём то, что повторилось.
const agreed = (list) => list.find((v, i) => v != null && v !== "" && list.indexOf(v) !== i) ?? null;
function hero(passes, h) {
  const all = passes.map((p) => readHero(p, h)), out = {};
  for (const k of Object.keys(all[0])) out[k] = agreed(all.map((r) => r[k]));
  return out;
}
// names: русские имена умений, { имя, как его пишет Path of Building }.
// strange: сколько на панели умений, которых у персонажа нет. Имя такого умения должно прочитаться буква в букву и дважды.
function skills(passes, names, all = []) {
  const list = names.map(([ru, en]) => [clean(ru), en]), find = (t) => { const hit = list.filter(([n]) => n === t); return (hit.length ? hit : list.filter(([n]) => n.length > 7 && near(t, n))); };
  const seen = passes.map((p) => new Map(rowsOf(flat(p)).map((r) => { const hit = [...new Set(find(r.name).map((x) => x[1]))]; return hit.length === 1 ? [hit[0], r.level] : [null, 0]; })));
  const foreign = new Set(all.map(clean).filter((n) => !list.some(([x]) => x === n))), rows = passes.map((p) => new Set(rowsOf(flat(p)).map((r) => r.name).filter((n) => foreign.has(n)))), twice = [...new Set(rows.flatMap((r) => [...r]))].filter((n) => rows.filter((r) => r.has(n)).length > 1);
  const out = [...new Set(seen.flatMap((m) => [...m.keys()]))].filter(Boolean).map((en) => ({ name: en, level: agreed(seen.map((m) => m.get(en) ?? null)) }));
  return Object.assign(out, { strange: twice.length });
}
module.exports = { near, LEVEL, panelOf, hero, skills, readHero };
