"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { parseItem } = require("../src/item");
const { judge } = require("../src/judge");
const { parseBuild } = require("../src/pob");
const { remember } = require("../src/seen");
const { DEFAULT_PROFILE: BASE } = require("../src/build");
const P = { ...BASE, target: "leveling" }; // быстрая оценка по гайду

const S = "--------";
const ru = (cls, rarity, names, ...rest) => parseItem([`Класс предмета: ${cls}`, `Редкость: ${rarity}`, ...names, S, "Уровень предмета: 65", S, ...rest].join("\r\n"));
const xml = fs.readFileSync(path.join(__dirname, "pob-sample.xml"), "utf8");

test("русский колчан", () => {
  const q = ru("Колчаны", "Редкий", ["Жажда", "Колчан"], "Добавляет от 3 до 41 урона от молнии к атакам", "9% повышение скорости атаки");
  assert.deepEqual([q.slot, q.mods.length, q.unknown], ["quiver", 2, []]);
  assert.ok(judge(q, P).score > 0);
});
test("два кольца: сопротивления считаем против того, которое меняем", () => {
  const r = (name, place, ...m) => ({ ...ru("Кольца", "Редкий", [name, "Кольцо"], ...m), place });
  const weak = r("Слабое", "Ring 1", "+10% к сопротивлению огню"), good = r("Сильное", "Ring 2", "+35% к сопротивлению холоду", "+100 к максимуму здоровья");
  const c = judge(ru("Кольца", "Редкий", ["Новое", "Кольцо"], "+30% к сопротивлению молнии"), P, [good, weak]).compare;
  assert.equal(c.name, "Слабое");
  assert.deepEqual(c.resists.map((x) => [x.key, x.from, x.to]), [["fire", 59, 49], ["lightning", 41, 71]]);
});
test("уникальную вещь не оцениваем баллом", () => {
  const r = judge(ru("Пояса", "Уникальный", ["Охотник", "Пояс"], "+50 к максимуму здоровья"), P);
  assert.deepEqual([r.score, r.label], [null, "Уникальная"]);
});
test("свойство руны считается вместе с остальными", () => {
  const i = ru("Шлемы", "Редкий", ["Шлем бури", "Шлем"], "+12% к сопротивлению огню (rune)", S, "+20% к сопротивлению огню");
  assert.equal(judge(i, P).stats[0].text, "+32% к сопротивлению огню");
});
test("неопознанная вещь", () => {
  const i = parseItem(["Класс предмета: Кольца", "Редкость: Редкий", "Золотое кольцо", S, "Уровень предмета: 65", S, "Неопознано"].join("\r\n"));
  assert.equal(judge(i, P).error, "Сначала опознай вещь");
});
test("та же вещь второй раз не дублируется", () => {
  const i = ru("Пояса", "Редкий", ["Ремень", "Пояс"], "+50 к максимуму здоровья");
  assert.equal(remember(remember([], i), i).length, 1);
});
test("сопротивление сверх максимума берём целиком, без поля запаса тоже читаем", () => {
  // Числа выдал сам PoB на билде с запасом: FireResist 75, FireResistOverCap 75, всего 150.
  const over = xml.replace('"FireResist" value="-40"', '"FireResist" value="75"').replace('"FireResistOverCap" value="0"', '"FireResistOverCap" value="75"');
  assert.equal(parseBuild(over).fire, 150);
  assert.equal(parseBuild(xml).fire, -40);
  assert.equal(parseBuild(xml.replace(/<PlayerStat stat="\w+ResistOverCap"[^>]*>/g, "")).fire, -40);
});
test("второй комплект оружия берём, когда он выбран", () => {
  const other = xml.replace(/(itemId=")2("[^>]*name="Weapon 1"\/>)/, "$10$2").replace(/(itemId=")0("[^>]*name="Weapon 1 Swap"\/>)/, "$12$2");
  assert.equal(parseBuild(other).worn.some((w) => w.slot === "bow"), false);
  const active = other.replace(/<ItemSet\b([^>]*)>/, (_, a) => `<ItemSet${a.replace(/ weaponSet="\d"/, "")} weaponSet="2">`);
  assert.equal(parseBuild(active).worn.find((w) => w.slot === "bow").place, "Weapon 1");
});
test("кольцо сравнивается с обоими, первым идёт выгодный обмен", () => {
  const r = (name, place, ...m) => ({ ...ru("Кольца", "Редкий", [name, "Кольцо"], ...m), place });
  const weak = r("Слабое", "Ring 1", "+10% к сопротивлению огню"), good = r("Сильное", "Ring 2", "+35% к сопротивлению холоду", "+100 к максимуму здоровья");
  const c = judge(ru("Кольца", "Редкий", ["Новое", "Кольцо"], "+30% к сопротивлению молнии"), P, [good, weak]).compare;
  assert.deepEqual([c.name, c.verdict, c.other.name, c.other.verdict], ["Слабое", "better", "Сильное", "worse"]);
  assert.deepEqual(c.other.resists.map((x) => [x.key, x.to]), [["cold", -11], ["lightning", 71]]);
  assert.equal(judge(ru("Пояса", "Редкий", ["А", "Пояс"], "+50 к максимуму здоровья"), P, [good, weak]).compare, null);
});
test("требование считаем без ловкости снятой вещи", () => {
  const old = { ...ru("Обувь", "Редкий", ["Старые", "Сапоги"], "+20 к ловкости"), place: "Boots" };
  const next = { ...ru("Обувь", "Редкий", ["Новые", "Сапоги"], "+90 к максимуму здоровья"), requires: { level: 1, str: 0, dex: 110, int: 0 } };
  assert.equal(judge(next, P).need, "");
  assert.match(judge(next, P, [old]).need, /110 ловкости, а без снятой вещи останется 102/);
});
