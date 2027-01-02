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
function table(rows, pick = "", late = undefined) {
  const at = (r, i) => { const full = { fire: 75, cold: 75, lightning: 75, ...(r?.[i + 2] || {}) }; return { damage: 0, hit: 0, life: r?.[i] || 0, broken: [], was: view(engine({ items: [], runes: {} })), now: { ...full, full, cap } }; };
  const g = runes.plan({ ...ask, holes: { Helmet: 1 }, rivals: [], pick, goals: { ehp: 2, hits: 2, pool: 0, resist: 0, late } }, (o) => ({ ...at(rows[o.name], 0), later: at(rows[o.name], 1) }));
  let r = g.next();
  while (!r.done) r = g.next(r.value.list.map((s) => ({ ...engine(s), name: Object.values(s.runes).flat()[0] })));
  return r.value;
}
test("первым идёт лучший на оба этапа, лучший сейчас и лучший потом названы отдельно, а замена после кампании посчитана", () => {
  const rows = { "Body Rune": [26.9, 29], "Desert Rune": [21.8, 31.8] }, r = table(rows), modes = (x, key) => x.variants.find((v) => v.key === key).modes;
  assert.deepEqual([r.variants[0].key, r.picked, r.ahead, r.twin], ["*:Body Rune", "*:Body Rune", "", ""]);
  assert.ok(modes(r, "*:Body Rune").includes("Лучший сейчас") && modes(r, "*:Desert Rune").includes("Лучший после кампании"));
  assert.deepEqual([r.swap.from[0].name, r.swap.to[0].name], ["Руна тела", "Руна пустыни"]);
  const other = table({ "Body Rune": [23.9, 21.6], "Desert Rune": [20.2, 26.2] });
  assert.deepEqual([other.variants[0].key, other.ahead, other.swap], ["*:Desert Rune", "*:Body Rune", null]);
  assert.equal(table(rows, "*:Desert Rune").variants[0].key, "*:Body Rune", "выбор игрока порядок не меняет");
});
test("кампания почти пройдена: первым идёт набор, который сильнее после неё", () => {
  const rows = { "Body Rune": [26.9, 29], "Desert Rune": [21.8, 31.8] };
  assert.equal(table(rows, "", runes.lateOf(40)).variants[0].key, "*:Body Rune");
  for (const level of [65, 67, 100]) assert.equal(table(rows, "", runes.lateOf(level)).variants[0].key, "*:Desert Rune");
  assert.equal(runes.lateOf(null), 0.5, "уровень неизвестен, этапы равны");
});
test("особую руну в надетой вещи узнаём по строке из игры, вторую такую движок не разрешит", () => {
  const { THINGS = require("../src/data/loot.json").things } = {}, { matchLine } = require("../src/item");
  const line = THINGS["The Greatwolf's Rune of Willpower"][3]["Body Armour"][0], mod = { ...matchLine(line), text: line, rune: true };
  const name = "The Greatwolf's Rune of Willpower";
  assert.deepEqual(runes.rareIn([{ slot: "body_armour", mods: [mod] }]), [name]);
  assert.deepEqual(runes.rareIn([{ slot: "body_armour", mods: [{ ...mod, rune: false }] }]), [], "обычное свойство это не руна");
  assert.deepEqual(runes.rareIn([{ slot: "body_armour", mods: [mod], runes: [name] }]), [], "из файла имя известно самому движку");
  assert.deepEqual(runes.rareIn([{ slot: "ring", mods: [mod] }]), []);
  const g = runes.plan({ ...ask, rivals: [], had: [name] }, compare);
  assert.deepEqual(g.next().value.had, [name], "движок получает занятые руны с каждым вопросом");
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

// Числа настоящего движка на условном персонаже: чем меряем набор, решает игрок, а не одно EHP.
const HITS = { physical: 1562, fire: 5219, cold: 2562, lightning: 5636, chaos: 1566 };
const sized = (life, hp, hit) => ({ damage: 0, life, broken: [], was: { ...view(engine({ items: [], runes: {} })), life: 1400, hits: HITS }, now: { ...view(engine({ items: [], runes: {} })), life: hp, hits: { ...HITS, ...hit } } });
function goalsOf(goals, rows) {
  const g = runes.plan({ ...ask, holes: { Helmet: 1 }, rivals: [], goals }, (o) => ({ ...(rows[o.name] || sized(0, 1400, {})), later: rows[o.name] || sized(0, 1400, {}) }));
  let r = g.next();
  while (!r.done) r = g.next(r.value.list.map((s) => ({ name: Object.values(s.runes).flat()[0] })));
  return r.value;
}
test("здоровье и EHP не главные сами по себе: порядок задают важности игрока", () => {
  const rows = { "Body Rune": sized(5, 1475, { physical: 1640 }), "Glacial Rune": sized(8, 1400, { cold: 3437 }), "Desert Rune": sized(9, 1400, { fire: 5636 }) };
  const first = (goals) => goalsOf({ ehp: 0, hits: 0, pool: 0, resist: 0, ...goals }, rows).variants[0].key;
  assert.deepEqual([first({ ehp: 2 }), first({ hits: 2 }), first({ pool: 2 })], ["*:Desert Rune", "*:Glacial Rune", "*:Body Rune"]);
  assert.deepEqual(runes.cleanGoals({ ehp: 0, hits: 0, pool: 0, resist: 0 }), runes.GOALS, "без единой цели выбирать не из чего");
  assert.deepEqual(runes.cleanGoals({ ehp: 9, pool: "3" }), { ...runes.GOALS, ehp: 3 });
});
test("польза каждого гнезда складывается в набор, запас сверх предела назван запасом", () => {
  const pick = "*:Glacial Rune|*:Glacial Rune|*:Glacial Rune", { value } = drive(runes.plan({ ...ask, rivals: [], pick }, compare)), { steps, others } = value.why;
  assert.deepEqual(steps.map((s) => s.now.join()), ["холод 45 → 59%", "холод 59 → 73%", "холод 73 → 75% и запас 12"]);
  assert.equal(steps[2].then.join(), "холод 63 → 75% и запас 2");
  assert.ok(others.some((x) => x.name === "Руна пустыни") && !others.some((x) => x.name === "Руна ледника"));
  assert.equal(others.find((x) => x.name === "Руна шторма" || x.en === "Storm Rune").now.join(), "молния уже 75%, всё ушло в запас: 36");
  assert.equal(value.full, true);
});
test("мал уровень для больших рун: берём размер поменьше, а не молчим", () => {
  const g = runes.plan({ ...ask, tier: "perfect", rivals: [] }, compare);
  let r = g.next();
  while (!r.done) r = g.next(r.value.list.map((s) => (Object.values(s.runes).flat().some((n) => /^(Perfect|Greater) /.test(n)) ? { bad: true } : engine(s))));
  assert.equal(r.value.size, "usual");
  assert.ok(r.value.variants.length);
});
test("особые руны пробуем только по местам, где они работают, а те, что нельзя заменить, не предлагаем", () => {
  const body = runes.specials({ "Body Armour": 1 }), names = body.map((p) => p.rune);
  assert.ok(names.includes("The Greatwolf's Rune of Willpower") && names.includes("Soul Core of Citaqualotl"));
  assert.ok(!names.includes("Legacy of Blackbraid"), "её нельзя ни извлечь, ни заменить");
  assert.ok(!names.some((n) => /^(Greater |Perfect |Lesser )?(Glacial|Body) Rune$/.test(n)));
  assert.ok(!runes.specials({ Helmet: 1 }).some((p) => p.rune === "The Greatwolf's Rune of Willpower"));
  const wolf = (s) => Object.values(s.runes).flat().filter((n) => /Greatwolf/.test(n)).length;
  const g = runes.plan({ ...ask, rare: true, rivals: [] }, compare);
  let r = g.next();
  while (!r.done) r = g.next(r.value.list.map((s) => { const o = engine(s), n = wolf(s); if (n > 1) return { bad: true }; for (const x of [o, o.later]) x.life *= 1 + n * 0.2; return o; }));
  const rare = r.value.variants.find((v) => v.notes.length);
  assert.notEqual(r.value.picked, rare.key, "особая руна не первая: её оговорки читает игрок");
  assert.match(rare.notes[0].lines[0], /из маны/);
  assert.equal(rare.notes[0].mana, true);
});
