"use strict";
// Персонаж, гайд и свои билды: у каждого свои советы, а вещи, отметки и числа персонажа общие.
const test = require("node:test");
const assert = require("node:assert/strict");
const { parseItem } = require("../src/item");
const { judge } = require("../src/judge");
const { rank, remember } = require("../src/seen");
const { createExact } = require("../src/exact");
const { worthOf } = require("../src/room");
const { DEFAULT_PROFILE: P, WEIGHTS, weightsFor, worthWeights } = require("../src/build");
const { cleanBuilds, choose, add, rename, remove, title, prefsOf, createOthers } = require("../src/builds");

const ring = (name, ...mods) => parseItem(["Item Class: Rings", "Rarity: Rare", name, "Gold Ring", "--------", "Item Level: 70", "--------", ...mods].join("\n"));
const LIGHT = "Adds # to # Lightning damage to Attacks", COLD = "Adds # to # Cold damage to Attacks";

test("без гайда польза свойств берётся из расчёта на персонаже и меняется с тем, что важнее", () => {
  const worth = { ring: { [LIGHT]: { damage: 0, life: 0 }, [COLD]: { damage: 12, life: 0 }, "#% increased Lightning Damage": { damage: 3, life: 0 }, "# to Evasion Rating": { damage: 0, life: 6 } } };
  const w = weightsFor("ring", { ...P, worth });
  assert.equal(w[COLD], 10);
  assert.equal(w[LIGHT], 0, "Fubgun ставит молнии 9, а этому персонажу она ничего не даёт");
  assert.equal(weightsFor("ring", { ...P, worth, target: "leveling" })[LIGHT], WEIGHTS.ring[LIGHT]);
  assert.ok(weightsFor("ring", { ...P, worth, focus: "life" })["# to Evasion Rating"] > weightsFor("ring", { ...P, worth, focus: "damage" })["# to Evasion Rating"]);
  assert.ok(w["#% to Cold Resistance"] > w["#% to Fire Resistance"], "слабое сопротивление важнее");
});
test("на бедном месте мелочь не становится самой важной", () => {
  assert.deepEqual(worthWeights({ a: { damage: 1, life: 0 }, b: { damage: 0.1, life: 0 } }), { a: 2.5, b: 0 });
});
test("из двух колец берём то, где свойство полезнее", () => {
  assert.deepEqual(worthOf([{ slot: "ring", worth: { a: { damage: 1, life: 5 } } }, { slot: "ring", worth: { a: { damage: 3, life: 2 } } }, { slot: "belt" }]), { ring: { a: { damage: 3, life: 5 } } });
});
test("непосчитанное не называем ненужным, а балл без расчёта не выдумываем", () => {
  const item = ring("New", "Adds 3 to 41 Lightning Damage to Attacks", "+60 to maximum Life");
  const blind = judge(item, P), stat = (r) => r.stats.find((s) => s.ref === LIGHT);
  assert.deepEqual([stat(blind).label, blind.score, blind.label], ["Не посчитал", null, "Не посчитал"]);
  assert.equal(rank([{ id: 1, item }], P, [])[0].advice.label, "Недостаточно данных");
  const known = judge(item, { ...P, worth: { ring: { [LIGHT]: { damage: 0, life: 0 } } } });
  assert.equal(stat(known).label, "Не нужно");
  assert.ok(known.score > 0);
});
test("гайд без своих важностей не подставляет чужие", () => {
  const worth = { ring: { [LIGHT]: { damage: 0, life: 0 } } };
  assert.deepEqual(weightsFor("ring", { ...P, worth, target: "farmer" }), weightsFor("ring", { ...P, worth }));
});

