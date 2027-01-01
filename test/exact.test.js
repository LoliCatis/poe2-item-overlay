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
const { rank } = require("../src/seen");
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
  const advice = (e) => { const r = rank(seen, P, worn, true, () => e)[0]; return [r.advice.label, r.compare.exact?.place, r.exactNote]; };
  const at = (one, two) => ({ exact: true, missed: [], places: [{ place: "Ring 1", speed: 0, broken: [], ...one }, { place: "Ring 2", speed: 0, broken: [], ...two }] });
  assert.deepEqual(advice(at({ damage: -5, life: 0 }, { damage: 12, life: 0 })), ["Надень", "Ring 2", undefined]);
  assert.deepEqual(advice(at({ damage: -5, life: 0 }, { damage: -9, life: -2 })).slice(0, 1), ["Не нужна"]);
  assert.deepEqual(advice(at({ damage: 20, life: 0, broken: ["12 силы"] }, { damage: -9, life: 0 })).slice(0, 2), ["Не нужна", "Ring 2"]);
  assert.match(advice({ exact: true, missed: ["странная строка"], places: [] })[2], /странная строка/);
  assert.match(advice({ error: "x" })[2], /не вышло/);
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
