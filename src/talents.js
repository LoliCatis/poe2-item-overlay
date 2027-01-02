"use strict";
// План прокачки для окна и отметки «взял». Таланты, взятые после импорта, файл не знает, поэтому их отмечает сам игрок.
const { passive: name, stats } = require("./passives");
const { condition } = require("./tree");
const { ROUTES, shaky } = require("./route");

const ATTRIBUTES = { 1: "Сила", 2: "Ловкость", 3: "Интеллект" };
const plain = (x) => !!x && typeof x === "object" && !Array.isArray(x);
// Отпечаток дерева из файла. Новый импорт с другим деревом знает всё сам: прежним отметкам больше не верим,
// иначе талант, от которого игрок отказался, считался бы вечно, а взятый считался бы дважды.
const treeKey = (talents) => { let h = 5381; for (const id of [...(talents?.nodes || [])].sort((a, b) => a - b)) h = ((h * 33) ^ id) >>> 0; return `${talents?.tree || ""}:${(talents?.nodes || []).length}:${h}`; };
// Отметки из файла: { узел: { at, of, pick, eye, guess } }. eye: увидели на снимке дерева, guess: какую характеристику выбрали, ещё не знаем.
function cleanTalents(raw) {
  const out = {};
  for (const [id, m] of Object.entries(plain(raw) ? raw : {}).slice(-300)) {
    if (!/^\d{1,6}$/.test(id) || !plain(m) || typeof m.of !== "string" || !Number.isFinite(m.at)) continue;
    out[id] = { at: m.at, of: m.of, ...(ATTRIBUTES[m.pick] ? { pick: m.pick } : {}), ...(m.eye === true ? { eye: true } : {}), ...(m.guess === true ? { guess: true } : {}) };
  }
  return out;
}
// Какие отметки ещё в силе, по порядку: сначала взятые раньше.
function activeTalents(marks, talents) {
  if (!talents) return [];
  const key = treeKey(talents);
  return Object.entries(marks || {}).filter(([id, m]) => m.of === key && !talents.nodes.includes(+id)).sort((a, b) => a[1].at - b[1].at || a[0] - b[0]).map(([id, m]) => ({ id: +id, ...(m.pick ? { pick: m.pick } : {}) }));
}
const ratio = (a, b) => ((1 + (a || 0) / 100) / (1 + (b || 0) / 100) - 1) * 100;
const NONE = { damage: 0, hit: 0, boss: 0, hitBoss: 0, life: 0 };
const each = (f) => Object.fromEntries(Object.keys(NONE).map((k) => [k, f(k)]));
// Мелкий узел зовём по тому, что он даёт: его имя в игре одно на сотни узлов.
const small = (n) => n.type !== "Notable" && n.type !== "Keystone";
function about(n) {
  const lines = n.any ? ["+5 к силе, ловкости или интеллекту на выбор"] : n.type === "Socket" ? ["Место под самоцвет"] : stats(n.text || []);
  return { id: n.id, name: n.any ? "Характеристика" : n.type === "Socket" ? "Гнездо самоцвета" : name(n), small: small(n), any: !!n.any, stats: lines, when: !n.any && shaky(n) ? condition(n) : "", odd: !!n.odd };
}

// found: ответ поиска, chart: дерево вокруг, marks: отметки в силе, reached: какие из них движок смог поставить.
function planView({ way, found, old, chart, marks = [], reached = null, busy = false, progress = null, id = 0, guided = false }) {
  const ways = Object.entries(ROUTES).filter(([, w]) => guided || !w.order).map(([id, w]) => ({ id, name: w.name })), taken = new Set(marks.map((m) => m.id));
  const nodes = chart || old?.chart;
  const mine = marks.map((m) => { const n = nodes?.get(m.id); return { id: m.id, name: n ? about(n).name : `Талант ${m.id}`, pick: ATTRIBUTES[m.pick] || "", lost: !!reached && !reached.includes(m.id) }; });
  const out = { way, ways, busy, progress, marks: mine, chart: id, ready: false, steps: [] };
  if (found?.error) return { ...out, error: found.error };
  const fresh = !!found && !!chart, base = fresh ? found.steps : old?.steps;
  if (!base || !nodes) return out;
  // Пока считается новый план, показываем остаток прежнего: следующий шаг нужен сразу, как взял этот.
  let was = NONE, sum = NONE;
  const steps = base.filter((s) => nodes.has(s.id)).map((s) => {
    const add = each((k) => (s[k] == null ? null : ratio(s[k], was[k])));
    was = s;
    if (!fresh && taken.has(s.id)) return null;
    sum = each((k) => (add[k] == null ? null : ((1 + sum[k] / 100) * (1 + add[k] / 100) - 1) * 100));
    return { ...about(nodes.get(s.id)), sum, add };
  }).filter(Boolean);
  // Узел без заметной пользы нужен ради того, что за ним: называем, куда идём.
  steps.forEach((s, i) => { if (!gives(s.add)) s.goal = steps.slice(i + 1).find((x) => gives(x.add))?.name || ""; });
  return { ...out, ready: true, old: !fresh, steps };
}
const gives = (e) => [e.damage, e.boss, e.life].some((n) => Math.abs(n || 0) >= 0.5);

// Рисунок дерева: только то, что рядом с планом. Отдаём по запросу, а не дважды в секунду вместе с персонажем.
function drawing(chart, gains) {
  const nodes = [...chart.values()].filter((n) => !n.half || n.taken);
  const near = new Set(nodes.filter((n) => n.taken && !n.half).flatMap((n) => n.links.map((l) => l.id)));
  const at = new Map(nodes.map((n, i) => [n.id, i])), lines = [];
  for (const n of nodes) for (const m of n.links) if (n.id < m.id && at.has(m.id)) {
    const arc = n.ring && n.ring === m.ring && n.cx === m.cx && n.cy === m.cy ? { r: Math.round(Math.hypot(n.x - n.cx, n.y - n.cy)), turn: (n.x - n.cx) * (m.y - n.cy) - (n.y - n.cy) * (m.x - n.cx) > 0 ? 1 : 0 } : null;
    lines.push([at.get(n.id), at.get(m.id), arc ? arc.r : 0, arc ? arc.turn : 0]);
  }
  return { lines, nodes: nodes.map((n) => { const g = gains?.get(n.id); return { ...about(n), x: n.x, y: n.y, type: n.type, taken: !!n.taken, next: !n.taken && near.has(n.id) && n.type !== "Keystone", ...(g?.e ? { alone: g.e } : {}) }; }) };
}
module.exports = { ATTRIBUTES, cleanTalents, activeTalents, treeKey, planView, drawing };
