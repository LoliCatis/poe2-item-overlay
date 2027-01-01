"use strict";
// Подбор комплекта из просмотренных вещей. Одна замена может ничего не давать, а вместе с другой закрывает дыру.
// Проверить все сочетания нельзя, их миллионы. Поэтому от каждого места берём лучших кандидатов и шаг за шагом
// достраиваем самые удачные комплекты, а каждый из них движок считает целиком, а не складывает проценты.
const { contest, comfort, losses, holes, prices } = require("./advice");

const PER_RULE = 2;   // сколько вещей на место берём по каждому признаку
const BEAM = 4;       // сколько лучших комплектов развиваем за шаг
const MOST = 5;       // больше вещей за раз не меняем
const BUDGET = 2500;  // предел проверок на один подбор
const SWAP_COST = 1.5, LEAST = 3; // каждая замена должна окупаться, а весь комплект быть заметным
const LOSS_COST = 3.5; // замена, которая отнимает скорость атаки, пробивание или особое свойство, должна дать хотя бы 5%
const ELEMENTS = ["fire", "cold", "lightning"], FULL = 75;
const HOLD = { resists: "Не опускать сопротивления", mana: "Не терять ману при стрельбе" };

const sum = (list, f) => list.reduce((n, x) => n + f(x), 0);
const lowest = (n) => Math.min(...ELEMENTS.map((k) => n[k]));
// Сколько процентов стихий не хватает до предела.
const missing = (n) => sum(ELEMENTS, (k) => Math.max(0, FULL - n[k]));
const closed = (e) => missing(e.was) - missing(e.now);
const MODES = [
  { id: "even", name: "Баланс", score: (e) => e.damage + e.life + (lowest(e.now) - lowest(e.was)) * 0.4 },
  { id: "damage", name: "Больше урона", score: (e) => e.damage + Math.min(e.life, 0) * 0.3 },
  { id: "life", name: "Больше живучести", score: (e) => e.life + Math.min(e.damage, 0) * 0.3 },
  { id: "resist", name: "Закрыть сопротивления", score: (e) => closed(e) * 0.5 + (e.damage + e.life) * 0.3 },
  { id: "speed", name: "Без потери скорости атаки", keep: ["speed"], score: (e) => e.damage + e.life + (lowest(e.now) - lowest(e.was)) * 0.4 },
];

// Кого пробуем: лучшие на своём месте по урону, живучести, обоим сразу, по недостающим сопротивлениям и по самой слабой стихии.
function candidates(ranked, pins = []) {
  const all = ranked.filter((r) => r.slot !== "jewel" && !r.need && r.compare?.exact?.was?.fire != null && r.sure?.level !== "low")
    .flatMap((r) => [r.compare, r.compare.other].filter((v) => v?.exact && !pins.includes(v.place)).map((v) => ({ id: r.id, name: r.name, slot: r.slot, place: v.place, old: v.name, comfort: v.comfort || [], special: v.special || [], e: v.exact, dear: losses(v, v.exact).some((n) => !["редкость находок", "бонус к уровню камней"].includes(n)) })));
  const rules = [(e) => e.damage + e.life, (e) => e.damage, (e) => e.life, closed, (e) => lowest(e.now) - lowest(e.was)], out = [];
  for (const place of new Set(all.map((x) => x.place))) {
    const here = all.filter((x) => x.place === place), chosen = new Set();
    for (const rule of rules) [...here].sort((a, b) => rule(b.e) - rule(a.e) || a.id - b.id).slice(0, PER_RULE).forEach((x) => chosen.add(x));
    out.push(...chosen);
  }
  return { list: out, skipped: ranked.filter((r) => r.slot !== "jewel" && !r.need && !r.facts && r.sure?.level === "low").length };
}

