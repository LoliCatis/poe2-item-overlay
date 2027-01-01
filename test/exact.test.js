"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { EventEmitter } = require("events");
const { parseItem } = require("../src/item");
const { parseBuild } = require("../src/pob");
const { toEnglish } = require("../src/english");
const { createExact, readSwap, weigh } = require("../src/exact");
const { rank, remember } = require("../src/seen");
const { DEFAULT_PROFILE: P } = require("../src/build");
const read = (f) => fs.readFileSync(path.join(__dirname, f), "utf8");
const ring = parseItem(read("ring-ru.txt")), bow = parseItem(read("bow-ru.txt"));

test("русская вещь переводится на язык Path of Building целиком", () => {
  const e = toEnglish(ring);
  assert.ok(e.head.includes("Ruby Ring"));
  assert.equal(e.mods[0][0], "+21% to Fire Resistance");
  assert.equal(e.mods[1][0], "Adds 2 to 35 Lightning damage to Attacks");
  assert.equal(e.mods[3][0], "18% increased rarity of items found");
  const b = toEnglish(bow);
  assert.ok(b.head.includes("Double Limb Bow") && b.quality === 20);
  assert.ok(b.mods.some((m) => m.some((l) => /^15% reduced attribute requirements$/i.test(l))));
  assert.equal(toEnglish({ ...ring, base: "Штука, которой нет", name: "Безымянное" }), null);
});
test("вывод из урона и живучести: размен не выдаём за улучшение, сломанный билд не советуем", () => {
  const w = (damage, life, more = {}) => weigh({ damage, life, speed: 0, ...more });
  assert.deepEqual([w(10, 0), w(0, 0.5), w(-8, 0), w(30, -5), w(10, -8), w(10, 0, { speed: -30 }), w(50, 5, { broken: ["3 силы"] })],
    ["better", "same", "worse", "better", "trade", "trade", "breaks"]);
});
test("точные числа меняют совет, а неточные честно помечены", () => {
  const worn = parseBuild(read("pob-sample.xml")).worn;
  const seen = [{ id: 1, item: ring }];
  const advice = (e) => { const r = rank(seen, P, worn, true, () => e)[0]; return [r.advice.label, r.compare.exact?.place, r.sure.level]; };
  const at = (one, two) => ({ exact: true, missed: [], places: [{ place: "Ring 1", speed: 0, broken: [], ...one }, { place: "Ring 2", speed: 0, broken: [], ...two }] });
  assert.deepEqual(advice(at({ damage: -5, life: 0 }, { damage: 12, life: 0 })), ["Надень", "Ring 2", "high"]);
  assert.deepEqual(advice(at({ damage: -5, life: 0 }, { damage: -9, life: -2 })).slice(0, 1), ["Хуже надетой"]);
  assert.deepEqual(advice(at({ damage: 20, life: 0, broken: ["12 силы"] }, { damage: -9, life: 0 })).slice(0, 2), ["Хуже надетой", "Ring 2"]);
  // Не понял одно свойство вещи или надетого: без твёрдых слов.
  const good = at({ damage: 12, life: 0 }, { damage: -9, life: 0 });
  assert.deepEqual(advice({ ...good, missed: ["странная строка"] }), ["Вероятно лучше", "Ring 1", "medium"]);
  assert.deepEqual(advice({ ...good, wornMissed: { "Ring 1": ["Strange line"] } }), ["Вероятно лучше", "Ring 1", "medium"]);
  // Непонятое на другой вещи этот совет не портит.
  assert.deepEqual(advice({ ...good, wornMissed: { "Ring 2": ["Strange line"], "Weapon 1": ["Strange line"] } }), ["Надень", "Ring 1", "high"]);
  assert.deepEqual(advice({ ...good, missed: ["раз", "два"] }).slice(0, 1), ["Предварительно интересно"]);
  assert.deepEqual(advice({ ...good, exact: false }).slice(0, 1), ["Предварительно интересно"]);
  assert.equal(advice({ error: "x" })[2], "low");
});
test("вещь не сошлась с числами игры, значит расчёт неточный", () => {
  const r = { base: { CombinedDPS: 100, TotalEHP: 100 }, slots: { "Weapon 1": { CombinedDPS: 150, TotalEHP: 100 } }, unknown: [] };
  const src = toEnglish(bow);
  assert.equal(readSwap(bow, src, { ...r, own: { phys: 78.5, ele: 100, aps: 1.15 } }).exact, true);
  assert.equal(readSwap(bow, src, { ...r, own: { phys: 60, ele: 100, aps: 1.15 } }).exact, false);
});
test("движок упал: окно продолжает работать, вопросы не повисают", async () => {
  const child = Object.assign(new EventEmitter(), { kill() {}, send() { setImmediate(() => child.emit("exit", 1)); } });
  let done;
  const changed = new Promise((r) => { done = r; });
  const x = createExact({ spawn: () => child, log() {}, changed: done });
  x.update({ root: "r", library: "l" }, { file: "f", time: 1, penalty: -50, worn: {}, read: () => "" }, [ring]);
  await changed;
  assert.equal(x.state().ready, false);
  assert.match(x.state().problem, /закрылся/);
  assert.equal(x.get(ring), null);
});
test("числа до и после, мана и босс: сверка с отдельным расчётом PoB Verdict на настоящем персонаже", () => {
  const o = (CombinedDPS, BossDPS, TotalEHP, Life, ManaPerSecondCost, ManaRegenRecovery, ManaLeechGainRate) => ({ CombinedDPS, BossDPS, TotalEHP, Life, ManaPerSecondCost, ManaRegenRecovery, ManaLeechGainRate, ManaUnreserved: 656 });
  const r = { base: o(18985, 24392, 3518, 1415, 61.8, 44.9, 1.9), slots: { "Ring 1": o(19310, 23204, 4435, 1544, 58.3, 37.5, 2.1) }, unknown: [] };
  const p = readSwap(ring, toEnglish(ring), r).places[0];
  assert.deepEqual([p.was.mana, p.now.mana], [{ net: -15, seconds: 44 }, { net: -18.7, seconds: 35 }]);
  assert.deepEqual(p.warn, ["По боссу урон меньше на 5%", "При стрельбе без фляг мана кончится за 35 с, сейчас за 44 с"]);
  assert.equal(p.now.life, 1544);
  // Умение без затрат маны не даёт ни строки, ни предупреждения.
  const free = readSwap(ring, toEnglish(ring), { ...r, base: { ...r.base, ManaPerSecondCost: 0 }, slots: { "Ring 1": { ...r.slots["Ring 1"], ManaPerSecondCost: 0 } } }).places[0];
  assert.equal(free.now.mana, null);
});
test("что важнее при размене, решает игрок", () => {
  const e = { damage: 10, life: -5, speed: 0 };
  assert.deepEqual(["even", "damage", "life"].map((f) => weigh(e, f)), ["trade", "better", "trade"]);
  assert.equal(weigh({ damage: 0, life: 0, broken: ["3 силы"] }, "damage"), "breaks");
});

