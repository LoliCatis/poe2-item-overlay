"use strict";
const test = require("node:test"), assert = require("node:assert");
const { plans, held } = require("../src/upgrade");

const pct = (a, b) => (a / b - 1) * 100, sheet = (o) => ({ spirit: o.Spirit, life: o.Life, fire: o.FireResist, cold: o.ColdResist, lightning: o.LightningResist, chaos: o.ChaosResist, full: { fire: 75, cold: o.ColdResist, lightning: 75 }, cap: { fire: 75, cold: 75, lightning: 75 } });
const against = (a, b) => ({ damage: pct(a.CombinedDPS, b.CombinedDPS), hit: pct(a.HitDPS, b.HitDPS), boss: 0, life: pct(a.TotalEHP, b.TotalEHP), speed: 0, broken: [], was: sheet(b), now: sheet(a) });

// Движок понарошку: вещь даёт свои числа, руна ледника холод, остальное ничего. Холод выше 75 пользы не даёт.
const G = "Greater Glacial Rune", OLD = "Glacial Rune";
function engine(gear, { cold = 40, asked = [] } = {}) {
  return (s) => {
    asked.push(s);
    let dps = 1000, ehp = 1000, c = cold, spirit = 100;
    if (!s.strip?.includes("Gloves") && !s.items.some((i) => i.place === "Gloves")) c += 10; // старая руна в перчатках
    for (const i of s.items) { const g = gear[i.id] || {}; dps *= 1 + (g.dps || 0); ehp *= 1 + (g.ehp || 0); c += g.cold || 0; spirit += g.spirit || 0; }
    for (const r of Object.values(s.runes).flat()) c += r === G ? 14 : r === OLD ? 10 : 0;
    if (s.gem) dps *= 1.05;
    for (const n of s.nodes || []) dps *= 1 + n / 100;
    ehp *= 1 + Math.min(75, c) / 100;
    const o = { CombinedDPS: dps, HitDPS: dps, BossDPS: dps, TotalEHP: ehp, Life: 1000, Spirit: spirit, FireResist: 75, ColdResist: Math.min(75, c), LightningResist: 75, ChaosResist: 0 };
    return { ...o };
  };
}
function run(q, count) {
  const g = plans(q, (a, b) => against(a, b));
  let step = g.next();
  while (!step.done) { step = g.next(step.value.list.map((s) => count(s))); }
  return step.value;
}
const worn = [{ place: "Helmet", slot: "helmet", name: "Шлем", empty: 1, runes: [] }, { place: "Gloves", slot: "gloves", name: "Перчатки", empty: 0, runes: [OLD] }, { place: "Ring 1", slot: "ring", name: "Кольцо", empty: 0, runes: [] }];
const thing = (id, place, slot, e, empty = 0) => ({ id, place, slot, name: `Вещь ${id}`, old: "старая", empty, comfort: [], special: [], again: 0, e: { damage: 0, life: 0, ...e } });
const Q = { worn, tier: "greater", min: 2 };

