"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { explain, clean, CAUSES, KEEP } = require("../src/death");

const hits = { physical: 1500, fire: 5000, cold: 2400, lightning: 5200, chaos: 1550 };
const me = { hits, caps: { fire: 75, cold: 75, lightning: 75 }, life: 1400, resists: { fire: 70, cold: 40, lightning: 90, chaos: 5 } };
// Вещь, с которой удары станут вот такими.
const thing = (id, more, now = {}, e = {}) => ({ id, name: `Вещь ${id}`, slot: "ring", compare: { place: "Ring 1", exact: { damage: 0, was: { hits, spirit: 100 }, now: { hits: { ...hits, ...now }, spirit: 100 }, ...e } }, ...more });
const ask = (cause, more) => explain(cause, { me, ranked: [], worn: [], seen: [], charms: 1, ...more });

test("говорим именно про выбранный урон", () => {
  const cold = ask("cold");
  assert.match(cold.weak.join(" "), /2\s400/); assert.match(cold.weak.join(" "), /холоду 40% из 75%, не хватает 35%/); assert.match(cold.weak[0], /Слабее у тебя только физический удар и удар хаосом/);
  const phys = ask("physical");
  assert.match(phys.weak[0], /самое слабое место/); assert.ok(!/хаос/i.test(JSON.stringify([phys.weak, phys.tip])));
  assert.match(ask("lightning").weak.join(" "), /на пределе/);
});
test("не понял, чем убило: причину не выдумываем", () => {
  const r = ask("unknown");
  assert.match(r.weak[0], /Причину не знаю/); assert.equal(r.charm, null); assert.equal(r.often, "");
  assert.equal(ask("cold", { me: { ...me, hits: null } }).waiting, true);
  assert.equal(ask("lava"), null);
});
test("сначала свои вещи, опасные замены не предлагаем", () => {
  const list = [
    thing(1, { have: "shop" }, { cold: 4000 }), thing(2, { have: "yes" }, { cold: 2800 }), thing(3, {}, { cold: 3600 }, {}),
    thing(4, { have: "yes" }, { cold: 9000 }, { broken: ["ловкость"] }), thing(5, { have: "yes" }, { cold: 9000 }, { damage: -40 }),
    thing(6, { have: "yes", slot: "amulet" }, { cold: 9000 }, { now: { hits: { ...hits, cold: 9000 }, spirit: 50 } }), thing(7, { have: "yes" }, { cold: 2420 }), thing(8, { have: "yes", need: 80 }, { cold: 9000 }),
  ];
  const r = ask("cold", { ranked: list });
  assert.deepEqual(r.list.map((x) => x.id), [2], "одно место, одна вещь");
  assert.match(r.list[0].text, /запас против холода \+17%$/);
  assert.deepEqual(ask("cold", { ranked: list.slice(0, 1) }).list.map((x) => [x.id, x.rank]), [[1, 2]]);
  const none = ask("cold", { ranked: list.slice(3) });
  assert.deepEqual(none.list, []); assert.match(none.find, /сопротивление холоду/);
});
test("яд и кровотечение: не про один удар, потери называем", () => {
  assert.ok(!/за раз/.test(ask("bleed").weak.join(" ") + ask("poison").weak.join(" "))); assert.match(ask("bleed").weak[0], /1\s400/);
  const e = { was: { hits, life: 1400, full: { fire: 75 } }, now: { hits, life: 1540, full: { fire: 60 } } };
  assert.match(ask("bleed", { ranked: [thing(1, { have: "yes" }, {}, e)] }).list[0].text, /^здоровье \+10%, но огонь 75 → 60%$/);
  assert.deepEqual(ask("cold", { ranked: [thing(1, { have: "yes" }, { cold: 9000 }, { life: -20 })] }).list, []);
});
test("оберег ищем именно от этого", () => {
  const charm = (base, more) => ({ id: 9, item: { slot: "charm", name: base, base, mods: [], props: {} }, ...more });
  assert.equal(ask("frozen").charm.state, "find");
  assert.deepEqual([ask("frozen", { seen: [charm("Thawing Charm", { have: "yes" })] }).charm].map((c) => [c.state, c.id]), [["have", 9]]);
  assert.equal(ask("frozen", { seen: [charm("Thawing Charm", { have: "sold" })] }).charm.state, "find");
  assert.equal(ask("frozen", { seen: [charm("Ruby Charm", { have: "yes" })] }).charm.state, "find");
  assert.equal(ask("frozen", { worn: [charm("Thawing Charm").item] }).charm.state, "worn");
  assert.equal(ask("frozen", { charms: 0 }).charm, null);
});
test("прошлые смерти: считаем и чистим", () => {
  const deaths = ["cold", "fire", "cold", "cold"].map((cause, i) => ({ cause, at: i + 1 }));
  assert.match(ask("cold", { deaths }).often, /^3 из последних 4/); assert.equal(ask("fire", { deaths }).often, "");
  assert.deepEqual(clean([{ cause: "cold", at: 1, x: 2 }, { cause: "toString", at: 1 }, null, { cause: "fire" }]), [{ cause: "cold", at: 1 }]);
  assert.equal(clean(Array.from({ length: 50 }, (_, at) => ({ cause: "fire", at }))).length, KEEP); assert.deepEqual(clean("x"), []);
  for (const id of Object.keys(CAUSES)) assert.ok(!/undefined|NaN/.test(JSON.stringify(ask(id))), id);
});
