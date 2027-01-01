"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { parseItem } = require("../src/item");
const { parseBuild } = require("../src/pob");
const { DEFAULT_PROFILE } = require("../src/build");
const { remember, clean, rank } = require("../src/seen");

const b = parseBuild(fs.readFileSync(path.join(__dirname, "pob-sample.xml"), "utf8"));
const ring = (name, life, cold, level = 60) => parseItem(`Item Class: Rings\nRarity: Rare\n${name}\nGold Ring\n--------\nRequires: Level ${level}\n--------\nItem Level: 70\n--------\n+${life} to maximum Life\n+${cold}% to Cold Resistance`);
const bow = (name, max, aps = "1.20") => parseItem(`Item Class: Bows\nRarity: Rare\n${name}\nRider Bow\n--------\nPhysical Damage: 10-${max}\nAttacks per Second: ${aps}\n--------\nItem Level: 70\n--------\n+57 to Accuracy Rating`);
const all = (...items) => items.reduce((s, i) => remember(s, i), []);
const advice = (list) => Object.fromEntries(list.map((x) => [x.name, x.advice.label]));

test("из просмотренных одна «Надень», остальные объяснены", () => {
  const list = rank(all(ring("Bad", 5, 6), ring("Best", 110, 35), ring("Fine", 90, 30), ring("Later", 119, 35, 80)), DEFAULT_PROFILE, b.worn);
  assert.deepEqual(advice(list), { Later: "Придержи", Best: "Надень", Fine: "Норм", Bad: "Не нужна" });
  assert.equal(list.at(-1).name, "Bad");
});
test("перекованная вещь заменяет старую запись, номера не повторяются", () => {
  const seen = all(ring("A", 50, 20), ring("B", 60, 20), ring("A", 90, 30));
  assert.deepEqual(seen.map((s) => [s.id, s.item.name]), [[2, "B"], [3, "A"]]);
});
test("надетую вещь в список не берём", () => {
  const w = b.worn.find((x) => x.slot === "ring");
  assert.equal(rank(all(w), DEFAULT_PROFILE, b.worn).length, 0);
});
test("луки сравниваем по DPS, без своего DPS не советуем", () => {
  const seen = all(bow("Weak", 50), bow("Strong", 150));
  const bare = b.worn.map((w) => (w.slot === "bow" ? { ...w, props: {} } : w));
  assert.deepEqual(advice(rank(seen, DEFAULT_PROFILE, bare)), { Strong: "Пока не сравнить", Weak: "Пока не сравнить" });
  const worn = b.worn.map((w) => (w.slot === "bow" ? { ...w, props: { ...w.props, phys: 50, ele: 0, aps: 1.2 } } : w));
  assert.deepEqual(advice(rank(seen, DEFAULT_PROFILE, worn)), { Strong: "Надень", Weak: "Не нужна" });
});
test("без билда есть лучшая, испорченный файл не мешает", () => {
  assert.deepEqual(advice(rank(all(ring("A", 110, 35), ring("B", 50, 20)), DEFAULT_PROFILE, [])), { A: "Лучшая", B: "Не нужна" });
  assert.deepEqual(clean([null, {}, { id: 1, item: { slot: "ring" } }]), []);
  assert.deepEqual(clean("x"), []);
  assert.equal(clean(JSON.parse(JSON.stringify(all(ring("A", 1, 1))))).length, 1);
});
test("неотмеченный слот не считаем пустым, пустой в билде считаем", () => {
  const helmet = parseItem("Item Class: Helmets\nRarity: Rare\nHat\nHelm\n--------\nItem Level: 70\n--------\n+110 to maximum Life\n+35% to Cold Resistance");
  assert.deepEqual(advice(rank(all(helmet), DEFAULT_PROFILE, b.worn)), { Hat: "Лучшая" });
  assert.deepEqual(advice(rank(all(helmet), DEFAULT_PROFILE, b.worn, true)), { Hat: "Надень" });
});
test("вещь для билда после кампании придерживаем, а сам этап без важностей не виден", () => {
  const { STAGES, ready } = require("../src/build");
  const before = STAGES.farmer.weights;
  const seen = all(ring("Now", 110, 35), parseItem("Item Class: Rings\nRarity: Rare\nThen\nGold Ring\n--------\nItem Level: 80\n--------\n+190 to maximum Mana\n+35% to Cold Resistance"));
  try {
    STAGES.farmer.weights = null;
    assert.equal(ready("farmer"), false);
    assert.equal(advice(rank(seen, DEFAULT_PROFILE, [])).Then, "Не нужна");
    STAGES.farmer.weights = { ring: { "# to maximum Mana": 10 } };
    assert.deepEqual(advice(rank(seen, DEFAULT_PROFILE, [])), { Now: "Лучшая", Then: "На потом" });
    assert.equal(advice(rank(seen, { ...DEFAULT_PROFILE, stage: "farmer" }, [])).Then, "Лучшая");
  } finally { STAGES.farmer.weights = before; }
});