// Свойства, которых нет в расчёте, складываем по всем заменам.
function together(items) {
  const all = new Map();
  for (const x of items.flatMap((i) => i.comfort)) { const s = all.get(x.id) || { id: x.id, from: 0, to: 0 }; all.set(x.id, { id: x.id, from: s.from + x.from, to: s.to + x.to }); }
  return { comfort: [...all.values()], special: items.flatMap((i) => i.special) };
}
// Насколько комплект нарушает условия. Ноль значит, что подходит. Нарушение не выбрасывает комплект сразу:
// следующая вещь может вернуть то, что отняла эта.
function breach(items, e, { keep, hold, risk }) {
  // Такую потерю живучести или урона в обмен не предлагаем.
  const view = together(items);
  let n = e.broken.length * 6 + Math.max(0, -risk - e.life) + Math.max(0, -risk - e.damage);
  if (e.life <= -risk || e.damage <= -risk) n += 1;
  if (keep.length && contest({ comfort: view.comfort }, { ...e, damage: 100 }, { keep }, true)) n += 4;
  if (hold.includes("resists")) n += sum(ELEMENTS, (k) => Math.max(0, Math.min(e.was[k], FULL) - e.now[k])) * 0.5;
  if (hold.includes("mana") && e.now.mana?.net < 0) n += Math.max(0, (e.was.mana?.net ?? 0) - e.now.mana.net);
  return n;
}
const keyOf = (items) => items.map((x) => `${x.place}=${x.id}`).sort().join("|");

// Генератор: отдаёт список комплектов на расчёт и получает ответы в том же порядке.
function* search(list, { keep = [], hold = [], risk = 10 } = {}) {
  const known = new Map();
  function* count(sets) {
    const fresh = sets.filter((s) => !known.has(s.key));
    if (!fresh.length) return;
    const got = yield { list: fresh };
    fresh.forEach((s, i) => known.set(s.key, { ...s, e: got[i] }));
  }
  const start = { key: "", items: [] }, found = [];
  for (const mode of MODES) {
    const rules = { keep: [...new Set([...keep, ...(mode.keep || [])])], hold, risk }, mine = new Map(), grown = new Set();
    const rate = (s) => mode.score(s.e) - sum(s.items, (x) => SWAP_COST + (x.dear ? LOSS_COST : 0));
    let front = [start];
    while (front.length && known.size < BUDGET) {
      const next = new Map();
      for (const s of front) {
        grown.add(s.key);
        if (s.items.length >= MOST) continue;
        for (const x of list) if (!s.items.some((i) => i.place === x.place || i.id === x.id)) { const items = [...s.items, x], key = keyOf(items); next.set(key, { key, items }); }
      }
      yield* count([...next.values()]);
      for (const key of next.keys()) if (!mine.has(key)) { const s = known.get(key), bad = breach(s.items, s.e, rules); mine.set(key, { ...s, bad, rate: rate(s) }); }
      front = [...mine.values()].sort((a, b) => b.rate - b.bad - (a.rate - a.bad) || a.key.localeCompare(b.key)).slice(0, BEAM).filter((s) => !grown.has(s.key));
    }
    const best = [...mine.values()].filter((s) => !s.bad && s.rate >= LEAST && !contest(together(s.items), s.e, { keep: rules.keep }, true)).sort((a, b) => b.rate - a.rate)[0];
    found.push({ mode, best });
  }
  // Босса и обычный выстрел считаем только для того, что покажем.
  const shown = [...new Map(found.filter((f) => f.best).map((f) => [f.best.key, f.best])).values()];
  const exact = shown.length ? yield { list: shown, final: true } : [];
  const out = shown.map((s, i) => ({
    modes: found.filter((f) => f.best?.key === s.key).map((f) => f.mode.name),
    items: s.items.map(({ id, name, slot, place, old }) => ({ id, name, slot, place, old })), e: exact[i], extra: comfort(together(s.items), exact[i]), price: prices(together(s.items), exact[i], Math.max(exact[i].damage, exact[i].life)), ...holes(exact[i]),
    resists: [...ELEMENTS, "chaos"].map((key) => ({ key, from: exact[i].was[key], to: exact[i].now[key] })).filter((x) => x.from !== x.to),
  }));
  return { list: out, none: found.filter((f) => !f.best).map((f) => f.mode.name) };
}
module.exports = { candidates, search, HOLD };