test("у каждого билда свои настройки, при переключении они не теряются", () => {
  let p = { ...P, focus: "life", keep: ["speed"], skill: "Barrage", pins: ["Belt"] };
  const a = add(p, "Ледяной выстрел", "ice.xml");
  p = a.profile;
  assert.deepEqual([prefsOf(p, a.id).skill, prefsOf(p, a.id).pins, prefsOf(p, a.id).keep], ["", [], ["speed"]]);
  p = choose(p, a.id);
  assert.deepEqual([p.target, p.skill, p.focus], [a.id, "", "life"]);
  p = { ...p, focus: "damage", keep: [] };
  p = choose(p, "me");
  assert.deepEqual([p.focus, p.keep, p.skill, p.pins], ["life", ["speed"], "Barrage", ["Belt"]]);
  p = choose(p, a.id);
  assert.deepEqual([p.focus, p.keep], ["damage", []]);
  assert.match(add(p, "Ещё раз", "ice.xml").error, /уже есть/);
  p = rename(p, a.id, "  Лёд ");
  assert.equal(title(p), "Лёд");
  p = remove(p, a.id);
  assert.deepEqual([p.target, p.own, p.focus, p.skill], ["me", [], "life", "Barrage"]);
  assert.equal(choose(p, "нет такого"), p);
});
test("старый профиль становится «Моим персонажем», испорченный список не мешает", () => {
  const same = (x) => x;
  assert.deepEqual(cleanBuilds({ stage: "farmer" }, same), { own: [], target: "me", kept: {} });
  const raw = { target: "b7", own: [{ id: "b1", name: "А" }, { id: "b1", name: "Б" }, { id: "x", name: "В" }, null, { id: "b2", name: " " }], kept: { b1: { focus: "life" }, b9: {}, leveling: 5 } };
  const c = cleanBuilds(raw, same);
  assert.deepEqual([c.own, c.target, Object.keys(c.kept), c.kept.b1.focus], [[{ id: "b1", name: "А", file: "" }], "me", ["b1"], "life"]);
});

test("лишнюю здесь вещь оставляем другому билду, нужную здесь не трогаем", () => {
  const worn = [{ ...ring("Old", "+50 to maximum Life"), place: "Ring 1" }, { ...ring("Old2", "+50 to maximum Life"), place: "Ring 2" }];
  const go = (damage, kind, sure = true) => rank(remember([], ring("New", "+20 to maximum Life")), P, worn, { unread: [] }, () => ({ exact: true, missed: [], places: ["Ring 1", "Ring 2"].map((place) => ({ place, damage, life: 0, speed: 0, broken: [] })) }), () => [{ name: "Лёд", kind, damage: 8, life: 0, sure }])[0].advice;
  assert.deepEqual([go(-9, "better").label, go(-9, "better").why], ["На потом", "пригодится билду «Лёд»: урон +8%"]);
  assert.match(go(-9, "better", false).why, /^похоже, /);
  assert.match(go(-60, "better").why, /^(Сейчас рискованно: .*В запас: )?пригодится/);
  assert.equal(go(-9, "trade").label, "Хуже надетой");
  assert.equal(go(9, "better").label, "Надень");
});

test("пустое место в другом билде не повод хранить вещь, а опасность из совета не исчезает", () => {
  const worn = [{ ...ring("Old", "+50 to maximum Life"), place: "Ring 1" }, { ...ring("Old2", "+50 to maximum Life"), place: "Ring 2" }];
  const go = (life, other) => rank(remember([], ring("New", "+20 to maximum Life")), P, worn, { unread: [] }, () => ({ exact: true, missed: [], places: ["Ring 1", "Ring 2"].map((place) => ({ place, damage: 20, life, speed: 0, broken: [] })) }), () => [{ name: "Лёд", kind: "better", damage: 8, life: 0, sure: true, ...other }])[0].advice;
  assert.equal(go(-30, { free: true }).label, "Рискованно");
  assert.deepEqual([go(-30).label, go(-30).why], ["На потом", "Сейчас рискованно: урон +20%, живучесть −30%. В запас: пригодится билду «Лёд»: урон +8%"]);
});
test("полезное свойство с малым значением не подписываем «Говно», а вес не тонет рядом с самым сильным", () => {
  const LEVEL = "# to Level of all Projectile Skills", worth = { ring: { [COLD]: { damage: 62, life: 0, at: 30 }, [LEVEL]: { damage: 10, life: 0, at: 3 }, [LIGHT]: { damage: 15, life: 0, at: 20 } } };
  const w = worthWeights(worth.ring);
  assert.deepEqual([w[COLD], w[LIGHT], w[LEVEL]], [10, 10, 6.7]);
  const grade = (n) => judge(ring("New", `+${n} to Level of all Projectile Skills`, `Adds ${n} to ${n} Lightning Damage to Attacks`), { ...P, worth }).stats.find((s) => s.ref === LIGHT).grade;
  assert.equal(grade(4), "mid", "четверть хорошего значения даёт +3% урона");
  assert.equal(grade(1), "trash");
});

