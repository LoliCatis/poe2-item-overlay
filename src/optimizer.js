"use strict";
// Подбор комплекта из просмотренных вещей. Одна замена может ничего не давать, а вместе с другой закрывает дыру.
// Проверить все сочетания нельзя, их миллионы. Поэтому от каждого места берём лучших кандидатов и шаг за шагом
// достраиваем самые удачные комплекты, а каждый из них движок считает целиком, а не складывает проценты.
const { contest, comfort, losses, holes, prices, thirst } = require("./advice");
const { gain, resolve, isGlass, MOVES } = require("./aims");
const { arrange, unaided: aided, ATTRS } = require("./order");

const PER_RULE = 2;   // сколько вещей на место берём по каждому признаку
const BEAM = 4;       // сколько лучших комплектов развиваем за шаг
const WIDE = { rule: 6, beam: 8 }; // с бюджетом похожих вещей много, и узкий отбор терял лучший набор в каждом четвёртом случае
const MOST = MOVES;   // больше вещей за раз не меняем
const BUDGET = 2500;  // предел проверок на один подбор
const SWAP_COST = 1.5, LEAST = 3; // каждая замена должна окупаться, а весь комплект быть заметным
const LOSS_COST = 3.5; // замена, которая отнимает скорость атаки, пробивание или особое свойство, должна дать хотя бы 5%
const ELEMENTS = ["fire", "cold", "lightning"], FULL = 75;
const HOLD = { resists: "Не опускать сопротивления", mana: "Не терять ману в бою" };

const FAINT = 2.5; // столько должна дать пара, чтобы назвать её хотя бы небольшим выигрышем
const SLIP = 1, GAP = 2; // на столько процентов и единиц сопротивления в такой паре ещё можно просесть
const TRIES = 6, ROUNDS = 5; // сколько лучших на цель проверяем до конца и сколько раз берём следующих
const sum = (list, f) => list.reduce((n, x) => n + f(x), 0);
const lowest = (n) => Math.min(...ELEMENTS.map((k) => n[k]));
// Сколько процентов стихий не хватает до предела.
const missing = (n) => sum(ELEMENTS, (k) => Math.max(0, FULL - n[k]));
const closed = (e) => missing(e.was) - missing(e.now);
// Первым идёт комплект под цель персонажа, остальные это другие варианты на выбор.
const towards = (e) => (lowest(e.now) - lowest(e.was)) * 0.4;
const modesFor = (aim) => { const a = resolve(aim), main = (e) => gain(e, a) + (isGlass(a) ? 0 : towards(e)); return [
  { id: "even", name: a.name, score: main },
  { id: "damage", name: "Больше урона", score: (e) => e.damage + Math.min(e.life, 0) * 0.3 },
  { id: "life", name: "Больше живучести", score: (e) => e.life + Math.min(e.damage, 0) * 0.3 },
  { id: "resist", name: "Закрыть сопротивления", score: (e) => closed(e) * 0.5 + (e.damage + e.life) * 0.3 },
  { id: "speed", name: "Без потери скорости атаки", keep: ["speed"], score: main },
]; };

