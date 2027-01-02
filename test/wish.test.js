"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { parseItem } = require("../src/item"), { idealOf, mostOf } = require("../src/views"), { WISHES, wishOf, seekOf } = require("../src/wish"), aims = require("../src/aims"), trade = require("../src/trade"), TIERS = require("../src/data/tiers.json"), { slotsOf } = require("../src/slots");
const LIFE = "# to maximum Life", SPEED = "#% increased Attack Speed", RARE = "#% increased Rarity of Items found in Map", INC = "#% increased Evasion Rating", FLAT = "# to Evasion Rating";
const make = (cls, base, ...mods) => parseItem([`Item Class: ${cls}`, "Rarity: Rare", "Test Thing", base, "--------", "Evasion Rating: 100", "--------", "Item Level: 70", "--------", ...mods].join("\n"));
const gloves = make("Gloves", "Suede Bracers", "+30 to maximum Life"), quiver = make("Quivers", "Broadhead Quiver", "14% increased Attack Speed"), ring = make("Rings", "Gold Ring", "+12% to Cold Resistance"), helmet = make("Helmets", "Shabby Hood", "+30 to maximum Life");

test("ползунки: урон по обычным и по боссу вместе весят как старший, а не как сумма", () => {
  const one = aims.fromMix({ damage: 100, life: 50 }), two = aims.fromMix({ damage: 100, boss: 100, life: 50 }), side = (c) => (c.damage + c.boss) / c.life;
  assert.ok(Math.abs(side(one) - 2) < 0.02); assert.ok(Math.abs(side(two) - 2) < 0.02);
  const e = { damage: 10, boss: 10, life: 0, hits: 0 };
  assert.ok(Math.abs(aims.gain(e, aims.of({ aim: "custom", custom: one })) - aims.gain(e, aims.of({ aim: "custom", custom: two }))) < 0.2);
  const back = aims.toMix(aims.fromMix({ damage: 100, boss: 80, life: 70, run: 90, rate: 100 }));
  for (const [k, v] of Object.entries({ damage: 100, boss: 80, life: 70, run: 90, rate: 100 })) assert.ok(Math.abs(back[k] - v) <= 1, k);
  assert.equal(aims.fromMix({ loot: 100 }).loot, 3, "без урона и защиты остальные ползунки не пропадают");
});
test("ползунок на единице не раздувает пользу", () => {
  const w = aims.of({ aim: "custom", custom: aims.fromMix({ damage: 100, life: 1 }) }).w;
  assert.ok(w.damage <= 4.1 && w.life < 0.1);
});
test("скорость атаки и крит уже внутри урона: в пользу не идут, решают только равенство и поиск", () => {
  const aim = aims.of({ aim: "custom", custom: aims.fromMix({ damage: 100, life: 50, rate: 100, crit: 20 }) }), plain = aims.of({ aim: "custom", custom: aims.fromMix({ damage: 100, life: 50 }) });
  const was = { rate: 2, crit: 10 }, e = { damage: 5, life: 0, was, now: { rate: 3, crit: 20 } };
  assert.equal(aims.gain(e, aim), aims.gain(e, plain));
  assert.deepEqual(aims.leadRefs(aim), [SPEED], "слабый ползунок поиск не сужает");
  const row = (place, slot, score, rate) => ({ place, slot, score, gain: score, damage: 5, life: 0, now: { rate, crit: 10 }, refs: [] }), worn = [{ place: "Gloves", slot: "gloves", name: "а" }, { place: "Helmet", slot: "helmet", name: "б" }];
  const order = (a, rest) => slotsOf({ room: rest, worn, aim: a, ready: true, was }).filter((x) => x.worn).map((x) => x.place);
  const tie = [row("Helmet", "helmet", 5.3, 2), row("Gloves", "gloves", 5.1, 3)];
  assert.deepEqual(order(aim, tie), ["Gloves", "Helmet"]); assert.deepEqual(order(plain, tie), ["Helmet", "Gloves"]);
  assert.deepEqual(order(aim, [row("Helmet", "helmet", 7, 2), tie[1]]), ["Helmet", "Gloves"], "настоящую разницу не перебивает");
});
test("скорость снарядов весит сама, пока не прибавляет урон", () => {
  const aim = aims.of({ aim: "custom", custom: aims.fromMix({ damage: 100, life: 50, flight: 100 }) }), e = (flying) => ({ damage: 0, life: 0, was: { flight: 0, flying }, now: { flight: 30, flying } });
  assert.ok(aims.gain(e(false), aim) > 0); assert.equal(aims.gain(e(true), aim), 0);
});
test("возможная вещь: двух свойств одной группы нет", () => {
  const all = Object.fromEntries(Object.keys(TIERS.slots.amulet).flatMap((k) => k.split(" + ")).map((ref) => [ref, { g: /Level of all/.test(ref) ? 50 : 1, at: 1 }]));
  const am = idealOf({ slot: "amulet", item: make("Amulets", "Gold Amulet"), level: 80, worth: all });
  assert.equal(Object.keys(am.values).filter((r) => /Level of all/.test(r)).length, 1);
  for (const [slot, item] of [["gloves", gloves], ["helmet", helmet], ["ring", ring]]) { const x = idealOf({ slot, item, level: 80, worth: Object.fromEntries(Object.keys(TIERS.slots[slot === "ring" ? "ring" : `${slot}:dex`]).flatMap((k) => k.split(" + ")).map((ref) => [ref, { g: 1, at: 1 }])) }), g = x.took.flatMap((t) => t.groups); assert.equal(new Set(g).size, g.length, slot); assert.ok(x.prefixes <= 3 && x.suffixes <= 3); }
  const two = idealOf({ slot: "ring", item: ring, level: 80, worth: { [RARE]: { g: 10, at: 10 } } });
  assert.deepEqual([two.prefixes, two.suffixes], [1, 1], "редкость бывает и префиксом, и суффиксом");
});
test("нагрудник набора: уклонение сверх нужного тоже ценится", () => {
  const vest = make("Body Armours", "Hunting Coat", "+50 to maximum Life"), go = (worth) => idealOf({ slot: "body_armour", item: vest, level: 69, vest: true, must: [["ev", 780]], worth });
  const dull = go({ [LIFE]: { g: 8, at: 100 } }), keen = go({ [LIFE]: { g: 8, at: 100 }, [INC]: { g: 10, at: 60 } });
  assert.ok(keen.read("ev") > dull.read("ev") && keen.values[INC] > 90, JSON.stringify(keen.values)); assert.ok(keen.values[FLAT] > 0 && keen.values[LIFE] > 0);
});
const worth = (ref, by, per) => ({ [ref]: { at: 10, damage: 1, life: 0, [by]: per * 10 } });
const goal = { [LIFE]: { g: 9, at: 100 }, "#% to Fire Resistance": { g: 5, at: 30 }, "#% to Cold Resistance": { g: 5, at: 30 }, "#% to Lightning Resistance": { g: 5, at: 30 }, "#% to Chaos Resistance": { g: 4, at: 20 } };
test("«Хочу больше…»: выше место с большей прибавкой, при почти равной то, где теряешь меньше", () => {
  const at = (place, slot, item, per, more = {}) => ({ place, slot, item, worth: worth(RARE, "loot", per), goal: { ...goal, ...more }, must: [] });
  const list = [at("Ring 1", "ring", ring, 1, { "#% to Cold Resistance": { g: 30, at: 30 } }), at("Helmet", "helmet", helmet, 1), at("Gloves", "gloves", gloves, 0.3), at("Weapon 2", "quiver", quiver, 1)];
  const x = wishOf("loot", { list, level: 69 });
  assert.deepEqual(x.rows.map((r) => r.place).at(-1), "Gloves"); assert.equal(x.rows.length, 3, "на колчане редкости не бывает");
  assert.ok(x.rows[0].cost <= x.rows[1].cost); assert.ok(x.rows.every((r) => r.can > r.now && r.prop === "редкость" && r.unit === "%"));
  assert.ok(x.rows.every((r) => r.can <= 19), "обещаем одно свойство, а не два сразу");
  assert.equal(wishOf("чужое", { list, level: 69 }), null);
});
test("мана: пока хватает, менять нечего; неизмеренное стоит последним", () => {
  assert.match(wishOf("mana", { list: [], level: 69, now: { mana: { seconds: null } } }).note, /хватает/);
  const M = "# to maximum Mana", x = wishOf("mana", { level: 69, now: { mana: { seconds: 20 } }, list: [{ place: "Weapon 2", slot: "quiver", item: quiver, worth: {}, goal, must: [] }, { place: "Helmet", slot: "helmet", item: helmet, worth: worth(M, "manaGain", 0.1), goal, must: [] }] });
  assert.deepEqual(x.rows.map((r) => [r.place, r.prop, r.blind]), [["Helmet", "мана", false], ["Weapon 2", "мана за убийство", true]]);
});
test("поиск просит желаемое на каждой ступени, по номеру с сайта и всегда больше надетого", () => {
  const now = { level: 69, fire: 60, cold: 60, lightning: 60, chaos: 0, str: 90, dex: 130, int: 50, needs: {}, caps: {} };
  const base = { [LIFE]: { damage: 0, life: 9, at: 100 }, [SPEED]: { damage: 6, life: 0, at: 12, rate: 12 } };
  for (const [item, slot] of [[gloves, "gloves"], [quiver, "quiver"]]) {
    const wish = seekOf("rate", { item, worth: base, level: 69 }), own = trade.has(item, SPEED), mins = [0, 1, 2, 3].map((step) => { const s = trade.searchFor({ slot, worth: base }, item, { now, focus: "clear", wish, step }), a = s.asks.filter((x) => x.ref === SPEED); assert.equal(a.length, 1); assert.equal(s.query.stats.find((g) => g.type === "and").filters.filter((f) => f.value.min === a[0].min).length >= 1, true); assert.equal(s.fits(item), false, "надетое желание не закрывает"); return a[0].min; });
    assert.ok(mins.every((v, i) => v > own && (!i || v <= mins[i - 1])), String(mins));
  }
  assert.equal(seekOf("", { item: gloves, level: 69 }), null); assert.equal(seekOf("flight", { item: gloves, level: 69 }), null);
  for (const w of WISHES) for (const ref of [...w.refs, ...(w.blind || [])]) assert.ok(Object.keys(TIERS.slots).some((k) => mostOf(k, ref, 80) > 0), `${ref} бывает на вещах`);
});
test("«Хочу больше» не меняет, сколько гайда закрыто надетым", () => {
  const { guideRows, guideShare, wantsOf } = require("../src/wants"), { parseItem } = require("../src/item");
  const item = parseItem(["Item Class: Gloves", "Rarity: Rare", "Grip", "Fine Bracers", "--------", "Item Level: 70", "--------", "+50 to maximum Life", "+89 to maximum Mana"].join("\n"));
  // Доля берётся из гайда и вещи, строки окна в неё не входят.
  assert.equal(guideShare(guideRows("gloves", item, { gear: { gloves: [["# to maximum Life", 100], ["#% to Fire Resistance", 30]] } })), 0.25);
  const req = wantsOf({ slot: "gloves", item, r: { worth: {} }, gear: { gloves: [["# to maximum Life", 100]] }, guideFirst: true, search: { asks: [{ ref: "# to maximum Life", min: 60 }], wish: "# to maximum Life" } });
  assert.deepEqual(req.must.map((x) => [x.id, x.goal, x.from]), [["# to maximum Life", 60, "wish"]]);
});
test("надетое сильнее образца: такое место ниже, даже если прибавка больше", () => {
  const at = (place, slot, item, per, strong) => ({ place, slot, item, worth: worth(RARE, "loot", per), goal, must: [], strong });
  const x = wishOf("loot", { level: 69, list: [at("Helmet", "helmet", helmet, 2, true), at("Gloves", "gloves", gloves, 1, false)] });
  assert.deepEqual(x.rows.map((r) => [r.place, r.strong]), [["Gloves", false], ["Helmet", true]]); assert.doesNotMatch(x.note, /почти/);
});
test("скорость снарядов уже внутри урона: веса нет, но поиск её просит и при равенстве она решает", () => {
  const was = aims.of({ aim: "custom", custom: aims.fromMix({ damage: 100, life: 50, flight: 100 }) }), aim = aims.landed(was, true);
  assert.equal(aim.w.flight, undefined); assert.ok(was.w.flight > 0); assert.equal(aims.landed(was, false), was);
  assert.equal(aims.leadRefs(aim).length, 1); assert.ok(aims.leadOf({ was: { flight: 0, flying: true }, now: { flight: 30, flying: true } }, aim) > 0);
});
