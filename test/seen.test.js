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

test("без расчёта советуем осторожно, лучшая одна, остальные объяснены", () => {
  const list = rank(all(ring("Bad", 5, 6), ring("Best", 110, 35), ring("Fine", 90, 30), ring("Later", 119, 35, 80)), DEFAULT_PROFILE, b.worn);
  assert.deepEqual(advice(list), { Later: "Придержи", Best: "Предварительно интересно", Fine: "Норм", Bad: "Похоже, хуже" });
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
  assert.deepEqual(advice(rank(seen, DEFAULT_PROFILE, bare)), { Strong: "Недостаточно данных", Weak: "Недостаточно данных" });
  const worn = b.worn.map((w) => (w.slot === "bow" ? { ...w, props: { ...w.props, phys: 50, ele: 0, aps: 1.2 } } : w));
  assert.deepEqual(advice(rank(seen, DEFAULT_PROFILE, worn)), { Strong: "Предварительно интересно", Weak: "Похоже, хуже" });
});
test("без билда есть лучшая, испорченный файл не мешает", () => {
  assert.deepEqual(advice(rank(all(ring("A", 110, 35), ring("B", 50, 20)), DEFAULT_PROFILE, [])), { A: "Предварительно интересно", B: "Не нужна" });
  assert.deepEqual(clean([null, {}, { id: 1, item: { slot: "ring" } }]), []);
  assert.deepEqual(clean("x"), []);
  assert.equal(clean(JSON.parse(JSON.stringify(all(ring("A", 1, 1))))).length, 1);
});
test("неотмеченный слот не считаем пустым, пустой в билде считаем", () => {
  const helmet = parseItem("Item Class: Helmets\nRarity: Rare\nHat\nHelm\n--------\nItem Level: 70\n--------\n+110 to maximum Life\n+35% to Cold Resistance");
  assert.deepEqual(advice(rank(all(helmet), DEFAULT_PROFILE, b.worn)), { Hat: "Предварительно интересно" });
  assert.deepEqual(advice(rank(all(helmet), DEFAULT_PROFILE, b.worn, true)), { Hat: "Предварительно интересно" });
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
    assert.deepEqual(advice(rank(seen, DEFAULT_PROFILE, [])), { Now: "Предварительно интересно", Then: "На потом" });
    assert.equal(advice(rank(seen, { ...DEFAULT_PROFILE, stage: "farmer" }, [])).Then, "Предварительно интересно");
  } finally { STAGES.farmer.weights = before; }
});
test("надетая вещь с русским именем из игры не попадает в список второй раз", () => {
  const { parsePobItem } = require("../src/pob");
  const ru = parseItem(fs.readFileSync(path.join(__dirname, "ring-ru.txt"), "utf8"));
  const en = parsePobItem("Rarity: RARE\nSun Grip\nRuby Ring\nItem Level: 57\nImplicits: 1\n+21% to Fire Resistance\nAdds 2 to 35 Lightning damage to Attacks\n+77 to maximum Mana\n18% increased Rarity of Items found\n+18% to Lightning Resistance\n+12% to Fire Resistance\nLeeches 5.39% of Physical Damage as Mana");
  // Так окно подменяет имя на русское.
  assert.equal(rank(all(ru), DEFAULT_PROFILE, [{ ...en, place: "Ring 1", pobName: en.name, name: ru.name }]).length, 0);
});
test("старая запись: разорванное свойство склеивается, и надетые сапоги не кажутся новой вещью", () => {
  const { parsePobItem } = require("../src/pob"), { matchLine } = require("../src/item");
  const m = (t) => matchLine(t);
  const old = { id: 1, time: 1, item: { itemClass: "Обувь", rarity: "unique", slot: "boots", name: "Странствующий рыцарь", base: "Кольчужные сабатоны", props: { armour: 35, evasion: 27 }, requires: {},
    mods: [m("10% повышение скорости передвижения"), m("61% повышение брони и уклонения"), m("100% увеличение уклонения")], unknown: ["Меняется каждые 5 секунд:", "100% увеличение брони"] } };
  const [fixed] = clean(JSON.parse(JSON.stringify([old])));
  assert.deepEqual([fixed.item.mods.length, fixed.item.unknown], [3, []]);
  const en = parsePobItem("Rarity: UNIQUE\nThe Knight-errant\nMail Sabatons\nItem Level: 12\nImplicits: 0\n10% increased Movement Speed\n61% increased Armour and Evasion\nAlternating every 5 seconds:\n100% increased Armour\n100% increased Evasion Rating");
  assert.equal(rank([fixed], DEFAULT_PROFILE, [{ ...en, place: "Boots" }]).length, 0);
});

test("пара с мелкой прибавкой ценой скорости атаки не показывается", () => {
  const { bestPairs } = require("../src/pairs");
  const was = { fire: 75, cold: 20, lightning: 75, rate: 2 }, now = { ...was, cold: 40, rate: 1.9 };
  const side = (id) => ({ id, name: `вещь ${id}`, alone: 0, comfort: [], special: [] });
  const pair = (damage, life) => [{ a: side(1), b: side(2), e: { damage, life, was, now, broken: [] } }];
  const profile = { focus: "even", min: 2, keep: [] };
  assert.deepEqual(bestPairs(pair(3, 1), profile), []);
  assert.deepEqual(bestPairs(pair(9, 1), profile)[0].lost, ["скорость атаки"]);
  assert.deepEqual(bestPairs(pair(9, 1), { ...profile, keep: ["speed"] }), []);
});
test("пара-размен показана вместе с ценой, граница живучести из настроек", () => {
  const { bestPairs } = require("../src/pairs");
  // Числа пары, которую правило цены однажды спрятало.
  const was = { fire: 79, cold: 27, lightning: 81, chaos: 10, life: 1500, rate: 2, boss: 1000 }, now = { ...was, cold: 40, boss: 925 };
  const side = (id) => ({ id, name: `вещь ${id}`, alone: 0, comfort: [], special: [] });
  const list = (damage, life) => [{ a: side(1), b: side(2), e: { damage, life, was, now, broken: [] } }], profile = { focus: "even", min: 2, keep: [] };
  assert.deepEqual(bestPairs(list(-6.9, 10.8), profile)[0].price, ["урон по боссу −7,5%"]);
  assert.equal(bestPairs(list(60, -12), profile).length, 0);
  assert.equal(bestPairs(list(60, -12), { ...profile, risk: 20 }).length, 1);
});
