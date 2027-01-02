"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { REASONS, report, scrub } = require("../src/disagree");
const WAS = { damage: 100, endure: 50, rate: 2, dex: 100, mana: { seconds: 40 }, fire: 75 };
const q = (o = {}) => ({
  reason: "mana", version: "1.2.3", skill: "Lightning Arrow", level: 67, ask: null, names: ["Vasya", "ГеройТест", "ГеройТест.xml"],
  item: { name: "Тёмный изгиб", base: "Лук", itemClass: "Луки", props: { ilvl: 70 }, requires: { level: 60, dex: 120 }, mods: [{ text: "+30 к здоровью" }], unknown: ["Изготовил ГеройТест"], secret: "не для отчёта" },
  row: { advice: { label: "Бери", why: "урон +30%" }, sure: { text: "все свойства поняты" }, compare: { name: "Старый лук", place: "Weapon 1", exact: { damage: 30, life: -1, broken: ["20 ловкости"], was: WAS, now: { ...WAS, damage: 130, rate: 1.8, mana: { seconds: 25 } } } } },
  profile: { stage: "farmer", focus: "even", aim: "even", min: 2, risk: 10, keep: ["speed"], hold: [], pobFile: "C:\\Users\\Vasya\\x.xml", email: "a@b.ru" }, ...o,
});
test("отчёт: причина, вещь, ответ и расчёт на месте", () => {
  const t = report(q());
  for (const s of ["Не хватает маны", "Версия 1.2.3", "Тёмный изгиб", "+30 к здоровью", "Ответ окна: Бери, урон +30%", "урон +30%, живучесть -1%", "атак в секунду 2 → 1.8", "40 с → 25 с", "не хватит: 20 ловкости", "Старый лук", "не терять: speed"]) assert.ok(t.includes(s), `${s}\n${t}`);
  assert.ok(!t.includes("огонь"), "что не изменилось, не пишем");
});
test("отчёт: имени, путей, почты и лишних полей нет", () => {
  const t = report(q({ item: { ...q().item, unknown: ["Изготовил ГеройТест", "писать vasya.k@mail.ru", "D:\\PoE2\\мои вещи\\a.txt", "/home/vasya/x"] } }));
  assert.ok(!/ГеройТест|vasya|mail|PoE2|мои вещи|\/home|не для отчёта|@/i.test(t), t);
  assert.ok(t.includes("не распознано: Изготовил [имя]"));
});
test("чистка не портит обычный текст", () => {
  for (const t of ["урон +12%, 1/2 хода", "Вещь: «Клык» (Луки)", "- 10–20 урона от молнии", "Расчёт: урон 1 → 2"]) assert.equal(scrub(t, ["Лу", "x", "", null]), t);
});
test("отчёт без расчёта движка тоже собирается, причины названы", () => {
  for (const reason of Object.keys(REASONS)) assert.ok(report(q({ reason, row: { advice: { label: "Считаю…" } } })).includes("эту вещь не считал"));
});
test("пути с пробелами и запятыми, сетевые папки и имя с окончанием тоже вычёркиваем", () => {
  for (const t of ["C:\\Users\\Ivan, P\\secret", "/Users/Bob Smith/x", "%USERPROFILE%\\x", "//nas/share/Bob", "\\\\nas\\Bob; x"]) assert.equal(scrub(`строка: ${t}\nдальше`), "строка: [путь]\nдальше", t);
  assert.equal(scrub("создано ГеройТестом", ["ГеройТест"]), "создано [имя]");
});
