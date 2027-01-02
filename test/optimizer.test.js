"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { candidates, search } = require("../src/optimizer");

// Ненастоящий движок: урон перемножается, живучесть зависит от самого слабого сопротивления, как у персонажа с дырой.
const WAS = { damage: 1000, boss: 500, endure: 1000, fire: 75, cold: 27, lightning: 75, rate: 2, run: 0, arrows: 1, mana: { net: -10 } };
const hurt = (n) => 1 - 0.006 * (75 - Math.min(75, n.fire, n.cold, n.lightning));
function measure(items) {
  const now = { ...WAS, mana: { ...WAS.mana } };
  let damage = 1, life = 1, dex = 0;
  for (const { s } of items) {
    damage *= 1 + (s.damage || 0) / 100; life *= 1 + (s.life || 0) / 100; dex += s.dex || 0; now.mana.net += s.mana || 0; now.rate += s.rate || 0;
    for (const k of ["fire", "cold", "lightning"]) now[k] += s[k] || 0;
  }
  life *= hurt(now) / hurt(WAS);
  Object.assign(now, { damage: 1000 * damage, boss: 500 * damage, endure: 1000 * life });
  return { damage: (damage - 1) * 100, life: (life - 1) * 100, broken: dex < 0 ? [`${-dex} ловкости`] : [], was: WAS, now };
}
let id = 0;
const thing = (slot, s, place = slot) => ({ id: ++id, name: `${slot} ${id}`, slot, place, s });
const ranked = (...list) => list.map((x) => ({ ...x, sure: { level: "high" }, compare: { place: x.place, name: "старая", comfort: [], special: [], exact: measure([x]) } }));
function solve(list, rules, pins) {
  const by = new Map(list.map((x) => [x.id, x])), { list: pool } = candidates(ranked(...list), pins), g = search(pool, rules);
  const count = (s) => measure(s.items.map((i) => by.get(i.id)));
  let step = g.next(), asked = 0;
  while (!step.done) { asked += step.value.list.length; step = g.next(step.value.list.map(count)); }
  return { ...step.value, asked };
}
const best = (r, mode) => r.list.find((x) => x.modes.includes(mode));
const ids = (x) => x?.items.map((i) => i.id).sort((a, b) => a - b);

