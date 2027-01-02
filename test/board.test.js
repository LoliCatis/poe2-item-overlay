"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("fs"), path = require("path");
const { board, sheetOf, slotsOf, alertsOf, nextOf, seekOf } = require("../src/board");
const N = { damage: 1000, life: 1200, full: { fire: 81, cold: 79, lightning: 60 }, cap: { fire: 75, cold: 75, lightning: 75 }, chaos: 10, mana: { net: -27.4, seconds: 29 }, run: 30 };
const room = (place, damage, life, more) => ({ place, slot: "x", damage, life, gain: damage + life, want: ["+28% к сопротивлению холоду", "+130 к максимуму здоровья"], ...more });
test("мест всегда десять, каждое один раз, непосчитанные без чисел", () => {
  for (const list of [null, [room("Gloves", 8, 0)]]) { const s = slotsOf(list, [], true); assert.equal(s.length, 10); assert.equal(new Set(s.map((x) => x.place)).size, 10); assert.deepEqual(s.map((x) => x.n), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]); }
  const s = slotsOf([room("Gloves", 8, 0)], [], true);
  assert.equal(s[0].place, "Gloves"); assert.equal(s[1].gain, null); assert.ok(s[1].waiting);
});
test("место, где пример хуже надетого, уходит в конец и отмечено", () => {
  const s = slotsOf([room("Weapon 1", -4.6, 0), room("Gloves", 0, 1), room("Boots", 0, 10)], []).filter((x) => x.gain);
  assert.deepEqual(s.map((x) => [x.place, x.done]), [["Boots", false], ["Gloves", false], ["Weapon 1", true]]);
  // После посчитанных идут непосчитанные: пока ответа нет, хоронить место рано.
});
test("запас сверх предела виден отдельно, после кампании снимается 10% стихий, но не хаоса", () => {
  const s = sheetOf(N, {}, 10);
  assert.deepEqual(s.now.resists.fire, { v: 75, full: 81, cap: 75, over: 6 });
  assert.equal(s.later.resists.fire.v, 71); assert.equal(s.later.resists.chaos.v, 10);
  assert.equal(sheetOf(N, {}, 0).later, null);
  assert.equal(sheetOf(null, { fire: 50 }).now.damage, undefined, "не посчитано, значит нет, а не ноль");
});
test("мана первая, дальше слабые места; всё закрыто, строк нет", () => {
  const a = alertsOf({ sheet: sheetOf(N, {}, 10), check: 2 });
  assert.deepEqual(a.map((x) => x.key), ["mana", "lightning", "chaos", "check"]); assert.equal(a[0].level, "bad");
  assert.deepEqual(alertsOf({ sheet: sheetOf({ ...N, full: { fire: 90, cold: 90, lightning: 90 }, chaos: 75, mana: { net: 3, seconds: null } }, {}, 10) }), []);
});
test("свойства названы коротко, броня от стихий не урон стихиями", () => {
  assert.deepEqual(seekOf(["35% брони также применяется к получаемому урону от стихий", "+28% к сопротивлению хаосу", "15% повышение скорости атаки"]), ["Броня от стихий", "Хаос", "Скорость атаки"]);
  const s = slotsOf([room("Gloves", 8, 0, { want: ["+28% к сопротивлению огню", "+130 к максимуму здоровья", "+28% к сопротивлению холоду", "Добавляет около 23 урона от огня к атакам"] }), room("Boots", 0, 9, { shop: { must: ["скорость бега не меньше 30%"] } })], []);
  assert.equal(s.find((x) => x.place === "Gloves").seek[0], "Урон огнём"); assert.equal(s.find((x) => x.place === "Gloves").use, "урон");
  assert.equal(s.find((x) => x.place === "Boots").seek[0], "Бег");
});
test("следующий шаг один: из плана, иначе лучшее место, иначе ничего", () => {
  assert.equal(nextOf({ steps: [{ kind: "runes", place: "Helmet", e: {} }] }, []).kind, "runes");
  const slots = slotsOf([room("Boots", 0, 10)], []);
  assert.equal(nextOf({ steps: [] }, slots).place, "Boots"); assert.equal(nextOf(null, slots), null);
});
test("готовые поля тот, кто считает, заменяет целиком", () => assert.deepEqual(board({ slots: [], alerts: [1], nextOne: null, sheet: { now: {} } }, {}), { slots: [], alerts: [1], nextOne: null, sheet: { now: {} } }));
test("у каждой страницы окна есть место в разметке и раздел, настройки не потерялись", () => {
  const html = fs.readFileSync(path.join(__dirname, "../src/settings.html"), "utf8"), code = fs.readFileSync(path.join(__dirname, "../src/settings.js"), "utf8");
  for (const id of ["home", "pick", "hero", "plan", "sets", "runes", "history", "builds", "gems", "tree", "rewards", "market", "end", "settings", "sync"]) assert.ok(html.includes(`id="page-${id}"`), id);
  for (const id of ["target", "facts", "trust", "stages", "scale", "opacity", "zoom", "spot", "talk", "full", "skill", "focus", "min", "risk", "keep", "hotkey", "wearKey", "haveKey", "viewKey", "manual", "form", "saveUnknown", "clear", "pobFile", "pick", "newFile", "addFile", "openFile", "addOwn", "death", "maps", "doll", "item"]) assert.ok(html.includes(`id="${id}"`), id);
  const made = new Set([...html.matchAll(/id="([\w-]+)"/g)].map((m) => m[1]));
  for (const [, id] of code.matchAll(/\$\("([\w-]+)"\)/g)) assert.ok(made.has(id) || ["legend"].includes(id), `в окне нет «${id}»`);
});