// Кого пробуем: лучшие на своём месте по урону, живучести, обоим сразу, по недостающим сопротивлениям и по самой слабой стихии.
// costs: цены вещей, которые ещё надо купить. Тогда к сильнейшим добавляем и самые выгодные: на них хватит, когда дорогую уже взяли.
function candidates(ranked, pins = [], costs = null, aim = "even") {
  // Не хватает характеристик: решает движок, их может дать другая вещь. А уровень вещами не поднять.
  const all = ranked.filter((r) => r.slot !== "jewel" && !r.early && r.compare?.exact?.was?.fire != null && r.sure?.level !== "low")
    .flatMap((r) => [r.compare, r.compare.other].filter((v) => v?.exact && !pins.includes(v.place)).map((v) => ({ id: r.id, name: r.name, slot: r.slot, place: v.place, old: v.name, comfort: v.comfort || [], special: v.special || [], again: v.again || 0, owed: v.owed || [], sure: v.sure || r.sure, asks: r.asks || [], ...(costs ? { cost: costs.get(r.id) || 0 } : {}), e: unaided([r], v.exact), dear: losses(v, v.exact).some((n) => !["редкость находок", "бонус к уровню камней"].includes(n)) })));
  const most = costs ? WIDE.rule : PER_RULE, rules = [(e) => gain(e, aim), (e) => e.damage, (e) => e.life, closed, (e) => lowest(e.now) - lowest(e.was)], out = [];
  const lacks = Object.keys(ATTRS).filter((k) => all.some((x) => x.e.broken.some((b) => b.endsWith(ATTRS[k]))));
  for (const place of new Set(all.map((x) => x.place))) {
    const here = all.filter((x) => x.place === place), chosen = new Set();
    const pick = (from, rule, n) => [...from].sort((a, b) => rule(b.e) - rule(a.e) || a.id - b.id).slice(0, n).forEach((x) => chosen.add(x));
    // Вещи с нехваткой идут отдельно, чтобы не занять место тех, что можно надеть сразу.
    for (const rule of rules) { pick(here.filter((x) => !x.e.broken.length), rule, most); pick(here.filter((x) => x.e.broken.length), rule, 1); }
    if (costs) { const ready = here.filter((x) => !x.e.broken.length); for (const rule of rules.slice(0, 4)) ready.filter((x) => rule(x.e) > 0).sort((a, b) => rule(b.e) / Math.max(1, b.cost) - rule(a.e) / Math.max(1, a.cost) || a.id - b.id).slice(0, most).forEach((x) => chosen.add(x)); }
    for (const k of lacks) { const more = (e) => (e.now[k] || 0) - (e.was[k] || 0); pick(here.filter((x) => more(x.e) > 0 && !x.e.broken.length), more, 1); }
    out.push(...chosen);
  }
  return { list: out, skipped: ranked.filter((r) => r.slot !== "jewel" && !r.early && !r.facts && r.sure?.level === "low").length, early: ranked.filter((r) => r.slot !== "jewel" && r.early).length };
}

// Свойства, которых нет в расчёте, складываем по всем заменам.
function together(items) {
  const all = new Map();
  for (const x of items.flatMap((i) => i.comfort)) { const s = all.get(x.id) || { id: x.id, from: 0, to: 0 }; all.set(x.id, { id: x.id, from: s.from + x.from, to: s.to + x.to }); }
  return { comfort: [...all.values()], special: items.flatMap((i) => i.special), again: items.reduce((n, i) => n + (i.again || 0), 0), owed: items.flatMap((i) => i.owed || []) };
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
  if (thirst(e) != null) n += 4;
  if (hold.includes("mana") && e.now.mana?.net < 0) n += Math.max(0, (e.was.mana?.net ?? 0) - e.now.mana.net);
  return n;
}
// Насколько верить комплекту: как самой сомнительной вещи в нём.
function trust(items) {
  const doubt = items.filter((i) => i.sure && i.sure.level !== "high");
  return doubt.length ? { level: doubt.some((i) => i.sure.level === "low") ? "low" : "medium", text: doubt.map((i) => `«${i.name}»: ${i.sure.text}`).join("; ") } : { level: "high", text: "все свойства поняты" };
}
// Урон берём меньший из двух: со всеми эффектами и без временных эффектов.
const careful = (e) => ({ ...e, damage: Math.min(e.damage, e.hit ?? e.damage) });
// Вещь не помогает надеть саму себя. Движок смотрит на итог, поэтому её прибавку к характеристикам вычитаем.
const unaided = (items, e) => aided(items.flatMap((i) => i.asks || []), e);
// Обычный выстрел для всего комплекта узнаём в конце. До этого прикидываем по отдельным вещам, насколько он отстаёт.
function foresee(items, e) {
  const lag = items.reduce((n, { e: x }) => n * (x?.hit != null && x.damage > -100 ? (100 + x.hit) / (100 + x.damage) : 1), 1);
  return { ...e, damage: Math.min(e.damage, (100 + e.damage) * lag - 100) };
}
const keyOf = (items) => items.map((x) => `${x.place}=${x.id}`).sort().join("|");

