"use strict";
// Вещи из гайда Fubgun, вариант Early: первый поиск нового набора обязан их находить. Сайта здесь нет, условия проверяем сами, как их понимает сайт.
const test = require("node:test");
const assert = require("node:assert/strict");
const { searchFor, fullGoals } = require("../src/trade");
const { parseItem } = require("../src/item");
const { stats } = require("../src/data/trade.json");
const set = require("../src/build").GUIDES.farmer.set;

const make = (cls, base, slot, lines, props = {}, level = 60) => ({ ...parseItem(`Item Class: ${cls}\nRarity: Rare\nGuide\n${base}\n--------\nItem Level: 80\n--------\n${lines.join("\n")}`), slot, place: slot, props, requires: { level } });
// Сколько свойства на вещи по номеру сайта.
function amount(item, id) {
  const ref = Object.keys(stats).find((k) => [stats[k]].flat(2).includes(id)), sum = (r) => item.mods.filter((m) => m.ref === r).reduce((n, m) => n + m.value, 0);
  return sum(ref) + (id.endsWith("total_life") ? 2 * sum("# to Strength") : 0) + (/total_(fire|cold|lightning)_/.test(id) ? sum("#% to all Elemental Resistances") : 0);
}
function misses(q, item) {
  const out = [], [w, ...rest] = q.stats, total = w.filters.reduce((n, f) => n + f.value.weight * amount(item, f.id), 0), g = q.filters.equipment_filters?.filters || {};
  if (total < w.value.min) out.push(`сумма ${Math.round(total)} из ${w.value.min}`);
  for (const r of rest) { const ok = r.filters.filter((f) => amount(item, f.id) >= f.value.min || (/1416292992|2582079000/.test(f.id) && item.charms)); if (ok.length < (r.type === "count" ? r.value.min : r.filters.length)) out.push(JSON.stringify(r)); }
  if (g.ev && !(item.props.evasion >= g.ev.min)) out.push("уклонение"); if (g.dps && !((item.props.phys + item.props.ele) * item.props.aps >= g.dps.min)) out.push("урон");
  if (item.requires.level > (q.filters.req_filters?.filters.lvl.max ?? 100)) out.push("уровень");
  return out;
}
// Польза свойств, близкая к настоящей: процент от прибавки «урон плюс живучесть».
const W = { "# to maximum Life": [0, 5.5, 90], "#% to Cold Resistance": [0, 15, 28], "#% to Fire Resistance": [0, 1, 28], "#% to Lightning Resistance": [0, 0, 28], "#% to Chaos Resistance": [0, 4, 15] };
const HIT = { "Adds # to # Lightning damage to Attacks": [6, 0, 20], "Adds # to # Cold damage to Attacks": [5.5, 0, 20], "Adds # to # Physical Damage to Attacks": [4, 0, 14], "#% increased Attack Speed": [6, 0, 12], "#% increased Damage with Bow Skills": [5, 0, 30], "# to Level of all Projectile Skills": [5, 0, 1] };
const BOW = { "#% increased Physical Damage": [12, 0, 110], "Adds # to # Physical Damage": [5, 0, 25], "Adds # to # Lightning Damage": [9, 0, 45] };
const worth = (o) => Object.fromEntries(Object.entries(o).map(([k, [damage, life, at]]) => [k, { damage, life, at }]));
const ITEMS = [
  ["bow", BOW, make("Bows", "Obliterator Bow", "bow", ["155% increased Physical Damage", "Adds 21 to 36 Physical Damage", "Adds 1 to 48 Lightning Damage"], { phys: 290, ele: 24, aps: 1.15 }, 78)],
  ["quiver", HIT, make("Quivers", "Volant Quiver", "quiver", ["Adds 1 to 60 Lightning damage to Attacks", "14% increased Attack Speed", "36% increased Projectile Speed", "+1 to Level of all Projectile Skills", "36% increased Damage with Bow Skills"])],
  ["helmet", W, make("Helmets", "Armoured Cap", "helmet", ["+20% to Chaos Resistance", "+140 to maximum Life", "+26% to Fire Resistance", "+108 to Evasion Rating"], {}, 65)],
  // В гайде основа начального уровня, но свойства те же. Уклонение считаем на основе под 67 уровень: (451 + 142) × 1,92.
  ["body_armour", W, make("Body Armours", "Belted Coat", "body_armour", ["+24% to Chaos Resistance", "+31% to Cold Resistance", "+25 to Dexterity", "+142 to Evasion Rating", "92% increased Evasion Rating"], { evasion: 1138 }, 67)],
  ["gloves", { ...W, ...HIT }, make("Gloves", "Barbed Bracers", "gloves", ["Adds 10 to 18 Physical Damage to Attacks", "14% increased Attack Speed", "Adds 1 to 48 Lightning damage to Attacks", "Adds 16 to 25 Cold damage to Attacks"], {}, 75)],
  ["boots", W, make("Boots", "Bound Boots", "boots", ["+100 to maximum Life", "+21% to Cold Resistance", "+31% to Lightning Resistance", "+28 to Dexterity", "35% increased Movement Speed", "+80 to Evasion Rating"])],
  ["amulet", { ...W, "# to Level of all Projectile Skills": [5, 0, 1] }, make("Amulets", "Stellar Amulet", "amulet", ["+120 to maximum Life", "+30 to Spirit", "+3 to Level of all Projectile Skills"])],
  ["belt", W, { ...make("Belts", "Utility Belt", "belt", ["+120 to maximum Life", "+31% to Fire Resistance", "+31% to Cold Resistance", "+31 to Strength"]), charms: 2 }],
  ["ring", { ...W, ...HIT }, make("Rings", "Prismatic Ring", "ring", ["+12% to Chaos Resistance", "Adds 7 to 14 Physical Damage to Attacks", "Adds 1 to 41 Lightning damage to Attacks", "Adds 21 to 32 Cold damage to Attacks"])],
  ["ring", { ...W, ...HIT }, make("Rings", "Prismatic Ring", "ring", ["+12% to Chaos Resistance", "Adds 10 to 18 Physical Damage to Attacks", "Adds 1 to 41 Lightning damage to Attacks", "Adds 16 to 25 Cold damage to Attacks"])],
];
const CLASS = { bow: "Bows", quiver: "Quivers", helmet: "Helmets", body_armour: "Body Armours", gloves: "Gloves", boots: "Boots", amulet: "Amulets", belt: "Belts", ring: "Rings" };
const now = { level: 66, str: 100, dex: 100, int: 50, fire: 60, cold: 40, lightning: 70, chaos: 10 };
// На персонаже простая вещь с одной стихией. У колчана своё пробивание основы, у нагрудника броня с уклонением.
const BASE = { bow: "Heavy Bow", quiver: "Penetrating Quiver", helmet: "Viper Cap", body_armour: "Gladiator Armour", gloves: "Fine Bracers", boots: "Lizardscale Boots", amulet: "Jade Amulet", belt: "Mail Belt", ring: "Ruby Ring" };
const worn = Object.fromEntries(Object.keys(CLASS).map((s) => [s, make(CLASS[s], BASE[s], s, s === "quiver" ? ["+100% Surpassing chance to Pierce a target", "16% increased Attack Speed"] : s === "bow" ? ["Adds 10 to 20 Physical Damage"] : ["+20% to Lightning Resistance"], s === "bow" ? { phys: 60, ele: 125, aps: 1.15 } : {})]));
const look = (slot, w, more) => searchFor({ slot, worth: worth(w) }, worn[slot], { now, focus: "even", upto: 78, keep: ["pierce", "speed"], full: fullGoals(set, Object.values(worn), now, { drop: 10, since: 1 }), ...more });