test("план: вещь, руны в пустое гнездо и поверх занятого, итог измерен вместе", () => {
  const r = run({ ...Q, list: [thing(1, "Ring 1", "ring", { damage: 10 })] }, engine({ 1: { dps: 0.1 } }, { cold: 30 }));
  assert.deepEqual(r.steps.map((s) => s.kind).sort(), ["runes", "runes", "wear"]);
  const over = r.steps.find((s) => s.place === "Gloves");
  assert.equal(over.over[0].from, "Руна ледника");
  assert.equal(over.over[0].en, G);
  // Произведение шагов равно итогу, а не их сумма.
  for (const k of ["damage", "life"]) assert.ok(Math.abs(r.steps.reduce((n, s) => n * (1 + s.e[k] / 100), 1) - (1 + r.sum[k] / 100)) < 1e-6, k);
});
test("план: занятое гнездо не трогаем, если новая руна почти ничего не даст", () => {
  const r = run({ ...Q, list: [] }, engine({}, { cold: 70 }));
  assert.ok(!r.steps.some((s) => s.over?.length));
});
test("план: вещь, которая отнимает дух, не советуем ни в одном режиме", () => {
  for (const aim of ["even", "glass"]) assert.ok(!run({ ...Q, aim, list: [thing(1, "Ring 1", "ring", { damage: 30 })] }, engine({ 1: { dps: 0.3, spirit: -33 } })).steps.some((s) => s.id === 1), aim);
});
test("«Стеклянная пушка»: живучестью платит только она, называет цену и не заходит за предел", () => {
  const list = [thing(1, "Ring 1", "ring", { damage: 30, life: -20 })], gear = engine({ 1: { dps: 0.3, ehp: -0.2 } });
  assert.ok(!run({ ...Q, list }, gear).steps.some((s) => s.id === 1));
  const g = run({ ...Q, aim: "glass", list }, gear);
  assert.ok(g.steps.some((s) => s.id === 1));
  assert.ok(g.price.life < -15 && g.price.damage > 25);
  assert.ok(!run({ ...Q, aim: "glass", list }, engine({ 1: { dps: 0.3, ehp: -0.6 } })).steps.some((s) => s.id === 1));
});
test("план: вещь с пустым гнездом получает руны сразу", () => {
  const r = run({ ...Q, list: [thing(1, "Gloves", "gloves", { damage: 20 }, 2)] }, engine({ 1: { dps: 0.2 } }, { cold: 20 }));
  const w = r.steps.find((s) => s.id === 1);
  assert.equal(w.put.reduce((n, x) => n + x.n, 0), 2);
  assert.ok(!w.over.length);
});
test("план: поддержка и таланты считаются поверх всего остального", () => {
  const r = run({ ...Q, list: [], gem: { name: "Новая", instead: "Старая", ask: { group: 1, at: 2, id: "x" } }, nodes: [3, 4] }, engine({}));
  assert.ok(r.steps.some((s) => s.kind === "gem" && Math.round(s.e.damage) === 5));
  assert.deepEqual(r.later.map((x) => Math.round(x.e.damage)), [3, 4]);
});
test("план: нечего менять, пусто и без ошибок", () => {
  const r = run({ ...Q, worn: [], list: [] }, engine({}));
  assert.deepEqual([r.steps, r.sum], [[], null]);
});
test("какие руны стоят: из файла по имени, из игры по строкам, непонятные не трогаем", () => {
  assert.deepEqual(held({ slot: "gloves", runes: [OLD] }), [OLD]);
  assert.equal(held({ slot: "gloves", runes: ["Legacy of Something"] }), null);
  assert.equal(held({ slot: "gloves", mods: [{ ref: "такого нет", value: 5, rune: true }] }), null);
  assert.deepEqual(held({ slot: "ring" }), []);
});
test("стеклянная пушка берёт живучесть, если урон от этого не падает", () => {
  const q = (e) => ({ ...Q, aim: "glass", list: [thing(1, "Ring 1", "ring", e)] }), has = (r) => r.steps.some((s) => s.id === 1);
  assert.ok(has(run(q({ damage: 0, life: 20 }), engine({ 1: { ehp: 0.2 } }))));
  assert.ok(!has(run(q({ damage: -5, life: 20 }), engine({ 1: { dps: -0.05, ehp: 0.2 } }))));
  const two = run({ ...Q, aim: "glass", list: [thing(1, "Ring 1", "ring", { life: 20 }), thing(2, "Ring 1", "ring", { damage: 5 })] }, engine({ 1: { ehp: 0.2 }, 2: { dps: 0.05 } }));
  assert.ok(two.steps.some((s) => s.id === 2)); // урон по-прежнему главнее
});
// Ловкость: надетому луку хватает, новому нужно 130, кольцо даёт 30. Мана: сколько секунд стрельбы.
function dressing(list, gear, q = {}) {
  const need = (s) => Math.max(90, ...s.items.map((i) => gear[i.id].need || 0)), dex = (s) => 100 + s.items.reduce((n, i) => n + (gear[i.id].dex || 0), 0);
  const count = engine(gear, { cold: 75 }), g = plans({ ...Q, worn: [...worn.slice(1), { place: "Weapon 1", slot: "bow", name: "Лук", empty: 0, runes: [] }], list, ...q }, (a, b) => { const e = against(a, b), lack = a.need - a.dex; e.now.dex = a.dex; e.was.dex = b.dex; e.now.mana = { seconds: a.mana }; e.was.mana = { seconds: b.mana }; return { ...e, broken: lack > 0 && b.need <= b.dex ? [`${lack} ловкости`] : [] }; });
  let s = g.next();
  while (!s.done) s = g.next(s.value.list.map((x) => ({ ...count(x), need: need(x), dex: dex(x), mana: 60 + x.items.reduce((n, i) => n + (gear[i.id].mana || 0), 0) })));
  return s.value;
}
const bow130 = { ...thing(1, "Weapon 1", "bow", { damage: 30 }), asks: [{ key: "dex", need: 130, own: 0 }] };
test("план: кольцо, которое даёт ловкость, идёт раньше лука, которому она нужна", () => {
  const r = dressing([bow130, thing(2, "Ring 1", "ring", { damage: 8 })], { 1: { dps: 0.3, need: 130 }, 2: { dps: 0.08, dex: 30 } });
  assert.deepEqual(r.steps.map((s) => s.id), [2, 1]);
  assert.ok(r.steps.every((s) => !s.e.broken.length && !s.off.length));
  assert.deepEqual(r.stuck, []);
});
test("план: сильный лук, на который не хватает ловкости, не советуем, но говорим, сколько не хватает", () => {
  const r = dressing([bow130], { 1: { dps: 0.3, need: 130 } });
  assert.ok(!r.steps.some((s) => s.id === 1));
  assert.deepEqual(r.stuck, [{ id: 1, name: "Вещь 1", slot: "bow", place: "Weapon 1", lack: ["30 ловкости"] }]);
});
test("план: лук не помогает надеть сам себя", () => {
  const r = dressing([{ ...bow130, asks: [{ key: "dex", need: 130, own: 40 }] }], { 1: { dps: 0.3, need: 130, dex: 40 } });
  assert.ok(!r.steps.some((s) => s.id === 1));
  assert.deepEqual(r.stuck.map((x) => x.lack), [["30 ловкости"]]);
});
test("план: вещь, с которой кончается мана, не советуем, как и на карточке", () => {
  for (const aim of ["even", "glass"]) {
    assert.ok(!dressing([thing(1, "Ring 1", "ring", { damage: 30 })], { 1: { dps: 0.3, mana: -40 } }, { aim }).steps.some((s) => s.id === 1), aim);
    assert.ok(dressing([thing(1, "Ring 1", "ring", { damage: 30 })], { 1: { dps: 0.3, mana: -20 } }, { aim }).steps.some((s) => s.id === 1), aim);
  }
});
