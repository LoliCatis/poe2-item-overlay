"use strict";
// Новый набор на общий бюджет: что взять на каждое место, чтобы вместе вышло лучше всего.
// Сначала складываем пользу вещей по отдельности и находим несколько лучших наборов по карману, потом движок примеряет каждый целиком:
// сопротивления сверх предела и нехватку характеристик сумма не видит.
const { lacks } = require("./outfit");

const PER_PLACE = 8, CHEAP = 4, STATES = 150; // сколько вещей на место и сколько наборов ведём дальше
const TRY = 12;      // столько наборов примеряет движок
const LEAST = 1;     // ради меньшей пользы деньги не тратим
const GAP_COST = 0.5; // недостающий процент сопротивления стоит половину процента пользы, как в «Новом наборе»
const top = (list, f, n) => [...list].sort((a, b) => f(b) - f(a)).slice(0, n);
const perCost = (x) => x.value / Math.max(1, x.cost);

// Какие вещи места ещё могут пригодиться: лучшие и самые выгодные за свою цену.
const worthy = (here) => [...new Set([...top(here, (x) => x.value, PER_PLACE), ...top(here, perCost, CHEAP)])];
// goods: [{ id, place, cost, value }]. Ответ: наборы по убыванию суммы, каждый не дороже бюджета.
function baskets(goods, budget) {
  const fine = goods.filter((x) => x.value >= LEAST && x.cost <= budget);
  let states = [{ items: [], cost: 0, value: 0 }];
  for (const place of new Set(fine.map((x) => x.place))) {
    const grown = worthy(fine.filter((x) => x.place === place)).flatMap((x) => states.filter((s) => s.cost + x.cost <= budget && !s.items.some((i) => i.id === x.id)).map((s) => ({ items: [...s.items, x], cost: s.cost + x.cost, value: s.value + x.value })));
    const all = [...states, ...grown].sort((a, b) => a.cost - b.cost || b.value - a.value);
    // Кто дороже и не лучше, тот лишний. Немного почти лучших оставляем движку: у них другие сопротивления.
    let best = -1;
    const edge = all.filter((s) => s.value > best && ((best = s.value), true));
    states = [...new Set([...edge, ...top(all, (s) => s.value, STATES)])];
  }
  return top(states.filter((s) => s.items.length), (s) => s.value, TRY);
}
const WEAK = { mana: 3, spirit: 20 }; // мана при стрельбе кончается, дух не держит умения: столько процентов это нам стоит
const loss = (e) => lacks(e).reduce((n, x) => n + (x.need ? (x.need - x.have) * GAP_COST : WEAK[x.key] || 0), 0);
// Генератор для движка. base: то, что уже лежит в новом наборе, { место: номер }.
function* measure({ list, base = {} }, compare) {
  const keep = (items) => Object.entries(base).filter(([p, id]) => !items.some((i) => i.place === p || i.id === id)).map(([place, id]) => ({ place, id }));
  const got = yield { list: [{ items: [], runes: {} }, ...list.map((s) => ({ items: [...keep(s.items), ...s.items.map(({ place, id }) => ({ place, id }))], runes: {} }))], final: true };
  const [was, ...rest] = got;
  if (was.bad) return { failed: true };
  const all = rest.map((r, i) => (r.bad ? null : { ...list[i], e: compare(r, was) })).filter(Boolean).map((s) => ({ ...s, score: s.e.damage + s.e.life - loss(s.e) - s.e.broken.length * 20 })).sort((a, b) => b.score - a.score || a.cost - b.cost);
  return all.length ? { best: { ...all[0], lacks: lacks(all[0].e) } } : { failed: true };
}
module.exports = { baskets, measure, worthy };
