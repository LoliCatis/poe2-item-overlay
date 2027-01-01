"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { readLoot, judgeLoot } = require("../src/loot");
const { parseItem } = require("../src/item");
const { DEFAULT_PROFILE } = require("../src/build");

const profile = { hotkey: "F4", ...DEFAULT_PROFILE };
const now = (more = {}) => ({ resists: { fire: 75, cold: 30, lightning: 76, chaos: 10 }, level: 66, worn: [], profile, gems: null, ...more });
const ask = (text, more) => judgeLoot(readLoot(text), now(more));
const map = (mods, tier = 1, rest = "") => `Класс предмета: Путевые камни\nРедкость: Редкий\nТёмный путь\nПутевой камень (Ур. ${tier})\n--------\nУровень предмета: 70\n--------\n${mods.join("\n")}\n--------\n${rest}Можно использовать в картографе.`;
const coin = (name, kind = "Валюта") => `Класс предмета: ${kind}\nРедкость: Валюта\n${name}\n--------\nРазмер стопки: 3/20\n--------\nОписание`;

const strong = { ...parseItem("Item Class: Rings\nRarity: Rare\nDoom Loop\nGold Ring\n--------\nItem Level: 70\n--------\n+110 to maximum Life\n+40% to Cold Resistance"), name: "Doom Loop", affixes: { prefix: 2, suffix: 2 } };

