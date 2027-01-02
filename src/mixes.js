"use strict";
// Свои цели игрока: несколько наборов ползунков от 0 до 100, у каждого имя. Один из них действует.
// Расчёт знает только веса 0–3 (aims.js), поэтому действующий набор переводим в них, а сами ползунки храним как есть.
const aims = require("./aims");
const LIMIT = 6, MAX = 30, NAME = 30, TOP = 100; // LIMIT: сколько наборов игрок заводит сам. Цели его билдов сохраняем и сверх того.
const plain = (x) => !!x && typeof x === "object" && !Array.isArray(x);
const named = (s, fallback) => (typeof s === "string" && s.trim().slice(0, NAME)) || fallback;
const weights = (raw) => Object.fromEntries(aims.AXES.map(({ id }) => [id, Number.isFinite(raw?.[id]) ? Math.max(0, Math.min(TOP, Math.round(raw[id]))) : 0]));
// Урон по обычным и по боссу почти одно число, живучесть и сильный удар тоже. Как не посчитать их дважды, знает aims.js.
const fromCustom = (custom) => weights(aims.toMix(custom));
const toCustom = (w) => aims.fromMix(w);
// Номер удалённого набора не отдаём новому, пока на него ссылается отложенный билд.
const nextId = (list, kept) => `m${Math.max(0, ...[...list.map((m) => m.id), ...Object.values(kept || {}).map((x) => x.mixId)].filter((id) => /^m\d+$/.test(id)).map((id) => Number(id.slice(1)))) + 1}`;

function cleanList(raw) {
  const out = [];
  for (const m of Array.isArray(raw) ? raw : []) if (plain(m) && /^m\d+$/.test(m.id) && !out.some((x) => x.id === m.id) && out.length < MAX) out.push({ id: m.id, name: named(m.name, "Моя цель"), w: weights(m.w) });
  return out;
}
// Набор с такими же ползунками, а если его нет, новый.
function own(list, kept, custom) {
  const w = fromCustom(custom), same = list.find((m) => JSON.stringify(m.w) === JSON.stringify(w));
  if (same || list.length >= MAX) return same || list[0];
  const m = { id: nextId(list, kept), name: `Моя цель ${list.length + 1}`, w };
  list.push(m);
  return m;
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
      kept[id] = { ...x, mixId: own(list, kept, x.custom).id };
    }
  }
  // Открыли билд, набор которого удалили: его цель возвращаем отдельным набором, а не подменяем чужой.
  const at = list.find((m) => m.id === mixId) || (p.aim === "custom" && own(list, kept, p.custom)) || list[0];
  // Отложенные билды держатся за свой набор: его могли подвинуть, пока они лежали.
  for (const [id, x] of Object.entries(kept)) { const m = list.find((y) => y.id === x.mixId); if (m) kept[id] = { ...x, custom: toCustom(m.w) }; }
  return { ...p, kept, mixes: list, mixId: at.id, custom: toCustom(at.w) };
}
// Одно действие с наборами. Ответ это часть профиля, null: менять нечего. Тронул набор, значит по нему и считаем.
function change(p, op) {
  const at = p.mixes.find((m) => m.id === (op?.id ?? p.mixId)), on = (mixes, mixId) => ({ mixes, mixId, aim: "custom" });
  if (!plain(op) || !at) return null;
  if (op.add) return p.mixes.length >= LIMIT ? null : ((id) => on([...p.mixes, { id, name: named(op.name, `Моя цель ${p.mixes.length + 1}`), w: { ...at.w } }], id))(nextId(p.mixes, p.kept));
  if (op.remove) { const rest = p.mixes.filter((m) => m !== at); return rest.length ? on(rest, at.id === p.mixId ? rest[0].id : p.mixId) : null; }
  const next = { ...at, name: named(op.name, at.name), w: plain(op.w) ? weights({ ...at.w, ...op.w }) : at.w };
  return on(p.mixes.map((m) => (m === at ? next : m)), at.id);
}
// Ни урона, ни защиты: мерить такую цель нечем, расчёт взял бы начальную.
const empty = (w) => !["damage", "boss", "life", "hits", "pool", "resist"].some((k) => w[k] > 0);
module.exports = { LIMIT, NAME, apply, change, empty, toCustom, fromCustom };
