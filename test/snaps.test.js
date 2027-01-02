"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const snaps = require("../src/snaps"), { parseItem } = require("../src/item");

const make = (cls, place, name, ...mods) => ({ ...parseItem([`Item Class: ${cls}`, "Rarity: Rare", name, cls === "Rings" ? "Ruby Ring" : "Fine Bracers", "--------", "Item Level: 70", "--------", ...mods].join("\n")), place });
const ring = (place, name, life) => make("Rings", place, name, `+${life} to maximum Life`), A = ring("Ring 1", "Alpha", 10), B = ring("Ring 2", "Beta", 20), C = ring("Ring 2", "Gamma", 30), G = make("Gloves", "Gloves", "Grip", "+40 to maximum Life");

test("то же самое переменой не считаем, даже если кольца поменяли руки", () => {
  assert.deepEqual(snaps.compare([A, B, G], [{ ...B, place: "Ring 1" }, { ...A, place: "Ring 2" }, G]).rows, []);
});
test("кольцо сменилось, а второе перешло на другую руку: возвращаем только сменённое", () => {
  const r = snaps.compare([A, B, G], [{ ...B, place: "Ring 1" }, C, G]);
  assert.deepEqual(r.rows.map((x) => [x.place, x.was.name, x.now.name, x.counted]), [["Ring 2", "Alpha", "Gamma", true]]);
  assert.deepEqual(Object.keys(r.back), ["Ring 2"]);
});
test("пустое прежде место и флакон показываем, но в расчёт не берём", () => {
  const flask = { ...G, slot: "life_flask", place: "Flask 1", name: "Flask" }, r = snaps.compare([A, flask], [A, G, { ...flask, name: "Other", mods: [] }]);
  assert.deepEqual(r.rows.map((x) => [x.place, x.was?.name ?? null, x.counted]).sort(), [["Flask 1", "Flask", false], ["Gloves", null, false]]);
  assert.deepEqual(r.back, {});
});
test("качество и руны это перемена", () => {
  assert.equal(snaps.compare([G], [{ ...G, props: { ...G.props, quality: 20 } }]).rows.length, 1);
});
test("движок мерил прежнюю сборку против нынешней, показываем наоборот", () => {
  const n = (damage, endure) => ({ damage, boss: damage, hit: damage, endure }), e = snaps.turned({ was: n(1200, 900), now: n(1000, 1000), speed: 5, broken: ["сила"], later: null });
  assert.equal(Math.round(e.damage), 20); assert.equal(Math.round(e.life), -10); assert.equal(e.was.damage, 1000); assert.equal(e.speed, -5); assert.deepEqual(e.broken, []);
});
test("предел, чистка файла и путь с того дня", () => {
  let list = []; for (let i = 0; i < snaps.LIMIT; i++) list = snaps.add(list, { items: [A], name: `n${i}` }, 1000);
  assert.equal(new Set(list.map((s) => s.id)).size, snaps.LIMIT); assert.equal(snaps.add(list, { items: [A] }), null, "старую сами не стираем"); assert.equal(snaps.add([], { items: [] }), null);
  const raw = JSON.parse(JSON.stringify({ of: { я: [...list.slice(0, 2), { id: "x" }, null], чужой: "мусор" } }));
  assert.deepEqual(Object.entries(snaps.clean(raw)).map(([k, l]) => [k, l.length]), [["я", 2]]); assert.deepEqual(snaps.clean(null), {});
  const s = { numbers: { damage: 100, boss: 100, endure: 100 }, skill: "a", stage: "b" };
  assert.equal(Math.round(snaps.journey(s, { damage: 150, boss: 150, endure: 80 }, { skill: "a", stage: "b" }).damage), 50); assert.equal(snaps.journey(s, s.numbers, { skill: "другое", stage: "b" }), null);
});