test("две вещи, вредные по одной, находятся вместе", () => {
  const ring = thing("ring", { damage: -4, life: 3, fire: -50, cold: 40 }), amulet = thing("amulet", { damage: 1, life: -3, fire: 50 });
  const r = solve([ring, amulet]);
  assert.ok(measure([ring]).life + measure([ring]).damage < 0);
  assert.deepEqual(ids(best(r, "Баланс")), [ring.id, amulet.id]);
});
test("подбор находит то же, что полный перебор", () => {
  // Простой повторяемый счётчик вместо случайных чисел.
  let seed = 7;
  const rnd = (a, b) => { seed = (seed * 48271) % 2147483647; return a + (seed % (b - a + 1)); };
  for (let round = 0; round < 25; round++) {
    const places = ["bow", "amulet", "belt", "boots"], list = places.flatMap((p) => [0, 0].map(() => thing(p, { damage: rnd(-8, 9), life: rnd(-9, 9), cold: rnd(-10, 25), fire: rnd(-20, 10) })));
    const score = (items) => { const e = measure(items), low = (n) => Math.min(n.fire, n.cold, n.lightning); return e.life <= -10 || e.damage <= -10 ? -99 : e.damage + e.life + (low(e.now) - 27) * 0.4 - items.length * 1.5; };
    let top = 3, sets = [[]];
    for (const p of places) sets = sets.flatMap((s) => [s, ...list.filter((x) => x.slot === p).map((x) => [...s, x])]);
    for (const s of sets) if (s.length) top = Math.max(top, score(s));
    const got = best(solve(list), "Баланс"), found = got ? score(got.items.map((i) => list.find((x) => x.id === i.id))) : 3;
    assert.ok(found > top - 0.01, `раунд ${round}: ${found} против ${top}`);
  }
});
test("условия: закреплённая вещь, сопротивления, мана, скорость атаки и требования", () => {
  const bow = thing("bow", { damage: 20, rate: -0.2 }), cold = thing("amulet", { life: 8, fire: -20, cold: 20 }), drain = thing("belt", { life: 9, mana: -5 });
  assert.deepEqual(ids(best(solve([bow, cold, drain]), "Баланс")), [bow.id, cold.id, drain.id]);
  assert.deepEqual(ids(best(solve([bow, cold, drain], {}, ["bow"]), "Баланс")), [cold.id, drain.id]);
  assert.deepEqual(ids(best(solve([bow, cold, drain], { hold: ["resists", "mana"] }), "Баланс")), [bow.id]);
  assert.deepEqual(ids(best(solve([bow, cold, drain], { keep: ["speed"] }), "Баланс")), [cold.id, drain.id]);
  assert.deepEqual(ids(best(solve([bow, cold, drain]), "Без потери скорости атаки")), [cold.id, drain.id]);
  // Сапоги забирают ловкость, перчатки возвращают: вместе можно, по одной нельзя.
  const boots = thing("boots", { life: 12, dex: -5 }), gloves = thing("gloves", { dex: 10, life: 1 });
  assert.deepEqual(ids(best(solve([boots]), "Баланс")), undefined);
  assert.deepEqual(ids(best(solve([boots, gloves]), "Баланс")), [boots.id, gloves.id]);
});
test("одно кольцо не надевается на обе руки", () => {
  const ring = thing("ring", { damage: 10 }, "Ring 1"), twin = { ...ranked(ring)[0] };
  twin.compare.other = { ...twin.compare, place: "Ring 2" };
  const { list } = candidates([twin]), g = search(list);
  let step = g.next();
  while (!step.done) { for (const s of step.value.list) assert.equal(s.items.length, 1); step = g.next(step.value.list.map(() => measure([ring]))); }
  assert.equal(step.value.list[0].items.length, 1);
});
test("если ничего не лучше, так и говорим", () => {
  const r = solve([thing("belt", { damage: -3 }), thing("bow", { damage: 1, rate: -0.1 })]);
  assert.deepEqual(r.list, []);
  assert.equal(r.none.length, 5);
});
test("комплект-размен не прячется, его цена написана рядом, границу потерь выбирает игрок", () => {
  // Такую пару правило цены однажды спрятало: урон −7%, живучесть +11%, холод 27 → 40.
  const ring = thing("ring", { damage: -7, life: 1, cold: 13 }), amulet = thing("amulet", { life: 6 });
  const r = solve([ring, amulet]), found = best(r, "Закрыть сопротивления");
  assert.deepEqual(ids(found), [ring.id, amulet.id]);
  assert.match(found.price.join(), /урон по боссу −7%/);
  const heavy = thing("bow", { damage: 60, life: -12 });
  assert.equal(solve([heavy]).list.length, 0);
  assert.deepEqual(ids(solve([heavy], { risk: 20 }).list[0]), [heavy.id]);
});
test("вещь, которая поднимает самую слабую стихию, доходит до подбора", () => {
  const strong = [1, 2].flatMap((n) => [thing("belt", { damage: 20 + n }), thing("belt", { life: 20 + n }), thing("belt", { fire: -60, lightning: -60, cold: 48, life: 10 + n })]);
  const cold = thing("belt", { cold: 15, fire: -25, damage: -3, life: -3 });
  assert.ok(candidates(ranked(...strong, cold)).list.some((x) => x.id === cold.id));
});
test("граница потерь действует и на обычный выстрел: вместо лучшего на вид берём следующий честный", () => {
  const trap = thing("bow", { damage: 15 }), fair = thing("bow", { damage: 9 }), by = new Map([[trap.id, trap], [fair.id, fair]]);
  const { list } = candidates(ranked(trap, fair)), g = search(list);
  let step = g.next();
  while (!step.done) step = g.next(step.value.list.map((s) => { const x = by.get(s.items[0].id); return { ...measure([x]), ...(step.value.final ? { hit: x === trap ? -30 : 9 } : {}) }; }));
  assert.deepEqual(step.value.list.map((x) => ids(x)), [[fair.id]]);
});
test("сомнение в вещи и потеря особого свойства видны у комплекта", () => {
  const bow = thing("bow", { damage: 30 }), belt = thing("belt", { life: 9 }), [a, b] = ranked(bow, belt);
  a.compare.sure = { level: "medium", text: "не понято свойство надетого" };
  a.compare.special = ["Твои стрелы раздваиваются"];
  const by = new Map([[bow.id, bow], [belt.id, belt]]), g = search(candidates([a, b]).list);
  let step = g.next();
  while (!step.done) step = g.next(step.value.list.map((s) => measure(s.items.map((i) => by.get(i.id)))));
  const both = best(step.value, "Баланс");
  assert.equal(both.items.length, 2);
  assert.deepEqual([both.sure.level, both.special], ["medium", ["Твои стрелы раздваиваются"]]);
  assert.match(both.sure.text, /не понято свойство надетого/);
  assert.equal(best(solve([thing("belt", { life: 9 })]), "Баланс").sure.level, "high");
});
test("вещь, которой не хватает ловкости, участвует: её может дать другая. Чего не хватает по уровню, считаем отдельно", () => {
  const boots = thing("boots", { life: 14, dex: -5 }), ring = thing("ring", { dex: 10, life: -1 });
  const crowd = ["belt", "amulet", "gloves", "bow", "helmet"].map((p) => thing(p, { life: 3 })), by = new Map([boots, ring, ...crowd].map((x) => [x.id, x]));
  const full = (items) => { const e = measure(items), dex = items.reduce((n, i) => n + (i.s.dex || 0), 0); return { ...e, was: { ...e.was, dex: 100 }, now: { ...e.now, dex: 100 + dex } }; };
  const rows = ranked(boots, ring, ...crowd).map((r) => ({ ...r, need: r.id === boots.id ? "требуется 5 ловкости" : "", compare: { ...r.compare, exact: full([by.get(r.id)]) } }));
  const high = { ...ranked(thing("belt", { life: 50 }))[0], need: "требуется 80 уровень", early: true };
  const { list, early, skipped } = candidates([...rows, high]), g = search(list);
  let step = g.next();
  while (!step.done) step = g.next(step.value.list.map((s) => full(s.items.map((i) => by.get(i.id)))));
  const names = ids(best(step.value, "Баланс"));
  assert.ok(names.includes(boots.id) && names.includes(ring.id));
  assert.deepEqual([early, skipped], [1, 0]);
});
test("своя прибавка не помогает надеть вещь, а прибавка другой вещи помогает", () => {
  const plate = thing("body_armour", { life: 12 }), ring = thing("ring", { life: 3 }), by = new Map([[plate.id, plate], [ring.id, ring]]);
  const str = { [plate.id]: 25, [ring.id]: 10 }, full = (items) => { const e = measure(items); return { ...e, was: { ...e.was, str: 101 }, now: { ...e.now, str: 101 + items.reduce((n, i) => n + str[i.id], 0) } }; };
  const go = (...list) => {
    const rows = ranked(...list).map((r) => ({ ...r, asks: r.id === plate.id ? [{ key: "str", need: 105, own: 25 }] : [], compare: { ...r.compare, exact: full([by.get(r.id)]) } })), g = search(candidates(rows).list);
    let step = g.next();
    while (!step.done) step = g.next(step.value.list.map((s) => full(s.items.map((i) => by.get(i.id)))));
    return ids(best(step.value, "Баланс"));
  };
  assert.equal(go(plate), undefined);
  assert.deepEqual(go(plate, ring), [plate.id, ring.id]);
});
test("сомнительный лук не съедает все проверки: честный комплект находится и за ним", () => {
  const bow = thing("bow", { damage: 60 }), rest = ["belt", "amulet", "gloves", "boots", "helmet"].flatMap((p) => [thing(p, { life: 4 }), thing(p, { life: 3 })]);
  for (const told of [true, false]) { // известно ли заранее, что обычный выстрел с ним слабее
    const by = new Map([bow, ...rest].map((x) => [x.id, x])), rows = ranked(bow, ...rest);
    if (told) rows[0].compare.exact.hit = -30;
    const g = search(candidates(rows).list);
    let step = g.next();
    while (!step.done) step = g.next(step.value.list.map((s) => { const e = measure(s.items.map((i) => by.get(i.id))); return step.value.final ? { ...e, hit: s.items.some((i) => i.id === bow.id) ? -30 : e.damage } : e; }));
    const found = ids(best(step.value, "Баланс"));
    assert.ok(found && !found.includes(bow.id), String(told));
  }
});

