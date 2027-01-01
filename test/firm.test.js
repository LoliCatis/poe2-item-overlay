"use strict";
// Твёрдое «Надень» и «Вставь» для всех видов вещей: каждый новый вид обязан пройти те же проверки, что и остальные.
const test = require("node:test");
const assert = require("node:assert/strict");
const { rank } = require("../src/seen");
const { PLACES: GEAR } = require("../src/exact");
const { PLACES: FLASKS } = require("../src/flasks");
const { DEFAULT_PROFILE } = require("../src/build");

const P = { ...DEFAULT_PROFILE, life: 1516, mana: 761, fire: 79, lightning: 81, cold: 27 };
const FIRM = ["Надень", "Вставь"];
const mod = (ref, value, text = ref.replace("#", value)) => ({ ref, value, values: [value], text });
const thing = (slot, name, base, mods, more = {}) => ({ slot, name, base, rarity: "magic", itemClass: "", props: {}, requires: {}, mods, unknown: [], v: 2, ...more });
const numbers = { damage: 1000, hit: 300, boss: 1000, hitBoss: 300, endure: 1000, life: 1500, pool: 700, rate: 2, arrows: 3, charms: 3, run: 30, mana: null, fire: 75, cold: 27, lightning: 75, chaos: 0 };

// По одному надетому и одной находке на каждый вид. Находка лучше во всём.
const FLASK = {
  life_flask: ["Transcendent Life Flask", "#% increased Life Recovered"], mana_flask: ["Ultimate Mana Flask", "#% increased Mana Recovered"],
  charm: ["Sapphire Charm", "#% increased Duration"],
};
const KINDS = [...Object.keys(GEAR).map((slot) => ({ slot, place: GEAR[slot][0], exact: true })), { slot: "jewel", place: "Jewel 1", exact: true }, ...Object.keys(FLASKS).map((slot) => ({ slot, place: FLASKS[slot][0] }))];
function ask(kind, { fresh = {}, old = {}, e = {}, now = {}, missed = [], wornMissed = {} } = {}) {
  const { slot, place } = kind, [base, ref] = FLASK[slot] || ["Ruby", "# to maximum Life"];
  const worn = [{ ...thing(slot, slot in FLASK ? base : "Old", base, [mod(ref, 10)]), ...old, place }];
  const item = { ...thing(slot, slot in FLASK ? `New ${base}` : "New", base, [mod(ref, 50)]), ...fresh };
  const places = [{ place, damage: 12, hit: 12, life: 0, speed: 0, broken: [], was: numbers, now: { ...numbers, ...now }, ...(slot === "jewel" ? { socket: { points: 0, has: "Old", near: { id: 1, name: "X" } } } : {}), ...e }];
  const more = (GEAR[slot] || []).slice(1).map((p) => ({ ...places[0], place: p, damage: -30, hit: -30, life: -30 }));
  const all = [...worn, ...(GEAR[slot] || []).slice(1).map((p) => ({ ...worn[0], name: `Old ${p}`, mods: [mod(ref, 90)], place: p }))];
  const r = rank([{ id: 1, item }], P, all, { unread: [] }, () => (kind.exact ? { exact: true, missed, wornMissed, places: [...places, ...more], parts: [{ damage: -12, life: 0 }] } : null))[0];
  return r.advice.label;
}
for (const kind of KINDS) test(`${kind.slot}: чистая замена твёрдая, сомнение или цена её смягчают`, () => {
  assert.ok(FIRM.includes(ask(kind)), ask(kind));
  const soft = (why, q) => assert.ok(!FIRM.includes(ask(kind, q)), `${why}: ${ask(kind, q)}`);
  if (kind.exact) {
    soft("движок не понял свойство находки", { missed: ["Strange"] });
    soft("движок не понял снимаемую вещь", { wornMissed: { [kind.place]: ["Strange"] } });
    soft("живучесть −20%", { e: { life: -20, damage: 90, hit: 90 } });
    soft("не хватит силы", { e: { broken: ["5 силы"] } });
    soft("урон по боссу", { now: { boss: 800 } });
    soft("обычный выстрел слабее", { e: { hit: -5 } });
    soft("место под оберег", { now: { charms: 2 } });
    soft("молния провалится", { now: { lightning: 40 } });
  } else {
    soft("не понято свойство находки", { fresh: { unknown: ["Нечто странное"] } });
    soft("не понято свойство надетого", { old: { unknown: ["Нечто странное"] } });
    soft("надето уникальное", { old: { rarity: "unique" } });
    soft("находка уникальная", { fresh: { rarity: "unique" } });
    const [, ref] = FLASK[kind.slot], extra = (n) => mod("Recover # Mana when Used", n);
    soft("особое свойство слабее", { old: { mods: [mod(ref, 10), extra(70)] }, fresh: { mods: [mod(ref, 50), extra(10)] } });
    if (kind.slot !== "charm") soft("новая плата", { fresh: { mods: [mod(ref, 50), mod(kind.slot === "life_flask" ? "Removes #% of Life Recovered from Mana when used" : "Removes #% of Mana Recovered from Life when used", 15)] } });
  }
});
test("лишний оберег на такой же лишний: это не «Надень»", () => {
  const ruby = (n) => thing("charm", "Ruby Charm", "Ruby Charm", [mod("#% increased Duration", n)]);
  assert.equal(rank([{ id: 1, item: ruby(50) }], P, [{ ...ruby(10), place: "Charm 1" }], { unread: [], charms: 1 })[0].advice.label, "Норм");
});
test("свободное место под оберег видно, только если оно есть", () => {
  const item = thing("charm", "Sapphire Charm", "Sapphire Charm", []), worn = [{ ...thing("charm", "Stone Charm", "Stone Charm", []), place: "Charm 1" }];
  const at = (charms) => { const r = rank([{ id: 1, item }], P, worn, { unread: [], charms })[0]; return [r.advice.label, r.compare.place]; };
  assert.deepEqual(at(2), ["Надень", "Charm 2"]);
  assert.deepEqual(at(1), ["Норм", "Charm 1"]);
});
