"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { parseItem } = require("../src/item"), { parsePobItem } = require("../src/pob"), { rank, sameBody } = require("../src/seen");
const { seal, drains } = require("../src/advice"), runes = require("../src/runes"), { DEFAULT_PROFILE: P } = require("../src/build");

const body = (sockets, rune = "") => parseItem(["Класс предмета: Нательные доспехи", "Редкость: Редкий", "Тестовая кожа", "Броня гладиатора", "--------", "Броня: 300", "--------",
  ...(sockets ? [`Гнезда: ${sockets} `, "--------"] : []), "Уровень предмета: 66", "--------", ...(rune ? [rune, "--------"] : []), "+28% к сопротивлению холоду", "+31 к броне"].join("\n"));

test("гнёзда и руны читаются из текста игры, одинаковые руны в одной строке считаем отдельно", () => {
  assert.equal(body("S S").sockets, 2);
  assert.equal(runes.empty(body("S S")), 2);
  assert.equal(runes.empty(body("S S", "+14% к сопротивлению холоду (rune)")), 1);
  assert.equal(runes.empty(body("S S", "+28% к сопротивлению холоду (rune)")), 0);
  assert.equal(runes.empty(body("")), 0);
  // Своё свойство вещи руной не считаем, а неузнанную руну за пустое гнездо не выдаём.
  assert.equal(runes.empty(body("S S", "+77% к сопротивлению холоду (rune)")), null);
  assert.equal(runes.empty(body("S S", "Совсем новая строка руны (rune)")), null);
  assert.equal(runes.empty({ ...body("S"), sockets: undefined }), null, "старая запись о гнёздах не знает");
});
test("гнёзда надетого известны из файла Path of Building", () => {
  const w = (lines) => parsePobItem(["Rarity: RARE", "Test", "Gladiator Armour", "Armour: 300", ...lines, "Implicits: 1", "{enchant}{rune}+14% to Cold Resistance", "+30 to maximum Life"].join("\n"));
  assert.equal(runes.empty(w(["Sockets: S S", "Rune: Glacial Rune"])), 1);
  assert.equal(runes.empty(w(["Sockets: S S", "Rune: None"])), 2);
  assert.equal(runes.empty(w([])), 0);
  assert.deepEqual(w([]).mods.map((m) => !!m.rune), [true, false]);
});
test("TC-14: запас сопротивления тратится, предупреждение называет этап", () => {
  const full = (lightning) => ({ fire: 73, cold: 45, lightning }), capped = (f) => Object.fromEntries(Object.entries(f).map(([k, n]) => [k, Math.min(75, n)]));
  const say = (from, to) => seal(["Надень", "живучесть +9%"], { view: { exact: { damage: 0, life: 9, broken: [], was: { ...capped(full(from)), chaos: 10, full: full(from) }, now: { ...capped(full(to)), chaos: 10, full: full(to), cap: { fire: 75, cold: 75, lightning: 75 } } } }, sure: { level: "high", text: "" }, profile: { ...P, stage: "leveling" } }).advice;
  assert.deepEqual(say(97, 85), ["Надень", "живучесть +9%"]);
  assert.deepEqual(say(97, 82), ["Надень с оговоркой", "живучесть +9%, но придётся вернуть молнию: после кампании 72%"]);
  assert.equal(say(97, 89)[0], "Надень");
  assert.match(say(89, 81)[1], /после кампании 71%$/, "вторая замена тратит остаток, а не исходный запас");
  assert.match(say(97, 74)[1], /75 → 74%, после кампании 64%$/);
  // Предел бывает и выше 75.
  assert.equal(drains({ was: { full: full(97) }, now: { full: full(82), cap: { fire: 75, cold: 75, lightning: 80 } } }, 0).length, 0);
  assert.equal(drains({ was: { full: full(97) }, now: { full: full(76), cap: { fire: 75, cold: 75, lightning: 80 } } }, 0)[0].key, "lightning");
});
test("мелкие потери от настоящих замен складываются, свой счёт начинает новый импорт", () => {
  const at = (cold) => ({ fire: 75, cold, lightning: 75 }), cap = { fire: 75, cold: 75, lightning: 75 };
  const say = (from, to, peak) => seal(["Надень", "живучесть +9%"], { view: { exact: { damage: 0, life: 9, broken: [], was: { ...at(from), chaos: 10, full: at(from) }, now: { ...at(to), chaos: 10, full: at(to), cap } } }, sure: { level: "high", text: "" }, profile: { ...P, stage: "farmer", peak } }).advice[0];
  assert.deepEqual([[75, 73], [73, 69], [69, 65], [65, 61]].map(([a, b]) => say(a, b, at(75))), ["Надень", "Надень с оговоркой", "Надень с оговоркой", "Надень с оговоркой"]);
  assert.equal(say(69, 72, at(75)), "Надень", "сопротивление растёт, возвращать нечего");
  assert.equal(say(69, 65, null), "Надень", "потерь до этого не было");
  // Пик помнит последняя действующая отметка.
  const { mark, unmark, peakOf } = require("../src/wear"), one = parseItem("Item Class: Belts\nRarity: Rare\nOne\nLinen Belt\n--------\nItem Level: 70\n--------\n+40 to maximum Life");
  const m = mark({}, one, [], P).marks;
  m.Belt.peak = at(125);
  assert.deepEqual(peakOf(m, []), at(125));
  assert.equal(peakOf(unmark(m, "Belt").marks, []), null);
  assert.equal(peakOf(m, [{ ...one, place: "Belt" }]), null, "вещь пришла с импортом");
});
test("примерил вещь и вернул прежнюю: сопротивления примерки в счёт потерь не идут", () => {
  const { mark, peakOf, levelled } = require("../src/wear"), at = (fire) => ({ fire, cold: 75, lightning: 75 });
  const belt = (name, fire) => parseItem(`Item Class: Belts\nRarity: Rare\n${name}\nLinen Belt\n--------\nItem Level: 70\n--------\n+${fire}% to Fire Resistance`);
  const own = belt("Own", 5), a = belt("A", 31), b = belt("B", 20), ring = parseItem("Item Class: Rings\nRarity: Rare\nR\nGold Ring\n--------\nItem Level: 70\n--------\n+10 to maximum Life");
  const put = (marks, item, sums, build) => { const r = mark(marks, item, build, P); Object.assign(r.marks[r.place], levelled(marks, build, r, item, sums)); return r.marks; };
  for (const build of [[], [{ ...own, place: "Belt" }]]) {
    let m = build.length ? {} : put({}, own, at(69), []);
    m = put(put(m, a, at(69), build), b, at(95), build);
    assert.equal(peakOf(m, build).fire, 95, "сменил сильную вещь на третью: это уже потеря");
    m = put(m, own, at(84), build);
    assert.equal(peakOf(m, build)?.fire ?? 69, 69);
    m = put(m, ring, at(69), build);
    assert.equal(peakOf(m, build).fire, 69);
  }
});
// Одно гнездо и заданные числа: живучесть и сопротивления сейчас и после кампании для каждой руны.
function table(rows, pick = "") {
  const at = (r, i) => { const full = { fire: 75, cold: 75, lightning: 75, ...(r?.[i + 2] || {}) }; return { damage: 0, hit: 0, life: r?.[i] || 0, broken: [], was: view(engine({ items: [], runes: {} })), now: { ...full, full, cap } }; };
  const g = runes.plan({ ...ask, holes: { Helmet: 1 }, rivals: [], pick }, (o) => ({ ...at(rows[o.name], 0), later: at(rows[o.name], 1) }));
  let r = g.next();
  while (!r.done) r = g.next(r.value.list.map((s) => ({ ...engine(s), name: Object.values(s.runes).flat()[0] })));
  return r.value;
}
test("наборы сравниваем по этапу после кампании, а тот, что сильнее сейчас, назван рядом", () => {
  const rows = { "Body Rune": [23.9, 21.6], "Desert Rune": [20.2, 25.2] }, r = table(rows);
  assert.deepEqual([r.variants[0].key, r.picked, r.ahead, r.twin], ["*:Desert Rune", "*:Desert Rune", "*:Body Rune", ""]);
  assert.deepEqual(r.variants.find((v) => v.key === r.ahead).modes, ["Сильнее сейчас"]);
  assert.equal(table(rows, "*:Body Rune").variants[0].key, "*:Desert Rune", "выбор игрока порядок не меняет");
  assert.equal(table({ "Body Rune": [20.9, 21], "Desert Rune": [20.2, 25.2] }).ahead, "", "сейчас сильнее меньше чем на процент");
});
test("при равной живучести выше набор, которому меньше не хватает до предела, а полностью равный показан вторым", () => {
  const lack = (k, n) => [{ [k]: n }, { [k]: n }];
  const less = table({ "Body Rune": [20, 25, ...lack("fire", 60)], "Storm Rune": [20, 25, ...lack("cold", 63)] });
  assert.deepEqual([less.variants[0].key, less.twin], ["*:Storm Rune", ""]);
  const same = table({ "Glacial Rune": [20, 25, ...lack("fire", 63)], "Desert Rune": [20, 25, ...lack("cold", 63)] });
  assert.deepEqual([same.variants.length, same.variants.map((v) => v.key).sort(), same.twin], [2, ["*:Desert Rune", "*:Glacial Rune"], same.variants[1].key]);
  assert.ok(same.variants[0].modes.length > 1 && same.variants[1].modes.length === 1, "цели записаны за первым");
});
test("снимок персонажа: три «Ледника» первые, «Пустыня» и два «Ледника» равны им, карточка вещи называет то же", () => {
  const { value } = drive(runes.plan({ ...ask, rivals: [] }, compare)), three = "*:Glacial Rune|*:Glacial Rune|*:Glacial Rune";
  assert.deepEqual([value.picked, value.twin], [three, "*:Desert Rune|*:Glacial Rune|*:Glacial Rune"]);
  const on = (place) => drive(runes.mount({ holes: ask.holes, place, tier: "usual", focus: "even" }, compare)).value.runes;
  assert.deepEqual([on("Body Armour"), on("Helmet")], [[{ name: "Руна ледника", n: 2 }], [{ name: "Руна ледника", n: 1 }]]);
});
test("незнакомая запись гнёзд это «не знаю», руну сверяем без допуска", () => {
  const { sameItem } = require("../src/judge");
  for (const s of ["S-S", "2", "G S"]) assert.equal(runes.empty(body(s)), null, s);
  const mine = parsePobItem("Rarity: RARE\nTest\nGladiator Armour\nArmour: 300\nSockets: S S\nRune: None\nImplicits: 0\n+28% to Cold Resistance\n+31 to Armour");
  assert.equal(sameItem(mine, body("S S")), true);
  assert.equal(sameItem(mine, body("S S", "+14% к сопротивлению огню (rune)")), false);
});
test("одинаковые руны кладём вместе, в занятое не кладём", () => {
  const g = { rune: "Glacial Rune" }, d = { rune: "Desert Rune" }, holes = { "Body Armour": 2, Helmet: 1 };
  assert.deepEqual(runes.assign([g, d, g], holes), { "Body Armour": ["Desert Rune", "Glacial Rune"], Helmet: ["Glacial Rune"] });
  assert.equal(runes.assign([g, g, g, g], holes), null);
  assert.equal(runes.assign([g], { "Weapon 1": 2 }), null, "в лук эта руна даёт другое, его считаем отдельно");
});