test("TC-12: пара, где каждая вещь одна хуже, а вместе чуть лучше, названа отдельно и одна", () => {
  // Числа из базы знаний: −42 и −302 живучести поодиночке, +158 вместе при 5131.
  const was = { ...WAS, fire: 60, cold: 60, lightning: 60 }, pct = (n) => (n / 5131) * 100, a = thing("amulet", {}), b = thing("ring", {}), c = thing("belt", {});
  const now = { [a.id]: { ...was, fire: 50, cold: 70 }, [b.id]: { ...was, fire: 70, cold: 50 }, [c.id]: was };
  const run = (pair, belt, spirit = 0, cost = {}) => {
    const count = (items) => {
      const on = (x) => items.some((i) => i.id === x.id), two = on(a) && on(b);
      const life = (two ? pct(pair) : on(a) ? pct(-42) : on(b) ? pct(-302) : 0) + (on(c) ? belt : 0), n = two || !(on(a) || on(b)) ? was : now[on(a) ? a.id : b.id];
      return { damage: 0, hit: 0, life, broken: [], was: { ...was, spirit: 100 }, now: { ...n, spirit: 100 - (on(a) ? spirit : 0), ...(two ? cost.now : {}) }, ...(two ? cost.e : {}) };
    };
    const rows = ranked(a, b, c).map((r) => ({ ...r, compare: { ...r.compare, exact: count([r]) } })), g = search(candidates(rows).list);
    let step = g.next();
    while (!step.done) step = g.next(step.value.list.map((s) => count(s.items)));
    return step.value.list;
  };
  const [only, ...rest] = run(158, -0.2);
  assert.deepEqual([only.faint, ids(only), only.modes, rest.length], [true, [a.id, b.id], ["Больше живучести"], 0]);
  assert.deepEqual(run(80, -0.2), [], "меньше 2,5% не называем");
  assert.deepEqual(run(158, -0.2, 33), [], "пару с потерей духа не называем");
  for (const e of [{ damage: -6.9, hit: -7.1 }, { damage: 0, hit: -2 }]) assert.deepEqual(run(200, -0.2, 0, { e }), [], "размен живучести на урон это не выигрыш");
  assert.deepEqual(run(200, -0.2, 0, { now: { cold: was.cold - 5 } }), [], "просело сопротивление");
  assert.equal(run(200, -0.2, 0, { e: { damage: -0.4, hit: -0.4 } }).length, 1, "незаметная потеря не мешает");
  // Пара уже внутри настоящего комплекта: второй раз её не называем. А рядом с чужим комплектом она идёт последней.
  assert.ok(run(400, 9).every((x) => !x.faint));
  assert.deepEqual(run(130, 9).map((x) => !!x.faint), [false, true]);
});
test("бюджет: набор не дороже предела и не хуже полного перебора, дорогая вещь не закрывает две дешёвые", () => {
  const plain = (damage, life) => ({ damage, life });
  const list = [thing("bow", plain(20, 0)), thing("bow", plain(14, 0)), thing("belt", plain(0, 12)), thing("amulet", plain(0, 11)), thing("boots", plain(3, 5)), thing("boots", plain(0, 9))], costs = new Map(list.map((x, i) => [x.id, [100, 40, 30, 30, 1, 60][i]]));
  const run = (budget) => { const by = new Map(list.map((x) => [x.id, x])), g = search(candidates(ranked(...list), [], costs).list, { budget }); let step = g.next(); while (!step.done) step = g.next(step.value.list.map((s) => { assert.ok(s.items.reduce((n, i) => n + i.cost, 0) <= budget); return measure(s.items.map((i) => by.get(i.id))); })); return best(step.value, "Баланс"); };
  const all = (k) => (k === list.length ? [[]] : all(k + 1).flatMap((r) => (r.some((y) => y.slot === list[k].slot) ? [r] : [r, [list[k], ...r]])));
  const score = (items) => { const e = measure(items); return e.damage + e.life - 1.5 * items.length; }, cost = (items) => items.reduce((n, x) => n + costs.get(x.id), 0);
  for (const budget of [1, 31, 61, 101, 130, 161, 300]) {
    const top = all(0).filter((s) => cost(s) <= budget).sort((a, b) => score(b) - score(a))[0], got = run(budget);
    assert.deepEqual(ids(got), top.map((x) => x.id).sort((a, b) => a - b), `бюджет ${budget}`);
    assert.equal(got.cost, cost(top));
  }
});
test("бюджет и по двенадцать похожих вещей на место: набор почти всегда тот же, что при полном переборе", () => {
  let seed = 11, missed = 0;
  const rnd = (a, b) => { seed = (seed * 48271) % 2147483647; return a + (seed % (b - a + 1)); }, places = ["ring", "belt", "boots"];
  for (let round = 0; round < 6; round++) {
    const list = places.flatMap((p) => Array.from({ length: 12 }, () => thing(p, { damage: rnd(-4, 6), life: rnd(-8, 9), cold: rnd(-15, 30), fire: rnd(-40, 25), lightning: rnd(-25, 25) })));
    const costs = new Map(list.map((x) => [x.id, Math.round(Math.exp(rnd(0, 60) / 10))])), by = new Map(list.map((x) => [x.id, x])), low = (n) => Math.min(n.fire, n.cold, n.lightning);
    const score = (items) => { const e = measure(items); return e.life <= -10 || e.damage <= -10 ? -99 : e.damage + e.life + (low(e.now) - 27) * 0.4 - 1.5 * items.length; }, cost = (items) => items.reduce((n, x) => n + costs.get(x.id), 0);
    let sets = [[]];
    for (const p of places) sets = sets.flatMap((s) => [s, ...list.filter((x) => x.slot === p).map((x) => [...s, x])]);
    for (const budget of [20, 60, 200, 1000]) {
      const top = Math.max(3, ...sets.filter((s) => s.length && cost(s) <= budget).map(score)), g = search(candidates(ranked(...list), [], costs).list.filter((x) => costs.get(x.id) <= budget), { budget });
      let step = g.next();
      while (!step.done) step = g.next(step.value.list.map((s) => measure(s.items.map((i) => by.get(i.id)))));
      const got = best(step.value, "Баланс");
      if (top - (got ? score(got.items.map((i) => by.get(i.id))) : 3) > 0.01) missed++;
    }
  }
  assert.ok(missed <= 1, `хуже перебора: ${missed} из 24`);
});
test("комплект идёт в том порядке, в котором его можно надеть", () => {
  const bow = thing("bow", { damage: 30, dex: -30 }), ring = thing("ring", { life: 3, dex: 30 });
  const got = best(solve([bow, ring]), "Баланс");
  assert.deepEqual(got.items.map((i) => i.id), [ring.id, bow.id]);
  assert.ok(got.items.every((i) => !i.off.length && !i.lack));
});
test("комплект, с которым кончается мана, не предлагаем и без отдельного условия", () => {
  const list = ranked(thing("bow", { damage: 30 })), run = (left) => {
    const g = search(candidates(list).list, {}); let s = g.next();
    while (!s.done) s = g.next(s.value.list.map(() => ({ damage: 30, life: 0, broken: [], was: { ...WAS, mana: { net: -10, seconds: 60 } }, now: { ...WAS, mana: { net: -30, seconds: left } } })));
    return s.value.list.length;
  };
  assert.deepEqual([run(20), run(40)], [0, 1]);
});