const base = { CombinedDPS: 1000, TotalEHP: 1000 };
function fakes() {
  const loads = [], children = [];
  const spawn = () => {
    let say, exit;
    const child = { dead: false, on: (e, f) => { if (e === "message") say = f; else exit = f; }, kill() { child.dead = true; exit(0); },
      postMessage: (q) => setImmediate(() => {
        if (child.dead) return;
        if (q.cmd === "load") loads.push(q.xml);
        child.xml = q.cmd === "load" ? q.xml : child.xml;
        say({ id: q.id, ...(q.cmd === "load" ? (q.xml === "плохой" ? { error: "не загрузился" } : { base, skill: "x", skills: [], unknown: [] }) : q.cmd === "swap" ? { base, own: {}, unknown: [], slots: { "Ring 1": { CombinedDPS: child.xml === "лёд" ? 1100 : 900, TotalEHP: 1000 } } } : {}) });
      }) };
    children.push(child);
    return child;
  };
  return { loads, children, spawn };
}
const until = async (f) => { for (let i = 0; i < 500; i++) { if (f()) return; await new Promise((r) => setTimeout(r, 2)); } throw new Error("не дождался"); };
const source = (id, xml, more) => ({ id, name: id, file: `${id}.xml`, time: 1, penalty: -50, skill: "", focus: "even", min: 2, read: () => xml, ...more });

test("вторым движком примеряем вещь в каждом билде, сломанный пропускаем, без дела закрываемся", async () => {
  const f = fakes(), one = ring("One", "+20 to maximum Life"), two = ring("Two", "+30 to maximum Life");
  let others;
  const x = createExact({ spawn: f.spawn, log() {}, changed: () => others.step() });
  others = createOthers(x, { idle: 20 });
  const engine = { root: "r", library: "l" }, list = [source("b1", "лёд"), source("b2", "плохой"), source("b3", "огонь")];
  others.update(engine, list, [one]);
  assert.deepEqual(others.of(one), []);
  await until(() => !others.state().busy);
  assert.deepEqual(others.of(one).map((o) => [o.id, o.kind, Math.round(o.damage)]), [["b1", "better", 10], ["b3", "worse", -10]]);
  assert.deepEqual(others.state().failed, ["b2"]);
  // Окно зовёт update чаще, чем длится ожидание: закрыться это не мешает.
  const often = setInterval(() => others.update(engine, list, [one]), 5);
  await until(() => f.children.every((c) => c.dead)).finally(() => clearInterval(often));
  assert.equal(others.of(one).length, 2, "ответы остались");
  others.update(engine, list.map((b) => ({ ...b, filled: ["Ring 2"] })), [one]);
  assert.equal(others.of(one)[0].free, true);
  // Новая вещь поднимает движок снова, старую второй раз не считаем.
  const before = f.loads.length;
  others.update(engine, list, [one, two]);
  await until(() => others.of(two).length === 2);
  assert.equal(f.loads.length, before + 2);
  // Билд пересохранили: прежние ответы ему уже не подходят.
  others.update(null, [source("b1", "лёд", { time: 2 })], [one, two]);
  assert.deepEqual(others.of(one), []);
});