test("обычная вещь подсказкой не становится", () => {
  assert.equal(readLoot("Item Class: Rings\nRarity: Rare\nDoom Loop\nGold Ring\n--------\nItem Level: 70\n--------\n+40 to maximum Life"), null);
  for (const f of ["bow-ru.txt", "ring-ru.txt"]) assert.equal(readLoot(require("fs").readFileSync(`${__dirname}/${f}`, "utf8")), null);
});
test("путевой камень: судим по сопротивлениям персонажа, опасное сверху", () => {
  const r = ask(map(["Монстры наносят 20% от их урона в виде дополнительного урона от огня", "Монстры наносят 25(20-29)% от их урона в виде дополнительного урона от холода", "на 12% больше размера групп монстров"]));
  assert.deepEqual(r.stats.map((s) => [s.ref, s.grade]), [["MonsterDamageAsCold", "trash"], ["MonsterDamageAsFire", "good"]]);
  assert.equal(r.advice.label, "Осторожно");
  assert.match(r.advice.why, /холод у тебя всего 30%/);
  assert.ok(r.loot);
  assert.equal(ask(map(["Урон монстров пробивает 15% сопротивлений стихиям", "Монстры наносят 25% от их урона в виде дополнительного урона от холода"])).advice.label, "Опасно");
});
test("путевой камень: непонятое, неопознанное и слишком высокий уровень не выдаём за безопасное", () => {
  assert.equal(ask(map(["Монстры превращают игроков в 3 лягушек"])).advice.label, "Не уверен");
  assert.equal(ask(map([], 3, "Неопознано\n--------\n")).advice.label, "Сначала опознай");
  assert.equal(ask(map(["на 12% больше размера групп монстров"], 1)).advice.label, "Можно идти");
  assert.equal(ask(map(["на 12% больше размера групп монстров"], 10)).advice.label, "Осторожно");
});
test("путевой камень на английском", () => {
  const r = ask("Item Class: Waystones\nRarity: Rare\nDire Road\nWaystone (Tier 2)\n--------\nItem Level: 70\n--------\n30% increased Monster Damage (explicit)".replace(" (explicit)", ""));
  assert.deepEqual(r.stats.map((s) => s.ref), ["MonsterDamageIncrease"]);
});
test("валюта: говорим, на что из надетого потратить, а опасную на надетое не советуем", () => {
  const worn = strong;
  const free = ask(coin("Сфера возвышения"), { worn: [worn] });
  assert.deepEqual([free.advice.label, free.advice.why], ["Есть куда потратить", "например, «Doom Loop»"]);
  assert.match(free.stats[0].use, /свободно: 1 префикс и 1 суффикс/);
  assert.equal(ask(coin("Сфера возвышения"), { worn: [{ ...worn, affixes: { prefix: 3, suffix: 3 } }] }).advice.label, "Придержи");
  assert.match(ask(coin("Сфера возвышения"), { worn: [{ ...worn, affixes: undefined }] }).facts.join(), /есть ли свободное место: 1\. Нажми на них F4/);
  assert.equal(ask(coin("Сфера возвышения")).advice.label, "Придержи");
  assert.equal(ask(coin("Сфера ваал")).advice.label, "Осторожно");
  assert.ok(!/undefined/.test(JSON.stringify(free)));
});
test("руна: к какой вещи подходит и нужна ли, незнакомая валюта без выдуманного совета", () => {
  const all = Object.entries(require("../src/data/loot.json").things), rune = all.find(([, x]) => x[1] === "rune" && Object.values(x[3] || {}).flat().some((l) => /сопротивлению холоду/.test(l)) && x[3].Armour);
  const r = ask(coin(rune[1][0], "Усилители"));
  assert.equal(r.advice.label, "Пригодится");
  assert.match(r.advice.why, /холод у тебя 30%/);
  assert.equal(ask(coin("Искажённое ископаемое")).advice.label, "Для справки");
});
test("сущности и сплавы: совет не спорит с описанием из игры", () => {
  let n = 0;
  for (const [en, [ru, , text]] of Object.entries(require("../src/data/loot.json").things)) {
    const why = ask(coin(ru)).advice.why;
    if (/Essence|Alloy/.test(en) && /^Удаляет случайное свойство/.test(text)) { n++; assert.match(why, /уберёт случайное/, en); }
    if (/^Улучшает волшебный предмет до редкого, добавляя/.test(text)) assert.match(why, /волшебная вещь/, en);
  }
  assert.ok(n > 7);
});
test("сфера возвышения: не на слабую вещь, усиленную придержать", () => {
  const ring = parseItem("Item Class: Rings\nRarity: Rare\nPoor Loop\nGold Ring\n--------\nItem Level: 70\n--------\n+3 to maximum Life");
  const poor = ask(coin("Сфера возвышения"), { worn: [{ ...ring, name: "Poor Loop", affixes: { prefix: 1, suffix: 1 } }] });
  assert.equal(poor.advice.label, "Придержи");
  assert.match(poor.advice.why, /слабых вещах/);
  const perfect = ask(coin("Совершенная сфера возвышения"), { worn: [strong] });
  assert.equal(perfect.advice.label, "Придержи");
  assert.match(perfect.advice.why, /«Doom Loop»/);
});
test("путевой камень: несколько «Учти» вместе уже не безопасны", () => {
  const two = ["25% увеличение урона монстров", "Скорость атаки, сотворения чар и передвижения монстров повышена на 25%"];
  assert.equal(ask(map(two.slice(0, 1))).advice.label, "Можно идти");
  assert.equal(ask(map(two)).advice.label, "Осторожно");
  assert.equal(ask(map([...two, "Монстры имеют 300% повышение шанса критического удара"])).advice.label, "Опасно");
});
test("все вещи из игры дают подсказку без пустых мест", () => {
  for (const [en, [ru]] of Object.entries(require("../src/data/loot.json").things)) {
    const r = ask(coin(ru));
    assert.ok(r.advice.label && typeof r.advice.why === "string" && !/undefined|NaN|null/.test(JSON.stringify([r.advice, r.facts, r.stats.map((s) => [s.text, s.use || ""])])), en);
  }
});
test("камень поддержки: берём ответ вкладки «Умения»", () => {
  const text = "Класс предмета: Камни поддержки\nРедкость: Камень\nКонцентрация стихий\n--------\nОписание";
  const group = { name: "Стрела молнии", held: [{ name: "Возбуждение" }], options: [], blind: [] };
  assert.equal(ask(text).advice.label, "Посчитаю в окне");
  assert.equal(ask(text, { gems: { groups: [group] } }).advice.label, "Среди лучших нет");
  const option = { name: "Концентрация стихий", instead: "Возбуждение", gain: 24, sure: 5, costs: ["умение больше не накладывает шок"], clean: false };
  const r = ask(text, { gems: { groups: [{ ...group, options: [option] }] } });
  assert.equal(r.advice.label, "Размен");
  assert.match(r.advice.why, /вместо «Возбуждение» урон \+5…24%, но умение больше не накладывает шок/);
  assert.equal(ask(text, { gems: { groups: [{ ...group, blind: [option] }] } }).advice.label, "Сравнить нельзя");
});