for (const [slot, w, item] of ITEMS) test(`первый поиск находит вещь гайда: ${slot}, ${item.base}`, () => assert.deepEqual(misses(look(slot, w).query, item), []));
test("уровень: выше предела вещь не показываем, ноль снимает предел", () => {
  const [slot, w, bow] = ITEMS[0];
  assert.deepEqual(misses(look(slot, w, { upto: 67 }).query, bow), ["уровень"]);
  assert.equal(look(slot, w, { upto: 0 }).query.filters.req_filters, undefined);
});
test("пробивание самой основы колчана не требуем и при замене одной вещи", () => {
  const r = look("quiver", HIT, { full: null });
  assert.ok(!r.query.stats.slice(1).flatMap((s) => s.filters).some((f) => f.id === stats["#% Surpassing chance to Pierce a target"]));
});
test("ступени лука отличаются", () => assert.equal(new Set([0, 1, 2, 3].map((step) => JSON.stringify(look("bow", BOW, { step }).query))).size, 4));
test("колчан без скорости атаки находит вторая ступень, не первая", () => {
  const q = make("Quivers", "Primed Quiver", "quiver", ["5% increased Attack Speed", "Adds 1 to 41 Lightning damage to Attacks", "+1 to Level of all Projectile Skills", "26% increased Damage with Bow Skills"]);
  assert.equal(misses(look("quiver", HIT).query, q).length, 1); assert.deepEqual(misses(look("quiver", HIT, { step: 1 }).query, q), []);
});
test("выбор со страницы держит условия гайда", () => {
  const boots = ITEMS.find((x) => x[0] === "boots")[2], slow = make("Boots", "Bound Boots", "boots", ["+150 to maximum Life"]), f = look("boots", W);
  assert.equal(f.fits(boots), true); assert.equal(f.fits(slow), false);
  const belt = (n) => { const b = make("Belts", "Utility Belt", "belt", ["+120 to maximum Life"]); b.mods.push({ ref: "Has # Charm Slot", value: n }); return b; };
  assert.deepEqual([1, 2, 3].map((n) => look("belt", W).fits(belt(n))), [false, true, true]);
  const more = belt(1); more.mods.push({ ref: "# Charm Slot", value: 1 });
  assert.equal(look("belt", W).fits(more), true);
});
test("флакон и обереги ищем по названию, бюджет общий", () => {
  const { smallQuery, priceOf } = require("../src/trade"), flask = smallQuery(set.small[0], priceOf(50, "exalted"));
  assert.equal(flask.type, "Ultimate Mana Flask"); assert.equal(flask.stats[0].filters[0].value.min, 50); assert.deepEqual(flask.filters.trade_filters.filters.price, { max: 50 });
  assert.deepEqual(smallQuery(set.small[1], null).stats[0].filters, []);
});
