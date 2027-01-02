"use strict";
const test = require("node:test"), assert = require("node:assert");
const { parseItem } = require("../src/item"), { viewsOf, idealOf } = require("../src/views"), TIERS = require("../src/data/tiers.json"), aims = require("../src/aims"), trade = require("../src/trade");
const LIFE = "# to maximum Life", COLD = "#% to Cold Resistance", SPEED = "#% increased Attack Speed";
const gloves = { ...parseItem("Item Class: Gloves\nRarity: Rare\nTest Grip\nSuede Bracers\n--------\nEvasion Rating: 50\n--------\nItem Level: 60\n--------\n+30 to maximum Life\n+12% to Cold Resistance"), place: "Gloves" };
const worth = { [LIFE]: { g: 5, at: 50 }, [COLD]: { g: 4, at: 20 }, [SPEED]: { g: 6, at: 10 }, "#% to Fire Resistance": { g: 3, at: 20 }, "#% to Lightning Resistance": { g: 2, at: 20 }, "#% to Chaos Resistance": { g: 1, at: 20 } };
test("возможная вещь: не больше трёх префиксов и суффиксов, ступени по уровню и только своей основы", () => {
  for (const level of [10, 45, 69, 90]) {
    const x = idealOf({ slot: "gloves", item: gloves, level, worth, must: [] }), table = TIERS.slots["gloves:dex"];
    assert.ok(x.prefixes <= 3 && x.suffixes <= 3 && Math.floor(x.level * 0.8) <= level, String(level));
    for (const [ref, v] of Object.entries(x.values)) { const t = Object.entries(table).filter(([k]) => k.split(" + ").includes(ref)).map(([k, g]) => Math.max(0, ...g.tiers.filter((t) => Math.floor(t[0] * 0.8) <= level).map((t) => t[1][k.split(" + ").indexOf(ref)][1]))); assert.ok(t.length && v <= t.reduce((n, y) => n + y, 0), `${ref} ${v}`); }
  }
  const weak = idealOf({ slot: "gloves", item: gloves, level: 69, worth, must: [["#% to Chaos Resistance", 10]] });
  assert.ok(weak.values["#% to Chaos Resistance"] > 0, "обязательное входит, даже если пользы мало"); assert.ok(weak.suffixes <= 3);
  assert.equal(idealOf({ slot: "gloves", item: null, level: 69 }), null);
});
const row = (id, name, now, goal, from = "guide") => ({ id, name, now, goal, unit: "", ok: now >= goal, from, gives: null });
const req = { must: [], want: [row(LIFE, "здоровье", 30, 80), row(COLD, "холод", 30, 20), row(SPEED, "скорость атаки", 0, 10)], keep: [] };
const go = (more) => viewsOf({ slot: "gloves", item: gloves, r: { damage: 10, life: 4 }, shop: { worth }, req, aim: aims.resolve("even"), gear: { gloves: [[LIFE, 80], [COLD, 20]] }, title: "Гайд", level: 69, ...more });
test("моя, гайд и возможная: строки одни и те же, цену не выдумываем", () => {
  const x = go(), ids = (v) => v.rows.map((r) => r.id);
  assert.deepEqual(ids(x.views.mine), ids(x.views.guide)); assert.deepEqual(ids(x.views.mine), ids(x.views.ideal));
  assert.deepEqual(x.views.mine.rows.map((r) => r.state), ["low", "ok", "none"]); assert.equal(x.views.guide.rows[2].v, null);
  assert.deepEqual(x.closed, { done: ["холод"], left: ["здоровье", "скорость атаки"] });
  assert.match(x.views.ideal.note, /не товар/); assert.equal(x.reach, null); assert.equal(x.sure, false); assert.equal(go({ gear: null }).views.guide, null);
  const offers = [{ id: 1, name: "Дешёвая", item: gloves, cost: 5, gain: 3 }, { id: 2, name: "Дорогая", item: gloves, cost: 500, gain: 30 }, { id: 3, name: "Без цены", item: gloves, cost: null, gain: 90 }];
  assert.equal(go({ offers, limit: 50 }).reach.name, "Дешёвая"); assert.equal(go({ offers }).reach.name, "Дорогая");
  assert.deepEqual(go({ strong: true }).beat.map((b) => [b.name, b.goal]), [["здоровье", 30], ["холод", 30]]);
});
test("слагаемые сходятся с «Пользой» в любой цели", () => {
  const sum = (l) => l.reduce((n, x) => n + x.v, 0), near = (a, b) => assert.ok(Math.abs(a - b) < 0.3, `${a} ${b}`);
  for (const id of ["clear", "boss", "farm", "life", "loot", "even"]) { const r = { damage: 12, boss: 7, life: -4, hits: 3, run: 5, loot: 8 }; near(sum(go({ r, aim: aims.resolve(id) }).parts), aims.gain(r, id)); }
  const guide = go({ set: { guide: true, rows: [30 / 80, 1, 0].map((done) => ({ name: "x", done })) } }); near(sum(guide.parts), (1 - (30 / 80 + 1 + 0) / 3) * 100);
  const e = Object.fromEntries(Object.entries(worth).map(([ref, x]) => [ref, { at: x.at, damage: x.g, life: 0 }])), shop = trade.searchFor({ slot: "gloves", worth: e }, gloves, { now: { level: 69, fire: 0, cold: 0, lightning: 0, chaos: 0, caps: {} }, focus: aims.resolve("even") });
  near(sum(shop.parts.map((x) => x)), (100 - shop.worn) * shop.unit); assert.ok(go({ shop, set: { done: 0.3 } }).parts.length <= 4); near(sum(go({ shop, set: { done: 0.3 } }).parts), sum(shop.parts));
});
test("возможная добирает обязательное числом, «все стихии» идёт в каждую, уклонение считает по основе", () => {
  const ring = { ...parseItem("Item Class: Rings\nRarity: Rare\nTest Loop\nGold Ring\n--------\nItem Level: 60\n--------\n+12% to Cold Resistance"), place: "Ring 1" };
  const x = idealOf({ slot: "ring", item: ring, level: 69, worth: {}, must: [[COLD, 50]] });
  assert.ok(x.values[COLD] < 50 && x.values["#% to all Elemental Resistances"] > 0); assert.ok(x.read(COLD) >= 50); assert.equal(x.read("dps"), null);
  const one = idealOf({ slot: "ring", item: ring, level: 69, worth: {}, must: [[COLD, 20]] });
  assert.equal(one.values["#% to all Elemental Resistances"], undefined, "лишнего не берём");
  // 200 от основы, +50 и 100% сверху, качество 20%.
  const vest = { ...parseItem("Item Class: Body Armours\nRarity: Rare\nTest Coat\nStudded Vest\n--------\nQuality: +20%\nEvasion Rating: 600\n--------\nItem Level: 60\n--------\n+50 to Evasion Rating\n100% increased Evasion Rating"), place: "Body Armour" };
  const y = idealOf({ slot: "body_armour", item: vest, level: 69, worth, must: [["ev", 700]] });
  const coat = idealOf({ slot: "body_armour", item: { ...vest, props: { ...vest.props, armour: 300 } }, level: 69, worth, must: [["ev", 780]], vest: true });
  assert.ok(coat.read("ev") >= 780 && coat.prefixes <= 3);
  assert.ok(y.read("ev") >= 700, String(y.read("ev"))); assert.ok(y.prefixes <= 3);
  const more = Object.entries(y.values).filter(([ref]) => ref === "#% increased Evasion Rating").reduce((n, [, v]) => n + v, 0), flat = y.values["# to Evasion Rating"] || 0;
  assert.equal(y.read("ev"), Math.round((200 + flat) * 1.2 * (1 + more / 100)));
});
test("«прочее» не больше названного, сильные стороны надетого названы все", () => {
  const parts = [9, 8, 7, 6.5, 6, 5.5, 5, 1].map((v, i) => ({ ref: [LIFE, COLD, SPEED, "#% to Fire Resistance", "#% to Lightning Resistance", "#% to Chaos Resistance", "# to Strength", "# to Dexterity"][i], v }));
  const x = go({ set: {}, shop: { worth, parts } }).parts, rest = x.find((p) => p.name === "прочее");
  assert.ok(!rest || Math.abs(rest.v) <= Math.min(...x.filter((p) => p !== rest).map((p) => Math.abs(p.v)))); assert.ok(Math.abs(x.reduce((n, p) => n + p.v, 0) - 48) < 0.5);
  const quiver = { ...parseItem("Item Class: Gloves\nRarity: Rare\nTest Grip\nSuede Bracers\n--------\nItem Level: 60\n--------\n+30 to maximum Life\n+12% to Cold Resistance\n+9 to Strength\n+5 to Dexterity"), place: "Gloves" };
  const beat = go({ strong: true, item: quiver, r: { damage: 1, life: 1, worth: { "# to Strength": { damage: 2, life: 2, at: 10 }, "# to Dexterity": { damage: 0, life: 0, at: 10 } } } }).beat;
  assert.deepEqual(beat.map((b) => b.name), ["здоровье", "холод", "сила"]);
});