test("колчан: малая прибавка с потерей скорости атаки спорная, запрет действует всегда", () => {
  const quiver = (name, ...mods) => parseItem(`Item Class: Quivers\nRarity: Rare\n${name}\nPenetrating Quiver\n--------\nItem Level: 60\n--------\n${mods.join("\n")}`);
  const old = { ...quiver("Old", "16% increased Attack Speed", "+84 to Accuracy Rating", "Gain 32 Life per enemy killed"), place: "Weapon 2" };
  const fresh = quiver("New", "8% increased Attack Speed", "17% increased Critical Damage Bonus for Attack Damage");
  const swap = (damage) => () => ({ exact: true, missed: [], places: [{ place: "Weapon 2", damage, life: 0, speed: 0, broken: [], was: { rate: 2.024 }, now: { rate: 1.932 } }] });
  const ask = (damage, more) => rank(remember([], fresh), { ...P, ...more }, [old], true, swap(damage))[0].advice;
  assert.equal(ask(2.05).label, "Спорная замена");
  assert.match(ask(2.05).why, /2,1%.*скорость атаки, здоровье за убийство/);
  assert.equal(ask(12).label, "Надень");
  assert.equal(ask(12, { keep: ["speed"] }).label, "Спорная замена");
  assert.equal(ask(1.2).label, "Норм"); // меньше порога заметной прибавки
  assert.equal(ask(1.2, { min: 1 }).label, "Спорная замена");
});