// Генератор: отдаёт список комплектов на расчёт и получает ответы в том же порядке.
function* search(list, { keep = [], hold = [], risk = 10, budget = null, aim = "even" } = {}) {
  const MODES = modesFor(aim);
  // Цена комплекта только растёт: что уже дороже бюджета, дальше не развиваем.
  const price = (items) => sum(items, (x) => x.cost || 0), fits = (items) => budget == null || price(items) <= budget;
  const known = new Map();
  function* count(sets) {
    const fresh = sets.filter((s) => !known.has(s.key));
    if (!fresh.length) return;
    const got = yield { list: fresh };
    fresh.forEach((s, i) => known.set(s.key, { ...s, e: foresee(s.items, unaided(s.items, got[i])) }));
  }
  const start = { key: "", items: [] }, tops = [];
  // Кому не хватает характеристик и кто их даёт: такие пары пробуем сразу, по одной обе могли бы отсеяться.
  const poor = list.filter((x) => x.e?.broken?.length), pairs = poor.flatMap((x) => list.filter((y) => y.place !== x.place && y.id !== x.id && x.e.broken.every((b) => Object.keys(ATTRS).some((k) => b.endsWith(ATTRS[k]) && y.e.now[k] > y.e.was[k]))).map((y) => [x, y]));
  // Одна забирает стихию, другая её возвращает: поодиночке обе хуже надетого и до второго шага не дошли бы.
  const alone = list.filter((x) => x.e?.was && !x.e.broken.length && x.e.life + x.e.damage <= 0), swing = (x, k) => x.e.now[k] - x.e.was[k];
  alone.forEach((x, n) => { for (const y of alone.slice(n + 1)) if (y.place !== x.place && y.id !== x.id && ELEMENTS.some((k) => (swing(x, k) > 0 && swing(y, k) < 0) || (swing(x, k) < 0 && swing(y, k) > 0))) pairs.push([x, y]); });
  for (const mode of MODES) {
    const rules = { keep: [...new Set([...keep, ...(mode.keep || [])])], hold, risk }, mine = new Map(), grown = new Set();
    const rate = (s) => mode.score(s.e) - sum(s.items, (x) => SWAP_COST + (x.dear ? LOSS_COST : 0));
    let front = [start];
    while (front.length && known.size < BUDGET) {
      const next = new Map(front[0] === start ? pairs.filter(fits).map((items) => [keyOf(items), { key: keyOf(items), items }]) : []);
      for (const s of front) {
        grown.add(s.key);
        if (s.items.length >= MOST) continue;
        for (const x of list) if (!s.items.some((i) => i.place === x.place || i.id === x.id)) { const items = [...s.items, x], key = keyOf(items); if (fits(items)) next.set(key, { key, items }); }
      }
      yield* count([...next.values()]);
      for (const key of next.keys()) if (!mine.has(key)) { const s = known.get(key), bad = breach(s.items, s.e, rules); mine.set(key, { ...s, bad, rate: rate(s) }); }
      const by = (f) => [...mine.values()].sort((a, b) => f(b) - f(a) || a.key.localeCompare(b.key)).slice(0, budget == null ? BEAM : WIDE.beam), net = (s) => s.rate - s.bad;
      // С бюджетом ведём и самые выгодные за свою цену, иначе первая же дорогая вещь закрыла бы путь к двум дешёвым.
      front = [...new Set([...by(net), ...(budget == null ? [] : by((s) => net(s) / Math.max(1, price(s.items))))])].filter((s) => !grown.has(s.key));
    }
    const fine = (s) => !breach(s.items, s.e, rules) && s.rate >= LEAST && !contest(together(s.items), s.e, { keep: rules.keep }, true);
    tops.push({ failed: new Map(), mode, rate, fine, left: [...mine.values()].filter(fine).sort((a, b) => b.rate - a.rate), best: null });
  }
  // Босса и обычный выстрел считаем только для лучших. Границы потерь действуют и на них, поэтому первый может не пройти.
  const final = new Map();
  for (let round = 0; round < ROUNDS && tops.some((t) => !t.best && t.left.length); round++) {
    const turn = tops.filter((t) => !t.best).map((t) => [t, t.left.splice(0, TRIES)]), fresh = [...new Map(turn.flatMap(([, l]) => l).filter((s) => !final.has(s.key)).map((s) => [s.key, s])).values()];
    const got = fresh.length ? yield { list: fresh, final: true } : [];
    fresh.forEach((s, i) => final.set(s.key, unaided(s.items, got[i])));
    for (const [t, l] of turn) t.best = l.map((s) => { const x = { ...s, e: careful(final.get(s.key)) }; return { ...x, rate: t.rate(x) }; }).filter(t.fine).sort((a, b) => b.rate - a.rate)[0] || null;
    // Не прошли: сначала пробуем комплекты без тех вещей, на которых споткнулись чаще всего.
    for (const [t, l] of turn) if (!t.best) {
      for (const i of l.flatMap((s) => s.items)) t.failed.set(i.id, (t.failed.get(i.id) || 0) + 1);
      const blame = (s) => Math.max(...s.items.map((i) => t.failed.get(i.id) || 0));
      t.left.sort((a, b) => blame(a) - blame(b) || b.rate - a.rate);
    }
  }
  // Пара из двух вещей, каждая из которых одна сделала бы хуже. Выигрыш мал для настоящего совета, но сам игрок её не заметит.
  // Такую называем одну и отдельно, и только если она ничего не отнимает.
  const single = new Set(alone.map((x) => `${x.place}=${x.id}`)), rules = { keep, hold, risk }, aims = MODES.filter((m) => ["damage", "life"].includes(m.id));
  // Размен небольшим выигрышем не называем: не падает ни урон (и по боссу, и без временных эффектов), ни живучесть, ни здоровье с маной, ни сопротивления.
  const whole = ({ was, now, ...e }) => [e.damage, e.hit, e.life].every((n) => n == null || n > -SLIP) && ["boss", "hitBoss", "life", "pool"].every((k) => !(was[k] > 0) || now[k] == null || now[k] > was[k] * (1 - SLIP / 100)) && [...ELEMENTS, "chaos"].every((k) => was[k] == null || now[k] == null || now[k] > was[k] - GAP);
  const worthy = (s) => whole(s.e) && !breach(s.items, s.e, rules) && !(s.e.now.spirit < s.e.was.spirit) && !contest(together(s.items), s.e, { keep }, true);
  const faint = [...known.values()].filter((s) => s.items.length === 2 && s.items.every((x) => !x.dear && single.has(`${x.place}=${x.id}`)) && worthy(s))
    .map((s) => { const [score, mode] = aims.map((m) => [m.score(s.e), m]).sort((a, b) => b[0] - a[0])[0]; return { ...s, score, mode }; })
    .filter((s) => s.score >= FAINT && !tops.some((t) => t.best && s.items.every((x) => t.best.items.some((i) => i.id === x.id)))).sort((a, b) => b.score - a.score).slice(0, 3);
  const unsaid = faint.filter((s) => !final.has(s.key)), last = unsaid.length ? yield { list: unsaid, final: true } : [];
  unsaid.forEach((s, i) => final.set(s.key, unaided(s.items, last[i])));
  const weak = faint.find((s) => { const e = careful(final.get(s.key)); return worthy({ ...s, e }) && s.mode.score(e) >= FAINT; });
  const shown = [...new Map(tops.filter((t) => t.best).map((t) => [t.best.key, t.best])).values(), ...(weak ? [weak] : [])];
  // В каком порядке надевать. Если по одной никак, комплект всё равно честный: итог движок посчитал целиком.
  const dress = new Map(), met = new Map(), gear = function* (sets) {
    const fresh = [...new Map(sets.filter((i) => !met.has(keyOf(i))).map((items) => [keyOf(items), { key: keyOf(items), items }])).values()];
    if (fresh.length) { const got = yield { list: fresh }; fresh.forEach((s, i) => met.set(s.key, { e: got[i] })); }
    return sets.map((i) => met.get(keyOf(i)));
  };
  for (const s of shown) dress.set(s.key, yield* arrange(s.items, { count: gear, asks: (x) => x.asks, gain: ({ e }) => gain(e, aim), compare: ({ e }) => e, base: null }));
  const out = shown.map((s) => {
    const { path, stuck } = dress.get(s.key), steps = [...path.map((p) => [p.u, { off: p.off }]), ...stuck.map((x) => [x.u, { lack: x.lack }])];
    const e = final.get(s.key), all = together(s.items);
    return {
      ...(s === weak ? { faint: true } : {}), modes: s === weak ? [s.mode.name] : tops.filter((t) => t.best?.key === s.key).map((t) => t.mode.name), sure: trust(s.items), special: all.special,
      items: steps.map(([{ id, name, slot, place, old, cost }, more]) => ({ id, name, slot, place, old, ...more, ...(cost == null ? {} : { cost }) })), ...(budget == null ? {} : { cost: price(s.items) }), e, extra: comfort(all, e), price: [...prices(all, e, Math.max(e.damage, e.life)), ...(all.owed.length ? [...all.owed, "снятый не продавай"] : [])], ...holes(e),
      resists: [...ELEMENTS, "chaos"].map((key) => ({ key, from: e.was[key], to: e.now[key] })).filter((x) => x.from !== x.to),
    };
  });
  return { list: out, none: tops.filter((t) => !t.best).map((t) => t.mode.name) };
}
module.exports = { candidates, search, HOLD };
