"use strict";
// План прокачки: какие таланты брать следующими и в каком порядке.
// Польза каждого таланта по отдельности даёт черновик, а лучшие наборы целиком и порядок внутри них считает движок.
const { condition } = require("./tree");
const { ORDER } = require("./farmer");

const STEPS = 8; // на столько очков вперёд
const WIDE = 48, LEGS = 90, FINALS = 14; // сколько незаконченных путей держим, сколько продолжений пробуем, сколько наборов считаем точно
const WORTH = 0.1; // ради меньшей прибавки крюк не делаем
// Направление целиком решает, что искать: вторая цифра нужна, чтобы из равных путей взять полезный и в другом.
const ROUTES = { damage: { name: "Урон", damage: 1, life: 0.15 }, life: { name: "Живучесть", damage: 0.15, life: 1 }, even: { name: "Баланс", damage: 1, life: 1 },
  farmer: { name: "По гайду Farmer", damage: 1, life: 1, order: ORDER } }; // порядок задан, искать нечего

// Прибавки складываем логарифмами: так +10% и +10% дают +21%, как и в игре. Берём худшую из четырёх прибавок урона:
// обычный враг и главный босс, со всеми эффектами и без временных эффектов. Иначе план мог бы помочь только против одного врага.
const log = (n) => Math.log(Math.max(0.01, 1 + (n || 0) / 100)) * 100;
const least = (e) => Math.min(...[e.damage, e.hit, e.boss, e.hitBoss].filter((n) => n != null), Infinity);
const both = (e) => ({ d: log(Number.isFinite(least(e)) ? least(e) : 0), l: log(e.life) });
// В балансе важно, чтобы росло и то и другое: меньшая из двух прибавок стоит вдвое дороже большей.
function score({ d, l }, way) {
  const w = ROUTES[way];
  return way === "even" ? d + l + Math.min(d, l) : d * w.damage + l * w.life;
}
// Бить врагов всё равно придётся, а вот «если по тебе давно не попадали» или «пока полное здоровье» держится не всегда:
// такую пользу ценим чуть ниже, чтобы из равных талантов в план шёл безусловный.
const shaky = (n) => !!condition(n) && !/if you('|’)?(ve| have) hit an enemy recently/i.test((n.text || []).join("\n"));
const SHAKY = 0.85;
const kin = (n) => (n.any || n.type === "Socket" ? "" : JSON.stringify(n.text || []));

// nodes: кусок дерева от движка. Ходим только по свободным узлам, ключевые таланты меняют правила и в план не входят.
function chart(nodes) {
  const all = new Map(nodes.map((n) => [n.id, { ...n, links: [] }]));
  for (const n of nodes) for (const id of n.links) if (all.has(id)) { const a = all.get(n.id), b = all.get(id); if (!a.links.includes(b)) a.links.push(b); if (!b.links.includes(a)) b.links.push(a); }
  const free = (n) => !n.taken && n.type !== "Keystone";
  return { all, free, roots: [...all.values()].filter((n) => n.taken && !n.half) };
}
// Самый полезный из кратчайших путей от набора до каждого узла не дальше left шагов.
function reach(map, set, left, worth) {
  const far = new Map(), out = [];
  let edge = [...map.roots, ...set];
  for (const n of edge) far.set(n, { steps: 0, sum: 0, via: null });
  for (let steps = 1; steps <= left && edge.length; steps++) {
    const next = new Set();
    for (const n of edge) for (const m of n.links) {
      if (!map.free(m)) continue;
      const sum = far.get(n).sum + worth(m), old = far.get(m);
      if (old && (old.steps < steps || old.sum >= sum)) continue;
      far.set(m, { steps, sum, via: n });
      next.add(m);
    }
    edge = [...next];
    for (const m of edge) if (worth(m) >= WORTH) out.push({ end: m, ...far.get(m) });
  }
  return { list: out, path: (m) => { const p = []; for (let n = m; far.get(n).via; n = far.get(n).via) p.unshift(n); return p; } };
}
const keyOf = (list) => list.map((n) => n.id).sort((a, b) => a - b).join();
// Черновик: собираем наборы из отрезков «дойти до полезного узла», лучшие оставляем.
function* drafts(map, steps, gains, way) {
  const sum = (list) => list.reduce((t, n) => { const g = gains.get(n.id); return g ? { d: t.d + g.d, l: t.l + g.l } : t; }, { d: 0, l: 0 });
  const worth = (n) => { const g = gains.get(n.id); return g ? score(g, way) : 0; };
  const done = new Map();
  let states = [{ list: [], at: 0 }];
  while (states.length) {
    const grown = new Map();
    for (const s of states) {
      const left = steps - s.list.length, r = reach(map, s.list, left, worth);
      // Сначала выгодные на очко, но и самые полезные вообще не теряем.
      const legs = [...new Set([...[...r.list].sort((a, b) => b.sum / b.steps - a.sum / a.steps).slice(0, LEGS / 2), ...[...r.list].sort((a, b) => b.sum - a.sum).slice(0, LEGS / 2)])];
      for (const leg of legs) {
        const list = [...s.list, ...r.path(leg.end)], key = keyOf(list);
        if (!grown.has(key)) grown.set(key, { key, list, at: score(sum(list), way) });
      }
      yield { pause: true };
    }
    for (const s of grown.values()) if (!done.has(s.key)) done.set(s.key, s);
    // Длинный набор полезнее короткого просто потому, что длиннее: сравниваем на очко и отдельно целиком.
    const open = [...grown.values()].filter((s) => s.list.length < steps);
    states = [...new Set([...[...open].sort((a, b) => b.at / b.list.length - a.at / a.list.length).slice(0, WIDE / 2), ...[...open].sort((a, b) => b.at - a.at).slice(0, WIDE / 2)])];
  }
  return [...done.values()].sort((a, b) => b.at - a.at || a.list.length - b.list.length);
}
// Отрезки набора: каждый заканчивается полезным узлом. Ставим первым тот, что больше даёт на очко.
function order(map, list, gains, way) {
  const set = new Set(list), out = [], own = { ...map, free: (n) => set.has(n) && !out.includes(n) };
  const worth = (n) => (gains.get(n.id) ? score(gains.get(n.id), way) : 0);
  while (out.length < list.length) {
    const r = reach(own, out, list.length, worth);
    const best = r.list.sort((a, b) => b.sum / b.steps - a.sum / a.steps || b.sum - a.sum || a.end.id - b.end.id)[0];
    if (!best) break; // остались узлы без пользы, очков на них не тратим
    out.push(...r.path(best.end));
  }
  return out;
}
// Идём по готовому порядку. Если до узла из гайда не хватает одного-двух мелких, берём и их: в файле персонажа их может не быть.
const DETOUR = 2;
function* follow(map, way) {
  const list = [];
  for (const id of ROUTES[way].order) {
    const n = map.all.get(id);
    if (!n || n.taken || !map.free(n) || list.includes(n)) continue;
    const r = reach(map, list, DETOUR + 1, () => 1);
    if (r.list.some((x) => x.end === n)) list.push(...r.path(n));
  }
  if (!list.length) return { way, steps: [] };
  const walk = yield { sets: list.map((_, i) => list.slice(0, i + 1).map((n) => n.id)) };
  return { way, steps: list.map((n, i) => ({ id: n.id, ...walk[i] })) };
}
// ask(наборы) отдаёт прибавки движка. Польза узлов от направления не зависит, поэтому gains общий для всех трёх.
function* search({ map, way, gains, steps = STEPS }) {
  if (ROUTES[way].order) return yield* follow(map, way);
  const near = reach(map, [], steps, () => 1).list.map((x) => x.end).filter((n) => !gains.has(n.id));
  // Одинаковые мелкие узлы считаем один раз.
  const kinds = new Map();
  for (const n of near) { const k = kin(n); if (k && k !== "[]" && !n.odd) kinds.set(k, [...(kinds.get(k) || []), n]); else gains.set(n.id, null); }
  const list = [...kinds.values()], answers = yield { sets: list.map((same) => [same[0].id]) };
  list.forEach((same, i) => { const e = answers[i], g = e && !e.broken.length ? both(e) : null; if (g && shaky(same[0])) for (const k of ["d", "l"]) if (g[k] > 0) g[k] *= SHAKY; for (const n of same) gains.set(n.id, g); });
  const rough = yield* drafts(map, steps, gains, way);
  const tries = [...new Map(rough.slice(0, FINALS * 3).map((s) => { const o = order(map, s.list, gains, way); return [keyOf(o), o]; })).values()].filter((o) => o.length).slice(0, FINALS);
  if (!tries.length) return { way, steps: [] };
  const ends = yield { sets: tries.map((t) => t.map((n) => n.id)) };
  const real = tries.map((t, i) => ({ t, e: ends[i] })).filter((x) => x.e && !x.e.broken.length).map((x) => ({ ...x, at: score(both(x.e), way) - x.t.reduce((t, n) => t + (shaky(n) && gains.get(n.id) ? Math.max(0, score(gains.get(n.id), way)) * (1 / SHAKY - 1) : 0), 0) })).filter((x) => x.at >= WORTH).sort((a, b) => b.at - a.at)[0];
  if (!real) return { way, steps: [] };
  const walk = yield { sets: real.t.map((_, i) => real.t.slice(0, i + 1).map((n) => n.id)) };
  return { way, steps: real.t.map((n, i) => ({ id: n.id, ...walk[i] })) };
}
module.exports = { STEPS, shaky, ROUTES, chart, search, score, both };
