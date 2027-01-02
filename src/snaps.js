"use strict";
// Снимок сборки: всё, что было надето, и числа расчёта на тот день. Потом сравниваем с нынешним.
const { sameItem } = require("./judge");
const { PLACES, PAIR } = require("./wear");
const LIMIT = 8, NAME = 40;
const WORN = new Set(Object.entries(PLACES).filter(([slot]) => !["life_flask", "mana_flask", "charm", "jewel"].includes(slot)).flatMap(([, p]) => p)); // только это движок умеет переодеть обратно
const plain = (x) => !!x && typeof x === "object" && !Array.isArray(x);
const good = (i) => plain(i) && typeof i.slot === "string" && typeof i.name === "string" && typeof i.place === "string" && Array.isArray(i.mods) && Array.isArray(i.unknown) && plain(i.props) && plain(i.requires);

function clean(raw) {
  const out = {};
  for (const [who, list] of Object.entries(plain(raw?.of) ? raw.of : {})) {
    const ok = (Array.isArray(list) ? list : []).filter((s) => plain(s) && Number.isInteger(s.id) && Number.isFinite(s.at) && Array.isArray(s.items)).map((s) => ({ id: s.id, at: s.at, name: typeof s.name === "string" ? s.name.slice(0, NAME) : "", level: Number.isInteger(s.level) ? s.level : null, skill: typeof s.skill === "string" ? s.skill : "", stage: typeof s.stage === "string" ? s.stage : "", numbers: plain(s.numbers) ? s.numbers : null, items: s.items.filter(good) })).filter((s) => s.items.length);
    if (ok.length) out[who] = ok.slice(-LIMIT);
  }
  return out;
}
// Место кончилось: новый снимок не берём, а старый сам не стираем. Решает игрок.
function add(list, { items, numbers = null, level = null, skill = "", stage = "", name = "" }, now = Date.now()) {
  if (list.length >= LIMIT || !items.length) return null;
  return [...list, { id: Math.max(now, ...list.map((s) => s.id + 1)), at: now, name: name.trim().slice(0, NAME), level, skill, stage, numbers, items }];
}
const same = (a, b) => sameItem(a, b) && (a.props?.quality || 0) === (b.props?.quality || 0);
// Что с тех пор сменилось: [{ place, slot, was, now }]. Кольца, которые просто поменяли руки, переменой не считаем.
// back: что вернуть на какое место, чтобы получить прежнюю сборку.
function compare(old, worn) {
  const left = [], rest = [...worn];
  for (const i of old) {
    const k = [rest.findIndex((w) => w.place === i.place && same(w, i)), rest.findIndex((w) => w.slot === i.slot && same(w, i))].find((n) => n >= 0);
    if (k === undefined) left.push(i); else rest.splice(k, 1);
  }
  const rows = left.map((was) => {
    const k = [(w) => w.place === was.place, (w) => w.place === PAIR[was.place], (w) => w.slot === was.slot].map((f) => rest.findIndex(f)).find((n) => n >= 0), now = k === undefined ? null : rest.splice(k, 1)[0];
    return { place: now?.place || was.place, slot: was.slot, was, now };
  });
  rows.push(...rest.map((now) => ({ place: now.place, slot: now.slot, was: null, now })));
  const back = Object.fromEntries(rows.filter((r) => r.was && WORN.has(r.place)).map((r) => [r.place, r.was]));
  return { rows: rows.map((r) => ({ ...r, counted: !!back[r.place] && back[r.place] === r.was })), back };
}
const pct = (a, b) => (b > 0 && Number.isFinite(a) ? (a / b - 1) * 100 : null);
// Движок примерял прежнюю сборку на нынешнего персонажа, а показать надо наоборот: было тогда, стало сейчас.
function turned(e) {
  const flip = (x) => ({ was: x.now, now: x.was, damage: pct(x.was.damage, x.now.damage) || 0, boss: pct(x.was.boss, x.now.boss), hit: pct(x.was.hit, x.now.hit), life: pct(x.was.endure, x.now.endure) || 0, broken: [], warn: [], speed: -(x.speed || 0) });
  return { ...flip(e), later: e.later ? flip(e.later) : null };
}
// Весь путь с того дня, вместе с деревом, уровнем и камнями. Числа разных этапов и умений между собой не сравнить.
function journey(s, now, { skill, stage }) {
  return s.numbers && now && s.skill === skill && s.stage === stage ? { damage: pct(now.damage, s.numbers.damage), boss: pct(now.boss, s.numbers.boss), life: pct(now.endure, s.numbers.endure) } : null;
}
module.exports = { LIMIT, NAME, clean, add, compare, turned, journey };
