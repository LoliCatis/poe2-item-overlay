"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { parseItem } = require("../src/item");
const { parseBuild } = require("../src/pob");
const { DEFAULT_PROFILE: BASE } = require("../src/build");
const DEFAULT_PROFILE = { ...BASE, target: "leveling" }; // быстрая оценка по гайду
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
  const seen = all(ring("A", 50, 20), ring("B", 60, 20), ring("A", 50, 30));
  assert.deepEqual(seen.map((s) => s.item.name), ["B", "A"]);
  // Забытая запись не отдаёт свой номер следующей: по нему хранятся посчитанные комплекты.
  const gone = seen[1], next = remember(seen.slice(0, 1), ring("C", 10, 10));
  assert.ok(next[1].id > gone.id && remember([], ring("D", 1, 1))[0].id > next[1].id);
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
test("надетая вещь с русским именем из игры не попадает в список второй раз", () => {
  const { parsePobItem } = require("../src/pob");
  const ru = parseItem(fs.readFileSync(path.join(__dirname, "ring-ru.txt"), "utf8"));
  const en = parsePobItem("Rarity: RARE\nRune Seal\nRuby Ring\nItem Level: 60\nImplicits: 1\n+25% to Fire Resistance\nAdds 1 to 38 Lightning damage to Attacks\n+68 to maximum Mana\n17% increased Rarity of Items found\n+19% to Lightning Resistance\n+14% to Fire Resistance\nLeeches 5.72% of Physical Damage as Mana");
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
test("вещь с торговли не портит совет по своей, а сама сравнивается со всеми", () => {
  const list = all(ring("Mine", 90, 30), ring("Site", 119, 35));
  const before = advice(rank(list.slice(0, 1), DEFAULT_PROFILE, b.worn)).Mine;
  const sold = advice(rank([list[0], { ...list[1], have: "shop" }], DEFAULT_PROFILE, b.worn));
  assert.equal(sold.Mine, before);
  assert.notEqual(advice(rank(list, DEFAULT_PROFILE, b.worn)).Mine, before); // без отметки «На торговле» совет меняется
  assert.ok(sold.Site);
});
