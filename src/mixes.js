"use strict";
// Свои цели игрока: несколько наборов ползунков от 0 до 100, у каждого имя. Один из них действует.
// Расчёт знает только веса 0–3 (aims.js), поэтому действующий набор переводим в них, а сами ползунки храним как есть.
const aims = require("./aims");
const LIMIT = 6, NAME = 30, TOP = 100;
const plain = (x) => !!x && typeof x === "object" && !Array.isArray(x);
const named = (s, fallback) => (typeof s === "string" && s.trim().slice(0, NAME)) || fallback;
const weights = (raw) => Object.fromEntries(aims.AXES.map(({ id }) => [id, Number.isFinite(raw?.[id]) ? Math.max(0, Math.min(TOP, Math.round(raw[id]))) : 0]));
const fromCustom = (custom) => weights(Object.fromEntries(Object.entries(custom || {}).map(([id, v]) => [id, (v / aims.MOST) * TOP])));
const toCustom = (w) => aims.cleanCustom(Object.fromEntries(aims.AXES.map(({ id }) => [id, ((w[id] || 0) / TOP) * aims.MOST])));
const nextId = (list) => `m${Math.max(0, ...list.map((m) => Number(m.id.slice(1)))) + 1}`;

function cleanList(raw) {
  const out = [];
  for (const m of Array.isArray(raw) ? raw : []) if (plain(m) && /^m\d+$/.test(m.id) && !out.some((x) => x.id === m.id) && out.length < LIMIT) out.push({ id: m.id, name: named(m.name, "Моя цель"), w: weights(m.w) });
  return out;
}
// p: уже вычищенный профиль, raw: что лежало в файле. До 0.40 своя цель была одна у каждого билда: каждая разная становится отдельным набором.
function apply(p, raw) {
  const list = cleanList(raw?.mixes), kept = { ...p.kept };
  let mixId = raw?.mixId;
  if (!list.length) {
    list.push({ id: "m1", name: "Моя цель", w: fromCustom(p.custom) });
    mixId = "m1";
    for (const [id, x] of Object.entries(kept)) {
      if (x.aim !== "custom") continue;
      const w = fromCustom(x.custom);
      let m = list.find((y) => JSON.stringify(y.w) === JSON.stringify(w));
      if (!m && list.length < LIMIT) list.push(m = { id: nextId(list), name: `Моя цель ${list.length + 1}`, w });
      if (m) kept[id] = { ...x, mixId: m.id };
    }
  }
  const at = list.find((m) => m.id === mixId) || list[0];
  // Отложенные билды держатся за свой набор: его могли подвинуть, пока они лежали.
  for (const [id, x] of Object.entries(kept)) { const m = list.find((y) => y.id === x.mixId); if (m) kept[id] = { ...x, custom: toCustom(m.w) }; }
  return { ...p, kept, mixes: list, mixId: at.id, custom: toCustom(at.w) };
}
// Одно действие с наборами. Ответ это часть профиля, null: менять нечего. Тронул набор, значит по нему и считаем.
function change(p, op) {
  const at = p.mixes.find((m) => m.id === (op?.id ?? p.mixId)), on = (mixes, mixId) => ({ mixes, mixId, aim: "custom" });
  if (!plain(op) || !at) return null;
  if (op.add) return p.mixes.length >= LIMIT ? null : ((id) => on([...p.mixes, { id, name: named(op.name, `Моя цель ${p.mixes.length + 1}`), w: { ...at.w } }], id))(nextId(p.mixes));
  if (op.remove) { const rest = p.mixes.filter((m) => m !== at); return rest.length ? on(rest, at.id === p.mixId ? rest[0].id : p.mixId) : null; }
  const next = { ...at, name: named(op.name, at.name), w: plain(op.w) ? weights({ ...at.w, ...op.w }) : at.w };
  return on(p.mixes.map((m) => (m === at ? next : m)), at.id);
}
// Ни урона, ни защиты: мерить такую цель нечем, расчёт взял бы начальную.
const empty = (w) => !["damage", "boss", "life", "hits", "pool", "resist"].some((k) => w[k] > 0);
module.exports = { LIMIT, NAME, apply, change, empty, toCustom, fromCustom };