// Простой движок: живучесть растёт от каждого процента стихий до предела.
const START = { fire: 73, cold: 45, lightning: 97 }, GIVES = { "Glacial Rune": { cold: 14 }, "Desert Rune": { fire: 14 }, "Storm Rune": { lightning: 14 } };
const ITEMS = { 1: { lightning: -15, cold: 20 }, 2: { spirit: -33, fire: 13 }, 3: { lightning: -8, fire: 5 } };
function engine(set) {
  const sum = { ...START, spirit: 133 };
  for (const add of [...set.items.map((i) => ITEMS[i.id]), ...Object.values(set.runes).flat().map((n) => GIVES[n] || {})]) for (const [k, n] of Object.entries(add)) sum[k] += n;
  const at = (drop) => { const f = { fire: sum.fire - drop, cold: sum.cold - drop, lightning: sum.lightning - drop }; return { f, spirit: sum.spirit, life: 1000 + 10 * Object.values(f).reduce((n, v) => n + Math.min(75, v), 0) }; };
  return { ...at(0), later: at(10) };
}
const cap = { fire: 75, cold: 75, lightning: 75 }, view = (o) => ({ ...Object.fromEntries(Object.entries(o.f).map(([k, v]) => [k, Math.min(75, v)])), full: o.f, cap, spirit: o.spirit, chaos: 10 });
const one = (o, b) => ({ damage: 0, hit: 0, life: (o.life / b.life - 1) * 100, broken: [], was: view(b), now: view(o) });
const compare = (o, b) => ({ ...one(o, b), later: one(o.later, b.later) });
function drive(gen) { const asked = []; let r = gen.next(); while (!r.done) { asked.push(...r.value.list); r = gen.next(r.value.list.map(engine)); } return { asked, value: r.value }; }
const rivals = [1, 2, 3].map((id) => ({ id, name: `Вещь ${id}`, slot: "ring", place: ["", "Ring 1", "Amulet", "Ring 2"][id], old: "", sure: { level: "high" } }));
const ask = { holes: { "Body Armour": 2, Helmet: 1 }, tier: "usual", focus: "even", min: 1, risk: 10, rivals };

