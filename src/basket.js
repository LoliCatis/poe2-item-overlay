"use strict";
// Новый набор на общий бюджет: что взять на каждое место, чтобы вместе вышло лучше всего.
// Сначала складываем пользу вещей по отдельности и находим несколько лучших наборов по карману, потом движок примеряет каждый целиком:
// сопротивления сверх предела и нехватку характеристик сумма не видит.
const { lacks } = require("./outfit");
const { thirst } = require("./advice");
const { unaided } = require("./order");
const { gain } = require("./aims");

const PER_PLACE = 8, CHEAP = 4, STATES = 150; // сколько вещей на место и сколько наборов ведём дальше
const TRY = 12;      // со стольких наборов движок начинает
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
const WEAK = { spirit: 20 }; // дух не держит умения: столько процентов это нам стоит. Запрет по мане считает rate
const loss = (e) => lacks(e).reduce((n, x) => n + (x.need ? (x.need - x.have) * GAP_COST : WEAK[x.key] || 0), 0);
// Оценка набора целиком. Пустой набор оцениваем так же: покупать стоит, только если станет лучше, чем сейчас.
const DRY = 100;
const rate = (e, risk, aim = "even") => gain(e, aim) - loss(e) - e.broken.length * 20 - (e.damage < -risk || e.life < -risk ? 100 : 0) - (thirst(e) != null ? DRY : 0);
// Запрет по мане относится к набору целиком: прожорливый лук один его нарушает, а с нужным колчаном уже нет.
// Поэтому по дороге к набору судим без запрета, а к самому ответу его возвращаем.
const hope = (e, risk, aim) => rate(e, risk, aim) + (thirst(e) != null ? DRY : 0);
const FRONT = 5, ROUNDS = 6, NEAR = 6, GAIN = 3; // сколько наборов улучшаем, сколько раз, какие вещи места пробуем и ради какой пользы стоит покупать
// Одна причина, почему лучшая из покупок не нужна. was: чего не хватает сейчас.
function excuse({ items, e }, was, risk, had = []) {
  const name = (t) => ({ id: items[0].id, text: t }), opened = lacks(e).find((x) => x.need && x.have < (was.find((w) => w.key === x.key)?.have ?? x.need));
  const short = e.broken.find((t) => !had.includes(t));
  if (short) return name(`не хватит ${short}`);
  if (e.damage < -risk) return name(`урон упадёт на ${Math.round(-e.damage)}%`);
  if (e.life < -risk) return name(`живучесть упадёт на ${Math.round(-e.life)}%`);
  if (thirst(e) != null) return name(`мана кончится за ${thirst(e)} с стрельбы`);
  return name(opened ? `${opened.name} упадёт до ${opened.have}%` : "пользы почти нет");
}
// Кому-то на другом месте не хватает маны: тогда нужен и тот, кто её бережёт, каким бы скромным он сам ни был.
const net = (e) => e?.now?.mana?.net ?? -Infinity;
const savers = (here, all, of) => (all.some((x) => of(x) && thirst(of(x)) != null) ? top(here.filter((x) => net(of(x)) > -Infinity), (x) => net(of(x)), 2) : []);
// По одной движок примерил вещи ещё при чтении страницы (e). Слабых на месте дальше не берём: набор тогда считается в разы быстрее.
function shortlist(goods, risk = 10, aim = "even") {
  const one = new Map(goods.map((x) => [x, hope(x.e, risk, aim)]));
  return [...new Set(goods.map((x) => x.place))].flatMap((place) => {
    const here = goods.filter((x) => x.place === place), least = Math.min(...here.map((x) => one.get(x)));
    return [...new Set([...top(here, (x) => one.get(x), 6), ...top(here, (x) => x.value, 4), ...savers(here, goods, (x) => x.e), ...top(here, (x) => (one.get(x) - least) / Math.max(1, x.cost), 3), ...top(here, perCost, 2)])];
  });
}
// Генератор для движка. goods: вещи с местами, list: наборы по сумме пользы, base: что уже лежит в новом наборе, { место: номер }.
// Сумма хороша только для начала: потом меняем, добавляем и убираем по одной вещи, пока движок видит прибавку.
function* measure({ list, goods = list.flatMap((s) => s.items), budget = Infinity, base = {}, risk = 10, aim = "even", asks = () => [] }, compare) {
  const known = new Map(), keyOf = (items) => items.map((x) => `${x.place}=${x.id}`).sort().join("|"), price = (items) => items.reduce((n, x) => n + (x.cost || 0), 0);
  const whole = (items) => ({ items: [...Object.entries(base).filter(([p, id]) => !items.some((i) => i.place === p || i.id === id)).map(([place, id]) => ({ place, id })), ...items.map(({ place, id }) => ({ place, id }))], runes: {} });
  let was = null;
  function* count(sets) {
    const fresh = [...new Map(sets.map((items) => [keyOf(items), items])).entries()].filter(([k]) => !known.has(k));
    if (!fresh.length) return;
    const got = yield { list: fresh.map(([, items]) => whole(items)) };
    was ||= got[0]; // первым всегда спрашиваем пустой набор
    if (was.bad) return;
    fresh.forEach(([k, items], i) => { const e = got[i].bad ? null : unaided(whole(items).items.flatMap((x) => asks(x.id)), compare(got[i], was)); known.set(k, { key: k, items, cost: price(items), e, score: e ? rate(e, risk, aim) : -Infinity, hope: e ? hope(e, risk, aim) : -Infinity }); });
  }
  const all = [...new Map(goods.map((x) => [keyOf([x]), x])).values()].filter((x) => (x.cost || 0) <= budget), best = () => [...known.values()].sort((a, b) => b.score - a.score || a.cost - b.cost);
  yield* count([[], ...all.map((x) => [x]), ...list.map((s) => s.items)]);
  if (!was || was.bad) return { failed: true };
  if (!all.length) return { none: true, why: null };
  // По одиночным примеркам видно, кто на месте сильнее. Остальных в сочетаниях не пробуем.
  const near = [...new Set(all.map((x) => x.place))].flatMap((place) => {
    const here = all.filter((x) => x.place === place), one = (x) => known.get(keyOf([x])).hope, none = known.get("").hope;
    return [...new Set([...top(here, one, NEAR), ...savers(here, all, (x) => known.get(keyOf([x])).e), ...top(here, (x) => (one(x) - none) / Math.max(1, x.cost || 0), 2), ...top(here, (x) => x.value || 0, 2)])];
  });
  const grown = new Set();
  for (let n = 0; n < ROUNDS; n++) {
    const may = [...known.values()].sort((a, b) => b.hope - a.hope || a.cost - b.cost), lead = [...new Set([...best().slice(0, FRONT), ...may.slice(0, FRONT)])];
    const front = (n ? lead : [...lead, ...best(), ...may]).filter((s, i, a) => s.e && !grown.has(s.key) && a.indexOf(s) === i).slice(0, FRONT * 2), next = [];
    if (!front.length) break;
    for (const s of front) {
      grown.add(s.key);
      for (const x of s.items) next.push(s.items.filter((i) => i !== x));
      for (const x of near) { const items = [...s.items.filter((i) => i.place !== x.place && i.id !== x.id), x]; if (price(items) <= budget) next.push(items); }
    }
    yield* count(next);
  }
  const none = known.get(""), won = best().find((s) => s.items.length && s.e), lacking = lacks(none.e);
  if (!won) return { failed: true };
  return won.score < none.score + GAIN ? { none: true, why: excuse(won, lacking, risk, none.e.broken) } : { best: { items: won.items, cost: won.cost, e: won.e, score: won.score, lacks: lacks(won.e) } };
}
module.exports = { baskets, measure, rate, shortlist, worthy };
