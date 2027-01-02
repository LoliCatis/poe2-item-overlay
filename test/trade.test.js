"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { gunzipSync } = require("zlib");
const { searchFor, linkOf, inExalted } = require("../src/trade");
const { parseItem } = require("../src/item");

const COLD = "#% to Cold Resistance", FIRE = "#% to Fire Resistance", LIFE = "# to maximum Life", ALL = "#% to all Elemental Resistances";
const ring = (...lines) => ({ ...parseItem(`Item Class: Rings\nRarity: Rare\nOld\nIron Ring\n--------\nItem Level: 60\n--------\n${lines.join("\n")}`), place: "Ring 1" });
const now = { level: 66, str: 101, dex: 122, int: 58, fire: 80, cold: 45, lightning: 60 };
const worth = { [COLD]: { damage: 0, life: 14, at: 28 }, [LIFE]: { damage: 0, life: 6, at: 100 }, [FIRE]: { damage: 0, life: 0, at: 28 }, [ALL]: { damage: 0, life: 5, at: 10 } };
const find = (item, more = {}) => searchFor({ place: "Ring 1", slot: "ring", worth }, item, { now, focus: "even", ...more });
const weight = (r) => Object.fromEntries(r.query.stats[0].filters.map((f) => [f.id, f.value.weight]));

test("вес это польза одного очка, бесполезное в поиск не идёт, «ко всем стихиям» дважды не считаем", () => {
  const r = find(ring("+28% to Cold Resistance")), w = weight(r);
  assert.deepEqual(Object.keys(w), ["pseudo.pseudo_total_cold_resistance", "pseudo.pseudo_total_life"]);
  assert.ok(w["pseudo.pseudo_total_cold_resistance"] > w["pseudo.pseudo_total_life"]);
  // Найденное должно быть лучше надетого, а шире значит ближе к нему.
  assert.ok(r.min > r.worn); assert.ok(find(ring("+28% to Cold Resistance"), { step: 2 }).min < r.min);
  const last = find(ring("+28% to Cold Resistance"), { step: 3 });
  assert.equal(last.min, last.worn + 1); assert.equal(last.query.status.option, "available");
});
test("дух и стихия, которая без вещи упадёт ниже предела, обязательны", () => {
  const r = find(ring("+20% to Fire Resistance", "+33 to Spirit"));
  const must = Object.fromEntries(r.query.stats[1].filters.map((f) => [f.id, f.value.min]));
  assert.deepEqual(must, { "explicit.stat_3981240776": 33, "pseudo.pseudo_total_fire_resistance": 15 }); // 80 − 20 + 15 = 75
  // Запаса хватает: требовать нечего. После кампании игра снимет ещё 10, и запаса уже нет.
  assert.equal(find(ring("+20% to Fire Resistance", "+33 to Spirit"), { step: 1 }).query.stats[1].filters.length, 1); // мягче: остаётся только дух
  assert.equal(find(ring("+5% to Fire Resistance")).query.stats.length, 1);
  assert.equal(find(ring("+5% to Fire Resistance"), { drop: 10 }).query.stats[1].filters[0].value.min, 5);
});
test("требования считают руны и настоящий предел стихии", () => {
  const item = ring("+20% to Fire Resistance"), runed = { ...item, mods: [...item.mods, { ...item.mods[0], value: 14, rune: true }] };
  const fire = (i, more) => find(i, { now: { ...now, fire: 75, ...more } }).query.stats[1]?.filters[0].value.min;
  assert.equal(fire(runed), 34);
  assert.equal(fire(item, { fire: 80, caps: { fire: 80 } }), 20); // а при пределе 75 хватило бы 15
  assert.equal(fire(item, { fire: 79, caps: { fire: 80 } }), undefined);
});
test("требуем только уровень: характеристик на кольце нет, и условие о них может отсечь все вещи", () => {
  const r = find(ring("+20 to Dexterity"));
  assert.deepEqual(r.query.filters.req_filters.filters, { lvl: { max: 66 } });
  assert.deepEqual(r.lends, ["ловкости 20"]);
});
test("бюджет: без предела фильтра нет, дивайны по курсу, без курса в самих дивайнах", () => {
  const price = (o) => find(ring("+20 to Dexterity"), o).query.filters.trade_filters?.filters.price;
  assert.equal(price({}), undefined);
  assert.deepEqual(price({ budget: 50 }), { max: 50 });
  assert.deepEqual(price({ budget: 2, money: "div", rates: { exalted: 400 } }), { max: 800 });
  assert.deepEqual(price({ budget: 2, money: "div" }), { max: 2, option: "divine" });
});
test("адрес: только сайт торговли, внутри тот же поиск, об игроке ни слова", () => {
  const r = find(ring("+20 to Dexterity")), url = linkOf(r.query, "Conquerors of Wraeclast");
  assert.match(url, /^https:\/\/www\.pathofexile\.com\/trade2\/search\/poe2\/Conquerors%20of%20Wraeclast\/H4sIAAAAAAAACq?[\w-]+$/);
  assert.deepEqual(JSON.parse(gunzipSync(Buffer.from(url.split("/").pop(), "base64url"))), r.query);
});
test("пользы нет или места на сайте нет: поиска тоже нет", () => {
  assert.equal(searchFor({ place: "Ring 1", slot: "ring", worth: {} }, ring("+5 to Dexterity"), { now, focus: "even" }), null);
  assert.equal(searchFor({ place: "x", slot: "jewel", worth }, ring("+5 to Dexterity"), { now, focus: "even" }), null);
  assert.equal(find(undefined), null);
});
test("у местных и общих свойств разные номера", () => {
  const { stats } = require("../src/data/trade.json"), { TIERS = require("../src/data/tiers.json").slots } = {};
  const need = new Set(Object.entries(TIERS).filter(([s]) => !s.startsWith("jewel")).flatMap(([, g]) => Object.keys(g).flatMap((k) => k.split(" + "))));
  // У этих двух по нескольку номеров, и какой верный, по данным не понять: в поиск они не идут.
  for (const ref of need) assert.ok(stats[ref] || ["#% more Spell Damage", "#% increased Spirit"].includes(ref), ref);
  const [local, global] = stats["#% increased Attack Speed"];
  assert.notEqual(local, global);
});

