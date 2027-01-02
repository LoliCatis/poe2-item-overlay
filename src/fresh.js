"use strict";
// Прочитанное на экране игры поверх файла Path of Building: панель героя, панель умений и дерево талантов.
// Файл не меняем. Новый файл главнее: всё, что прочитано раньше него, больше не действует.
const { treeKey, activeTalents, cleanTalents } = require("./talents");
const plain = (x) => !!x && typeof x === "object" && !Array.isArray(x);
const num = (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : null);
const FIELDS = { level: [1, 100], str: [0, 2000], dex: [0, 2000], int: [0, 2000], life: [1, 30000], mana: [0, 30000], spirit: [0, 2000], fire: [-200, 300], cold: [-200, 300], lightning: [-200, 300], chaos: [-200, 300] };
const RESIST = ["fire", "cold", "lightning", "chaos"];
const MANY = (n, one, few, many) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many}`;

// Запись из sync.json: { hero, gone, lost, gems, treeAt, gemsAt }. Файл могли поправить руками.
function clean(raw) {
  const out = { hero: null, gone: {}, lost: {}, gems: {}, treeAt: 0, gemsAt: 0 };
  if (!plain(raw)) return out;
  if (plain(raw.hero) && Number.isFinite(raw.hero.at)) { out.hero = { at: raw.hero.at, key: String(raw.hero.key || "") }; for (const [k, [lo, hi]] of Object.entries(FIELDS)) out.hero[k] = num(raw.hero[k], lo, hi); }
  for (const [id, g] of Object.entries(plain(raw.gone) ? raw.gone : {}).slice(0, 300)) if (/^\d{1,6}$/.test(id) && plain(g) && typeof g.of === "string" && Number.isFinite(g.at)) out.gone[id] = { at: g.at, of: g.of };
  for (const [name, g] of Object.entries(plain(raw.gems) ? raw.gems : {}).slice(0, 60)) if (plain(g) && num(g.was, 0, 40) != null && num(g.level, 1, 40) != null && Number.isFinite(g.at)) out.gems[name] = { was: g.was, level: g.level, at: g.at };
  out.lost = cleanTalents(raw.lost);
  for (const k of ["treeAt", "gemsAt"]) if (Number.isFinite(raw[k])) out[k] = raw[k];
  return out;
}
const later = (o, time) => Object.fromEntries(Object.entries(o).filter(([, x]) => x.at > time));
// Файл сохранили позже, чем прочитали экран: он знает больше. null: убирать нечего.
function settleFile(scan, marks, time) {
  const next = { hero: scan.hero?.at > time ? scan.hero : null, gone: later(scan.gone, time), lost: later(scan.lost, time), gems: later(scan.gems, time), treeAt: scan.treeAt > time ? scan.treeAt : 0, gemsAt: scan.gemsAt > time ? scan.gemsAt : 0 };
  const left = Object.fromEntries(Object.entries(marks || {}).filter(([, m]) => !m.eye || m.at > time));
  return JSON.stringify([next, left]) === JSON.stringify([scan, marks || {}]) ? null : { scan: next, marks: left };
}
// Что из прочитанного ещё в силе.
const goneNow = (scan, talents) => { const key = talents && treeKey(talents); return Object.entries(scan.gone).filter(([id, g]) => g.of === key && talents.nodes.includes(+id)).map(([id]) => +id).sort((a, b) => a - b); };
const gemsNow = (scan, skills) => Object.fromEntries((skills || []).filter((s) => scan.gems[s.name]?.was === s.level).map((s) => [s.name, scan.gems[s.name].level]));
const withGems = (skills, levels) => skills.map((s) => (levels[s.name] ? { ...s, level: levels[s.name] } : s));

// --- Дерево ---
const takenNow = (talents, marks, scan) => { const gone = new Set(goneNow(scan, talents)); return [...talents.nodes.filter((id) => !gone.has(id)), ...activeTalents(marks, talents).map((t) => t.id)]; };
// read: ответ treeeye. Новый талант становится такой же отметкой, как «взял» рукой, снятый помним отдельно.
function putTree(read, { talents, marks = {}, scan, nodes, at }) {
  const of = treeKey(talents), learnt = { ...marks }, gone = { ...scan.gone }, lost = { ...scan.lost }, by = new Map(nodes.map((n) => [n.id, n]));
  for (const id of read.added) { if (talents.nodes.includes(id)) delete gone[id]; else if (lost[id]?.of === of) { learnt[id] = lost[id]; delete lost[id]; } else learnt[id] = { at, of, eye: true, ...(by.get(id)?.any ? { pick: 2, guess: true } : {}) }; }
  for (const id of read.removed) { if (talents.nodes.includes(id)) gone[id] = { at, of }; else { if (learnt[id] && !learnt[id].eye) lost[id] = { ...learnt[id], at }; delete learnt[id]; } }
  return { marks: learnt, scan: { ...scan, gone, lost, treeAt: at } };
}
// Отмена снимка дерева: отметки, которые игрок ставил сам, возвращаются.
const undoTree = (scan, marks) => ({ marks: { ...Object.fromEntries(Object.entries(marks || {}).filter(([, m]) => !m.eye)), ...scan.lost }, scan: { ...scan, gone: {}, lost: {}, treeAt: 0 } });
// Узел «+5 на выбор» на дереве одинаковый для всех трёх. Что выбрано, видно по числам с панели героя: разница с расчётом должна сойтись точно.
function settle(marks, active, hero, calc) {
  const open = active.filter((t) => marks[t.id]?.guess);
  if (!open.length || !hero || hero.at < Math.max(...open.map((t) => marks[t.id].at)) - 6e5 || ["str", "dex", "int"].some((k) => hero[k] == null || !Number.isFinite(calc[k]))) return null;
  const d = (k) => hero[k] - Math.round(calc[k]), n = { 1: d("str") / 5, 3: d("int") / 5 }, now = (p) => open.filter((t) => marks[t.id].pick === p).length;
  if (!Number.isInteger(n[1]) || !Number.isInteger(n[3]) || d("dex") !== -5 * (n[1] + n[3])) return null;
  const want = { 1: now(1) + n[1], 3: now(3) + n[3] };
  if (want[1] < 0 || want[3] < 0 || want[1] + want[3] > open.length) return null;
  const out = { ...marks };
  open.forEach((t, i) => { const { guess, ...m } = marks[t.id]; out[t.id] = { ...m, pick: i < want[1] ? 1 : i < want[1] + want[3] ? 3 : 2 }; });
  return out;
}

// --- Умения ---
const TOP = 21, JUMP = 2; // выше камня не бывает; больший рост за раз просим подтвердить
// sure: то, что в прошлый раз попросили подтвердить: { имя: уровень }.
// seen: уровни с панели вместе с прибавками. engine: какой уровень у камня свой и какой с прибавками. Разница и есть рост камня.
function putGems(seen, { skills, engine, scan, at, sure = {} }) {
  const gems = { ...scan.gems }, up = [], grown = [], ask = {}, low = [], unread = [], twice = new Set(skills.filter((s, i) => skills.findIndex((x) => x.name === s.name) !== i).map((s) => s.name));
  let same = 0;
  for (const s of seen) {
    const file = skills.find((x) => x.name === s.name), e = engine.find((x) => x.name === s.name);
    if (!file || !e || twice.has(s.name)) continue;
    if (s.level == null) { unread.push(s.name); continue; }
    const level = e.own + s.level - e.full;
    if (level === e.own) { same++; continue; }
    // Камень сам уровень не теряет: значит, в расчёте не те вещи.
    if (level < file.level || level > TOP) { low.push(s.name); continue; }
    grown.push({ name: s.name, level, seen: s.level, by: level - e.own, file: file.level });
  }
  // Все умения сразу стали выше на одно и то же: чаще всего это новая вещь, а не камни.
  const item = grown.length > 1 && !same && grown.every((g) => g.by === grown[0].by);
  for (const g of grown) {
    if ((g.by > JUMP || (item && g.by > 0)) && sure[g.name] !== g.seen) { ask[g.name] = g.seen; continue; }
    if (g.level === g.file) delete gems[g.name]; else gems[g.name] = { was: g.file, level: g.level, at };
    up.push({ name: g.name, level: g.seen });
  }
  return { scan: { ...scan, gems, gemsAt: at }, up, low, unread, same, ask, item };
}

// --- Герой ---
// Минус Windows иногда теряет. В расчёте сопротивление ниже нуля, а прочитано столько же выше: этому числу не верим.
function heroOf(read, calc, at, key) {
  const out = { at, key }, lost = [];
  for (const [k, [lo, hi]] of Object.entries(FIELDS)) { out[k] = num(read[k], lo, hi); if (out[k] == null) lost.push(k); }
  for (const k of RESIST) if (out[k] > 0 && calc && calc[k] < 0) { out[k] = null; lost.push(k); }
  return { hero: out, lost };
}
module.exports = { clean, goneNow, gemsNow, withGems, settleFile, undoTree, takenNow, putTree, settle, putGems, heroOf, RESIST, MANY };
