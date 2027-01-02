"use strict";
// Порядок переодевания. Игра не даст надеть вещь, пока характеристик не хватает, и сама вещь себе в этом не помогает.
// Уже надетое при нехватке с персонажа не спадает, а лишь перестаёт действовать, поэтому на время так можно, в конце нет.
const ATTRS = { str: "силы", dex: "ловкости", int: "интеллекта" };
const MOST = 200; // столько состояний хватает на любой настоящий набор, а зависнуть на невозможном не даёт

// asks: [{ key, need, own }], e: разница, где все эти вещи уже надеты. Чего не хватает, чтобы их надеть.
function shortOf(asks, e) {
  const worst = {};
  for (const { key, need, own } of asks || []) { const lack = Math.ceil(need - ((e.now[key] ?? Infinity) - own)); if (lack > 0) worst[key] = Math.max(worst[key] || 0, lack); }
  return Object.entries(worst).map(([key, n]) => `${n} ${ATTRS[key]}`);
}
// Движок смотрит на итог, где вещь уже помогла сама себе. Поэтому из двух нехваток одной характеристики верна большая.
function unaided(asks, e) {
  const own = shortOf(asks, e), kind = (t) => t.split(" ")[1], same = (list, t) => list.find((x) => kind(x) === kind(t));
  const more = own.filter((t) => !(parseFloat(same(e.broken, t)) >= parseFloat(t)));
  return more.length ? { ...e, broken: [...e.broken.map((t) => same(more, t) || t), ...more.filter((t) => !same(e.broken, t))] } : e;
}
// Генератор. units: что меняем. count: генератор, получает списки units и отдаёт ответы движка. asks: что требует шаг, gain: насколько он хорош сейчас.
// Ответ: path с шагами { u, raw, off }, где off это нехватка на время, и stuck с шагами { u, lack }, которые сделать нельзя.
function* arrange(units, { count, asks, gain, compare, base }) {
  const dead = new Set(), keyOf = (done) => units.map((u) => (done.some((d) => d.u === u) ? 1 : 0)).join("");
  let best = [], spent = 0;
  function* tries(done) {
    const left = units.filter((u) => !done.some((d) => d.u === u)), at = done.length ? done.at(-1).raw : base, got = yield* count(left.map((u) => [...done.map((d) => d.u), u]));
    spent += left.length;
    return left.map((u, order) => {
      if (got[order].bad) return { u, order, bad: true, lack: [] };
      const e = compare(got[order], base), lack = shortOf(asks(u), e);
      return { u, order, raw: got[order], lack, off: e.broken, gain: gain(got[order], at) };
    });
  }
  // Сначала то, что ничего не ломает, потом по пользе. Зашли в тупик, возвращаемся на шаг.
  function* go(done) {
    if (done.length > best.length && !done.at(-1).off.length) best = done;
    if (done.length === units.length) return !done.length || !done.at(-1).off.length;
    if (spent >= MOST) return false;
    const rows = (yield* tries(done)).filter((r) => !r.bad && !r.lack.length).sort((a, b) => !!a.off.length - !!b.off.length || b.gain - a.gain || a.order - b.order);
    for (const r of rows) {
      const next = [...done, r], key = keyOf(next);
      if (dead.has(key)) continue;
      if (yield* go(next)) return true;
      dead.add(key);
    }
    return false;
  }
  yield* go([]);
  const stuck = best.length < units.length ? (yield* tries(best)).map((r) => ({ u: r.u, bad: !!r.bad, lack: r.lack.length ? r.lack : r.off || [] })) : [];
  return { path: best, stuck };
}
module.exports = { arrange, unaided, shortOf, ATTRS };