test("цена продавца: торг, дробь, незнакомая валюта и её отсутствие", () => {
  const { askOf, inExalted, itemsIn } = require("../src/trade"), rates = { exalted: 400, chaos: 20 };
  assert.deepEqual(askOf("Note: ~b/o 2.5 divine"), { amount: 2.5, currency: "divine", firm: false });
  assert.equal(askOf("Note: ~price 1/2 exalted").amount, 0.5);
  assert.equal(askOf("Note: продам дорого"), null); assert.equal(askOf("Note: ~price 0 exalted"), null);
  assert.equal(inExalted({ amount: 2, currency: "divine" }, rates), 800);
  assert.equal(inExalted({ amount: 10, currency: "chaos" }, rates), 200);
  assert.equal(inExalted({ amount: 2, currency: "divine" }, null), null); // курса нет, выдумывать нечего
  assert.equal(inExalted({ amount: 2, currency: "mirror" }, rates), null);
  assert.equal(itemsIn("Item Class: Rings\nRarity: Rare\nA\nItem Class: Belts\nRarity: Rare\nB").length, 2);
  assert.equal(itemsIn("просто текст").length, 0);
});
test("силу не считаем дважды: сайт сам прибавляет к здоровью по 2 за единицу силы", () => {
  const STR = "# to Strength", both = { [LIFE]: { damage: 0, life: 10, at: 100 }, [STR]: { damage: 0, life: 6, at: 20 } };
  const look = (w, ...l) => searchFor({ slot: "ring", worth: w }, ring(...l), { now, focus: "even" }), w = weight(look(both, "+10 to Strength"));
  // Очко здоровья 0,1, очко силы 0,3, из них 0,2 сайт уже учёл в здоровье.
  assert.ok(Math.abs(w["pseudo.pseudo_total_strength"] / w["pseudo.pseudo_total_life"] - 1) < 0.01);
  assert.equal(weight(look({ ...both, [STR]: { damage: 0, life: 4, at: 20 } }, "+10 to Strength"))["pseudo.pseudo_total_strength"], undefined);
  // Сумма надетой считается так же, как её посчитает сайт.
  const r = look(both, "+10 to Strength", "+50 to maximum Life"), k = weight(r);
  assert.equal(r.worn, Math.round(70 * k["pseudo.pseudo_total_life"] + 10 * k["pseudo.pseudo_total_strength"]));
});
test("скорость бега, нужная другим вещам ловкость и то, что просили не терять", () => {
  const boots = { ...parseItem("Item Class: Boots\nRarity: Rare\nOld\nLizardscale Boots\n--------\nItem Level: 60\n--------\n25% increased Movement Speed\n+24 to Dexterity"), place: "Boots" };
  const must = (more, item = boots, slot = "boots") => Object.fromEntries((searchFor({ slot, worth: { ...worth, "#% increased Attack Speed": { damage: 6, life: 0, at: 12 } } }, item, { now: { ...now, needs: { dex: 103 } }, focus: "even", ...more }).query.stats[1]?.filters || []).map((f) => [f.id, f.value.min]));
  assert.deepEqual(must({ step: 3 }), { "pseudo.pseudo_increased_movement_speed": 25, "pseudo.pseudo_total_dexterity": 5 }); // 122 − 24 + 5 = 103
  const quick = { ...parseItem("Item Class: Quivers\nRarity: Rare\nOld\nVolant Quiver\n--------\nItem Level: 60\n--------\n10% increased Attack Speed"), place: "Weapon 2" }, at = "explicit.stat_681332047";
  assert.equal(must({}, quick, "quiver")[at], undefined);
  assert.equal(must({ keep: ["speed"] }, quick, "quiver")[at], 10);
  assert.equal(must({ keep: ["speed"], step: 1 }, quick, "quiver")[at], undefined);
});
test("цена в редкой валюте переводится по обмену, незнакомую не угадываем", () => {
  const rates = { exalted: 300, chaos: 10 }, price = (n) => (n === "Regal Orb" ? { div: 0.01 } : null);
  assert.equal(inExalted({ amount: 2, currency: "regal" }, rates, price), 6);
  assert.equal(inExalted({ amount: 2, currency: "vaal" }, rates, price), null);
  assert.equal(inExalted({ amount: 2, currency: "regal" }, rates), null);
});
const LIGHT = "#% to Lightning Resistance", CHAOS = "#% to Chaos Resistance";
const { fullGoals } = require("../src/trade"), { GUIDES } = require("../src/build"), set = GUIDES.farmer.set;
const piece = (cls, base, slot, ...l) => ({ ...parseItem(`Item Class: ${cls}\nRarity: Rare\nOld\n${base}\n--------\nItem Level: 60\n--------\n${l.join("\n")}`), slot, place: slot });
test("весь набор заново: стихии не зависят от надетого, купленная вещь учтена", () => {
  const w2 = { ...worth, [LIGHT]: { damage: 0, life: 0, at: 28 }, [CHAOS]: { damage: 0, life: 1, at: 15 } };
  const old = [ring("+30% to Fire Resistance"), piece("Helmets", "Viper Cap", "helmet", "+30% to Lightning Resistance")];
  const p = { ...now, fire: -20, cold: -50, lightning: -20, chaos: 0 };
  const look = (worn, since = 100, more = {}) => searchFor({ slot: "ring", worth: w2 }, worn[0], { now: p, focus: "even", full: fullGoals(set, worn, p, { drop: 10, since }), ...more });
  const a = weight(look(old)), id = (el) => `pseudo.pseudo_total_${el}_resistance`;
  assert.equal(a[id("fire")], a[id("cold")]); assert.equal(a[id("fire")], a[id("lightning")]); // без вещей все три на −50
  assert.ok(a[id("chaos")] >= a[id("cold")] - 0.001);
  // Шлем с молнией только что куплен: молнии дальше нужно меньше, остальных столько же.
  const b = weight(look([old[0], { ...old[1], markedAt: 200 }]));
  assert.ok(b[id("lightning")] < b[id("fire")]); assert.equal(b[id("fire")], b[id("cold")]);
  assert.equal(look(old).query.stats.length, 1); // сопротивления старых вещей не требуем
});
test("весь набор заново: бег, дух, обереги и уклонение из целей гайда", () => {
  const go = (item, more = {}) => searchFor({ slot: item.slot, worth }, item, { now: { ...now, needs: { dex: 122 } }, focus: "even", full: fullGoals(set, [item], now), ...more }).query;
  const boots = piece("Boots", "Lizardscale Boots", "boots", "25% increased Movement Speed", "+24 to Dexterity");
  assert.deepEqual(go(boots).stats[1].filters, [{ id: "pseudo.pseudo_increased_movement_speed", value: { min: 30 } }]);
  assert.equal(go(boots, { step: 2 }).stats[1].filters[0].value.min, 25);
  assert.equal(go(piece("Amulets", "Jade Amulet", "amulet", "+5 to Dexterity")).stats[1].filters[0].value.min, 30);
  const belt = piece("Belts", "Mail Belt", "belt", "+5 to Strength");
  assert.deepEqual(go(belt).stats[1], { type: "count", value: { min: 1 }, filters: [{ id: "implicit.stat_1416292992", value: { min: 2 } }, { id: "explicit.stat_2582079000", value: { min: 1 } }] });
  const chest = piece("Body Armours", "Gladiator Armour", "body_armour", "+28% to Cold Resistance");
  const ev = [0, 1, 2, 3].map((step) => go(chest, { step }).filters.equipment_filters?.filters.ev.min);
  assert.deepEqual(ev, [780, 630, 500, undefined]);
  assert.ok(!searchFor({ slot: "body_armour", worth }, chest, { now, focus: "even" }).query.filters.equipment_filters); // по одной вещи прежний поиск
});
test("уровень выше своего: на сколько разрешил игрок, или любой", () => {
  const lvl = (upto) => find(ring("+20 to Dexterity"), { upto }).query.filters.req_filters?.filters.lvl.max;
  assert.deepEqual([undefined, 78, 0].map(lvl), [66, 78, undefined]);
});
test("лук: урон в секунду не ниже своего, пока условия не самые мягкие", () => {
  const bow = { ...piece("Bows", "Heavy Bow", "bow", "+5 to Dexterity"), props: { phys: 60, ele: 140, aps: 1 } }, w = { "Adds # to # Cold Damage": { damage: 10, life: 0, at: 20 } };
  const dps = [0, 2, 3].map((step) => searchFor({ slot: "bow", worth: w }, bow, { now, focus: "even", step }).query.filters.equipment_filters?.filters.dps.min);
  assert.deepEqual(dps, [260, 200, undefined]);
});
