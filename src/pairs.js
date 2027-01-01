"use strict";
// Две находки вместе. По одной они могут ничего не давать: одна закрывает сопротивление, другая возвращает урон.
const { gain, weighBoth } = require("./exact");
const { contest, losses, prices } = require("./advice");

const PER_PLACE = 4, TOTAL = 16, LEAST = 3, MORE = 1.5;
const ELEMENTS = ["fire", "cold", "lightning"];
const lowest = (n) => Math.min(...ELEMENTS.map((k) => n[k]));
// Польза замены вместе с тем, насколько она подтягивает самое слабое сопротивление.
const worth = (e, focus) => gain(e, focus) + (lowest(e.now) - lowest(e.was)) * 0.4;

// ranked: вещи из rank(). Берём самые полезные по отдельности и подтягивающие сопротивления, пробуем их парами.
function pairPlan(ranked, focus) {
  const all = ranked.filter((r) => r.slot !== "jewel" && !r.need && r.compare?.exact?.was?.fire != null && r.sure?.level !== "low")
    .flatMap((r) => [r.compare, r.compare.other].filter((v) => v?.exact).map((v) => {
      const e = v.exact, lift = ELEMENTS.reduce((n, k) => n + Math.max(0, e.now[k] - e.was[k]), 0);
      return { id: r.id, name: r.name, slot: r.slot, place: v.place, old: v.name, comfort: v.comfort || [], special: v.special || [], broken: e.broken.length, value: gain(e, focus) + lift * 0.4, alone: worth(e, focus) };
    })).filter((x) => !x.broken).sort((a, b) => b.value - a.value || a.id - b.id);
  const count = {}, best = all.filter((x) => (count[x.place] = (count[x.place] || 0) + 1) <= PER_PLACE).slice(0, TOTAL);
  return best.map((a, i) => ({ a, list: best.slice(i + 1).filter((b) => b.place !== a.place && b.id !== a.id) })).filter((x) => x.list.length);
}
// done: [{ a, b, e }] от движка. Показываем только пары, которые заметно выгоднее каждой из вещей.
// Мелкая прибавка ценой скорости атаки или особого свойства парой не становится, как и у одной вещи.
function both(a, b) {
  const sum = new Map();
  for (const x of [...(a.comfort || []), ...(b.comfort || [])]) { const s = sum.get(x.id); sum.set(x.id, { id: x.id, from: x.from + (s?.from || 0), to: x.to + (s?.to || 0) }); }
  return { comfort: [...sum.values()], special: [...(a.special || []), ...(b.special || [])] };
}
function bestPairs(done, { focus, min, keep = [], risk = 10 }) {
  const view = ({ id, name, slot, place, old }) => ({ id, name, slot, place, old });
  return done.map((p) => ({ ...p, kind: weighBoth(p.e, focus, min).kind, score: worth(p.e, focus), view: both(p.a, p.b) }))
    .filter((p) => ["better", "trade"].includes(p.kind) && !(p.e.life <= -risk) && p.score >= LEAST && p.score >= Math.max(p.a.alone, p.b.alone, 0) + MORE && !contest(p.view, p.e, { keep }, true))
    .sort((x, y) => y.score - x.score).slice(0, 3).map((p) => ({ items: [view(p.a), view(p.b)], e: p.e, kind: p.kind, lost: losses(p.view, p.e), price: prices(p.view, p.e, Math.max(p.e.damage, p.e.life)) }));
}
module.exports = { pairPlan, bestPairs };