test("снимок персонажа: руны закрывают стихии до предела, числа на обоих этапах", () => {
  const { value } = drive(runes.plan({ ...ask, pick: "*:Glacial Rune|*:Glacial Rune|*:Glacial Rune" }, compare)), mine = value.variants.find((v) => v.key === value.picked);
  assert.deepEqual([mine.e.now.fire, mine.e.now.cold, mine.e.now.lightning], [73, 75, 75]);
  assert.deepEqual([mine.e.later.now.fire, mine.e.later.now.cold, mine.e.later.now.lightning], [63, 75, 75]);
  assert.deepEqual(mine.reserve.cold, { now: { sum: 87, spare: 12 }, later: { sum: 77, spare: 2 } });
  const two = value.variants.find((v) => v.key === "*:Desert Rune|*:Glacial Rune|*:Glacial Rune");
  assert.deepEqual([two.e.now.full, two.e.later.now.full], [{ fire: 87, cold: 73, lightning: 97 }, { fire: 77, cold: 63, lightning: 87 }]);
});
test("следующая замена считается поверх рун и прошлых замен, дух виден, запас общий", () => {
  const pick = "*:Glacial Rune|*:Glacial Rune|*:Glacial Rune", first = drive(runes.plan({ ...ask, pick }, compare)).value;
  const ring = first.next.find((x) => x.id === 1), amulet = first.next.find((x) => x.id === 2);
  assert.equal(ring, undefined, "холод рунами уже закрыт, вещь с холодом после них ничего не даёт");
  assert.deepEqual([amulet.e.was.full.cold, amulet.e.was.spirit, amulet.e.now.spirit], [87, 133, 100]);
  const next = drive(runes.plan({ ...ask, pick, chain: [rivals[2]] }, compare)).value;
  assert.deepEqual(next.reserve.lightning, { now: { sum: 89, spare: 14 }, later: { sum: 79, spare: 4 } });
  assert.equal(next.next.every((x) => x.id !== 3 && x.e.was.full.lightning === 89), true);
  assert.equal(next.sum.was.full.cold, 45, "итог показываем против того, что сейчас на персонаже");
});
test("пустых гнёзд нет: рун не предлагаем, замены считаем", () => {
  const { value } = drive(runes.plan({ ...ask, holes: {} }, compare));
  assert.deepEqual(value.variants, []);
  assert.equal(value.picked, "");
  assert.ok(value.next.length);
});
test("сняли вещь, для которой выбраны руны: в новую они сами не переходят", () => {
  const r = { ...rivals[0], place: "Body Armour", slot: "body_armour" }, { value, asked } = drive(runes.plan({ ...ask, rivals: [r], chain: [r] }, compare));
  assert.equal(value.chain[0].loses, true);
  assert.ok(asked.filter((s) => s.items.length).every((s) => !s.runes["Body Armour"]));
});
test("новая вещь с рунами сравнивается с надетой, в которую тоже вставили руны", () => {
  const { value } = drive(runes.fit({ id: 1, place: "Body Armour", mine: 1, theirs: 2, tier: "usual", focus: "even" }, compare));
  assert.equal(value.runes.reduce((n, x) => n + x.n, 0), 1);
  assert.equal(value.worn.reduce((n, x) => n + x.n, 0), 2);
  assert.ok(value.e.was.full.cold > 45);
});
test("руны меняют слово совета только честно, и слово одно", () => {
  const old = { ...body("S S"), name: "Старая", place: "Body Armour" }, item = { ...body("S S"), name: "Новая" };
  const n = (endure) => ({ damage: 100, hit: 100, boss: 100, hitBoss: 100, endure, life: 1000, fire: 75, cold: 75, lightning: 75, chaos: 0 });
  const e = (life) => ({ place: "Body Armour", damage: 0, hit: 0, life, speed: 0, broken: [], was: n(100), now: n(100 + life), warn: [] });
  const say = (asIs, withRunes, worn = []) => rank([{ id: 1, time: 1, item }], { ...P, keep: [] }, [old], { unread: [] }, () => ({ places: [e(asIs)], missed: [], idle: [], exact: true }), () => [], () => ({ place: "Body Armour", e: e(withRunes), runes: [{ name: "Руна ледника", n: 2 }], worn }))[0].advice;
  assert.equal(say(-8, 12).label, "Придержи");
  assert.match(say(-8, 12).why, /с рунами станет лучше надетой: живучесть \+12%/);
  assert.equal(say(-8, -3).label, "Хуже надетой");
  assert.equal(say(12, -9, [{ name: "Руна ледника", n: 2 }]).label, "Спорная замена");
  assert.equal(say(12, 20).label, "Надень");
});
test("надетую вещь с новыми рунами узнаём как ту же", () => {
  assert.equal(sameBody(body("S S"), body("S S", "+14% к сопротивлению холоду (rune)")), true);
  assert.equal(sameBody(body("S S"), body("S S")), false, "рун не было и нет, это дело обычной сверки");
  const other = body("S S", "+14% к сопротивлению холоду (rune)");
  other.mods.find((m) => m.ref === "# to Armour").value = 90;
  assert.equal(sameBody(body("S S"), other), false);
});
