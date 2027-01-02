"use strict";
// Список на экране: какие строки это товары обмена и сколько они стоят. Только счёт, картинку читает ocr-worker.js.
// Главное правило: лучше «?» или ничего, чем цена не той вещи.
const DATA = require("./data/market.json"), THINGS = require("./data/loot.json").things;
const { say } = require("./market");
const { RUMOURS } = require("./rumours");

// --- Буквы ---
// Windows путает одинаковые на вид буквы двух алфавитов. В русской строке все латинские двойники это русские буквы.
const TWINS = { a: "а", b: "в", c: "с", e: "е", h: "н", k: "к", m: "м", o: "о", p: "р", t: "т", x: "х", y: "у" };
const CYR = /[а-я]/, LAT = /[a-z]/;
function fold(text) {
  let s = String(text).normalize("NFC").toLowerCase().replace(/ё/g, "е").replace(/>[кk]/g, "ж").replace(/[’‘`´]/g, "'");
  if (CYR.test(s)) s = s.replace(/[abcehkmoptxy]/g, (c) => TWINS[c]);
  return s;
}
const letters = (s) => s.replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const clean = (s) => letters(fold(s).normalize("NFD").replace(/(?<=[a-z])\p{M}+/gu, "").normalize("NFC"));

// --- Строки ---
// Windows склеивает в одну строку соседние столбцы. Режем там, где промежуток шире буквы.
function pieces(words) {
  const out = [];
  let run = [];
  for (const w of [...words].sort((a, b) => a.x - b.x)) {
    const last = run.at(-1);
    if (last && w.x - (last.x + last.w) > 1.1 * Math.max(last.h, w.h)) { out.push(run); run = []; }
    run.push(w);
  }
  if (run.length) out.push(run);
  return out.map((list, i) => {
    const x = Math.min(...list.map((w) => w.x)), y = Math.min(...list.map((w) => w.y)), left = out[i - 1]?.at(-1);
    return { text: list.map((w) => w.text).join(" "), x, y, w: Math.max(...list.map((w) => w.x + w.w)) - x, h: Math.max(...list.map((w) => w.y + w.h)) - y, close: !!left && x - (left.x + left.w) < 2.5 * list[0].h };
  });
}

// --- Сколько штук и какой уровень ---
const LOOKS = { l: "1", i: "1", "|": "1", o: "0", "о": "0", "з": "3" };
const count = (s) => { const t = [...s].map((c) => LOOKS[c] ?? c).join(""); return /^[1-9]\d{0,3}$/.test(t) ? Number(t) : null; };
const DIG = "[\\dli|oоз]{1,4}", HEAD = new RegExp(`^\\W*(${DIG})\\s*[xх×](?!\\d)\\s*`), BRACKET = new RegExp(`\\s*[(\\[{]\\s*(${DIG})\\s*[)\\]}]\\s*$`), TAIL = new RegExp(`\\s+[xх×]\\s?(${DIG})\\s*$`);
const LEVEL = /\s*[(\[{]?\s*(?:(?:уровень|уровня|ур\.?|level|lvl)\s*([^\s)\]}]+)|(\d+)\s+уровня)\s*[)\]}]?\s*$/;
// Текст строки: { name, n, level, led }. led: название начинается сразу после числа, значит его начало на месте. n: null, если число рядом есть, но прочитано ненадёжно. level: undefined нет, null не прочитан.
function parse(text) {
  let s = fold(text), n = 1, m;
  const take = (x, raw) => { n = count(raw); s = x; }, led = HEAD.test(s);
  if ((m = HEAD.exec(s))) take(s.slice(m[0].length), m[1]);
  else if ((m = BRACKET.exec(s)) || (m = TAIL.exec(s))) take(s.slice(0, m.index), m[1]);
  let level;
  if ((m = LEVEL.exec(s))) { const t = m[1] ?? m[2]; level = /^\d{1,2}$/.test(t) ? Number(t) : null; s = s.slice(0, m.index); }
  return { name: clean(s), n, level, led };
}

// --- Названия ---
// Названия с уровнем храним без него: уровень читается отдельно и только точно.
const LEVELLED = /\s*\((?:level|уровень) (\d+)\)$/i;
const NAMES = new Map(); // чистое имя → { en, ru, levels }
function know(name, en, ru) {
  const m = LEVELLED.exec(name), k = clean(m ? name.slice(0, m.index) : name);
  if (!k) return;
  const was = NAMES.get(k), base = m ? en.replace(LEVELLED, "") : en, shown = m ? ru.replace(LEVELLED, "") : ru;
  if (!was) NAMES.set(k, { key: k, en: base, ru: shown, levels: m ? new Map([[Number(m[1]), en]]) : null });
  else if (m && was.en === base) (was.levels ||= new Map()).set(Number(m[1]), en);
  else if (was.en !== base) was.twin = true; // два разных товара с одним именем: не угадываем
}
const ruOf = (en) => DATA.names[en] || THINGS[en]?.[0] || en;
for (const en of new Set([...Object.values(DATA.goods), ...Object.keys(THINGS)])) { know(en, en, ruOf(en)); if (ruOf(en) !== en) know(ruOf(en), en, ruOf(en)); }
// Уровень есть и у тех, чьё русское имя с уровнем в данных неполное: собираем по английскому.
for (const v of NAMES.values()) if (v.levels) { const full = NAMES.get(clean(v.en)); for (const [l, en] of full?.levels || []) v.levels.set(l, en); }
// Если от названия отрезать начало, может выйти другой товар: «Сфера превращения» и «Совершенная сфера превращения».
const ENDINGS = new Set();
for (const k of NAMES.keys()) { const w = k.split(" "); for (let i = 1; i < w.length; i++) { const end = w.slice(i).join(" "); if (NAMES.has(end)) ENDINGS.add(end); } }

// Сколько букв надо поправить. Дальше предела не считаем.
function distance(a, b, limit) {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (cur[j] < best) best = cur[j]; }
    if (best > limit) return limit + 1;
    prev = cur;
  }
  return prev[b.length];
}
// Ближайшее имя, если оно одно. Две буквы прощаем только длинному, и следующий похожий должен быть заметно дальше.
function nearest(name, map) {
  const limit = name.length >= 16 ? 2 : name.length >= 8 ? 1 : 0;
  if (!limit) return null;
  let best = null, d = limit + 1, other = limit + 3;
  for (const [k, v] of map) {
    const x = distance(name, k, limit + 1);
    if (x > limit + 1) continue;
    if (x < d) { if (best && best.en !== v.en) other = d; d = x; best = v; } else if (best?.en !== v.en && x < other) other = x;
  }
  return d <= limit && other > d + 1 ? best : null;
}
const seen = new Map(); // одни и те же надписи читаем много раз
function find(name) {
  if (!seen.has(name)) {
    if (seen.size > 5000) seen.clear();
    const exact = NAMES.get(name);
    seen.set(name, exact ? { v: exact, exact: true } : { v: nearest(name, NAMES), exact: false });
  }
  const r = seen.get(name);
  return r.v && !r.v.twin ? r : null;
}
// Слева от названия бывают значки, которые Windows принимает за буквы. Убираем их по одному, начало самого названия не трогаем.
function look(piece) {
  const p = parse(piece.text);
  if (p.name.length < 4) return null;
  let r = find(p.name), name = p.name, cut = false;
  while (!r) {
    const m = /^(\S{1,2}|\S*\d\S*) (.+)$/.exec(name);
    if (!m) break;
    const again = /^(\d+)\s?[xх] (.+)$/.exec(name);
    if (again) { name = again[2]; p.n = Number(again[1]); } else name = m[2];
    cut = true;
    r = find(name);
  }
  if (!r) return null;
  const v = r.v;
  // Начало могло пропасть, а с ним и слово «совершенная». Вплотную слева что-то стоит: возможно, это оно.
  if ((cut || (piece.close && !p.led)) && ENDINGS.has(v.key)) return { ...piece, v, n: p.n, unsure: "name" };
  if (!v.levels) return p.level === undefined ? { ...piece, v, en: v.en, n: p.n, exact: r.exact } : null;
  const en = p.level && v.levels.get(p.level);
  return en ? { ...piece, v, en, level: p.level, n: p.n, exact: r.exact } : { ...piece, v, n: p.n, unsure: "level" };
}

// Два чтения одного кадра сводим по месту. Разошлись в названии или уровне: «?». Разошлись в числе: цена только за штуку.
const same = (a, b) => Math.abs(a.y + a.h / 2 - b.y - b.h / 2) < 0.6 * Math.max(a.h, b.h) && a.x < b.x + b.w && b.x < a.x + a.w;
function merge(reads) {
  const out = [];
  for (const r of reads.flat()) {
    const i = out.findIndex((o) => same(o, r)), o = out[i];
    if (!o) { out.push(r); continue; }
    if (o.unsure && !r.unsure && o.v === r.v) out[i] = { ...r, n: o.n === r.n ? r.n : null };
    else if (r.unsure && !o.unsure && o.v === r.v) { if (o.n !== r.n) o.n = null; }
    else if (o.unsure || r.unsure || o.en !== r.en) {
      // Один раз прочитано буква в букву, другой с поправкой: верим точному. Иначе не верим никому.
      if (!o.unsure && !r.unsure && o.exact !== r.exact && !ENDINGS.has((o.exact ? o : r).v.key)) out[i] = o.exact ? o : r;
      else out[i] = { ...o, en: undefined, unsure: o.unsure || r.unsure || "name" };
    } else out[i] = { ...o, n: o.n === r.n ? o.n : null, exact: o.exact || r.exact };
  }
  return out.sort((a, b) => a.y - b.y || a.x - b.x);
}

const ISLANDS = new Map(RUMOURS.flatMap((r) => [[clean(r.ru), { en: r.ru, r }], ...(r.en ? [[clean(r.en), { en: r.ru, r }]] : [])]));
function rumour(piece) { const k = clean(piece.text), v = ISLANDS.get(k) || nearest(k, ISLANDS); return v ? { ...piece, rumour: v.r } : null; }

const TITLE = /остров|неизведанн|island rumours|uncharted/;
// passes: строки двух чтений, строка это список слов { text, x, y, w, h }. priceOf и rates из market.js.
function priceList(passes, { priceOf, rates }) {
  const read = passes.map((lines) => lines.flatMap(pieces)), rows = merge(read.map((list) => list.map(look).filter(Boolean)));
  let best = null;
  const list = rows.map((r) => {
    const box = { x: r.x, y: r.y, w: r.w, h: r.h }, name = r.v.ru + (r.level ? `, ур. ${r.level}` : "");
    if (r.unsure) return { ...box, kind: "unsure", name, text: "?", sub: r.unsure === "level" ? "уровень не прочитал" : "название не прочитал" };
    const p = priceOf(r.en);
    if (!p) return THINGS[r.en] || r.level ? { ...box, kind: "none", name, text: "нет цены", sub: "" } : null;
    const all = r.n > 1 ? r.n : 1, row = { ...box, kind: "price", name, n: r.n, div: p.div * all, text: say(p.div * all, rates), rough: p.few || p.old,
      sub: [r.n > 1 ? `${r.n} шт. по ${say(p.div, rates)}` : r.n == null ? "за 1 шт., число не прочитал" : "", r.exact ? "" : `прочитал как «${name}»`, p.old ? "цена старая" : p.few ? "сделок мало" : ""].filter(Boolean).join(", ") };
    if (!p.old && (!best || row.div > best.div)) best = row;
    return row;
  }).filter(Boolean);
  if (best && list.filter((x) => x.kind === "price").length > 1) best.best = true;
  // Слухи это обычные слова, поэтому ищем их, только когда на экране есть сам заголовок.
  const islands = read.some((l) => l.some((p) => TITLE.test(clean(p.text)))) ? read.flatMap((l) => l.map(rumour).filter(Boolean)) : [];
  for (const r of islands) {
    if (list.some((x) => same(x, r))) continue;
    list.push({ x: r.x, y: r.y, w: r.w, h: r.h, kind: "rumour", name: r.rumour.ru, text: r.rumour.island || "остров неясен", sub: r.rumour.split ? "источники расходятся" : r.rumour.what });
  }
  return list.sort((a, b) => a.y - b.y || a.x - b.x);
}
module.exports = { priceList, parse, look, find, pieces, merge, clean, NAMES, ENDINGS };
