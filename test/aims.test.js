"use strict";
// Цели и рейтинг мест: одна мерка на всё окно. Вещи и числа здесь выдуманные.
const test = require("node:test");
const assert = require("node:assert/strict");
const aims = require("../src/aims");
const { parseItem } = require("../src/item");
const { searchFor, fullGoals } = require("../src/trade");
const { roomPlan, bestFind } = require("../src/room");
const { wantsOf, guideRows, guideShare, locksOf, cleanLocks } = require("../src/wants");
const { slotsOf, colsOf, reachOf, PLACES } = require("../src/slots"), { alertsOf, sheetOf, nextOne } = require("../src/board");
const { GUIDES } = require("../src/build"), { viewsOf } = require("../src/views"), { stats: STATS } = require("../src/data/trade.json");

const SET = GUIDES.farmer.set, make = (cls, base, head, ...mods) => parseItem([`Item Class: ${cls}`, "Rarity: Rare", "Test Thing", base, "--------", ...head, "Item Level: 70", "--------", ...mods].join("\n"));
const e = (damage, life, was = {}, now = {}) => ({ damage, life, was, now });

test("урон и защита по весам цели, внутри них ничего не складывается дважды", () => {
  const swap = e(10, -4, { rate: 2, crit: 5 }, { rate: 3, crit: 9 });
  assert.equal(aims.gain(swap, "even"), 10 * 1 + -4 * 0.5 + -4 * 0.5);
  assert.equal(aims.gain(swap, "glass"), 10 - 0.2, "рост скорости атаки и крита уже внутри урона");
  assert.equal(aims.gain({ ...swap, boss: 30 }, "boss"), 30 * 2 - 4);
});
test("каждая цель меняет порядок сама: бег важен фарму, редкость добыче, мана боссам", () => {
  const list = { damage: e(8, 0), run: e(0, 0, { run: 0 }, { run: 10 }), loot: e(0, 0, { loot: 0 }, { loot: 12 }), life: e(0, 9), mana: e(0, 0, { mana: { net: -10, seconds: 20 } }, { mana: { net: -5, seconds: 40 } }) };
  const first = (aim) => Object.entries(list).sort((a, b) => aims.gain(b[1], aim) - aims.gain(a[1], aim))[0][0];
  assert.deepEqual(["farm", "loot", "life", "glass"].map(first), ["run", "loot", "life", "damage"]);
  assert.ok(aims.gain(list.mana, "boss") > 0 && aims.gain(list.mana, "clear") === 0);
});
test("своя цель от масштаба не зависит: 0–3 и 0–100 дают один порядок", () => {
  const w = (k) => aims.of({ aim: "custom", custom: { damage: 2 * k, life: 1 * k, hits: 0 } }).w;
  assert.deepEqual(w(1), w(1.5));
  assert.deepEqual(aims.cleanCustom({ damage: 0, boss: 0, life: 0, hits: 0, pool: 0, resist: 0 }), aims.START, "без единой цели выбирать не из чего");
});
test("старые настройки переходят в цели и второй раз не переделываются", () => {
  assert.equal(aims.migrate({ focus: "life" }).aim, "life");
  assert.equal(aims.migrate({ focus: "even" }, { guide: true }).aim, "guide");
  assert.equal(aims.migrate({ aim: "glass", focus: "even" }).aim, "glass");
  const old = aims.migrate({ focus: "damage" });
  assert.equal(old.aim, "custom");
  assert.deepEqual(aims.migrate({ ...old, modes: true, focus: "life" }), old);
});

const worth = { "Adds # to # Lightning damage to Attacks": { damage: 12, life: 0, at: 20 }, "#% increased Attack Speed": { damage: 6, life: 0, at: 12 }, "# to maximum Life": { damage: 0, life: 9, at: 100 }, "#% to Cold Resistance": { damage: 0, life: 6, at: 28 }, "#% increased Movement Speed": { damage: 0, life: 0, at: 30, run: 20 } };
const quiver = make("Quivers", "Broadhead Quiver", [], "+1 to Level of all Projectile Skills", "14% increased Attack Speed", "Gain 13 Mana per enemy killed");
const gloves = make("Gloves", "Barbed Bracers", ["Evasion Rating: 100"], "+40 to maximum Life", "+20% to Cold Resistance");
const now = { level: 66, fire: 75, cold: 60, lightning: 75, chaos: 10, str: 90, dex: 130, int: 50, needs: { str: 35, dex: 90, int: 20 }, caps: {} };
const look = (item, more = {}) => searchFor({ slot: item.slot, worth }, item, { now, focus: "guide", ...more });
const fullOf = (item) => fullGoals(SET, [{ ...item, place: "X", markedAt: 0 }], now, { since: 1 });

test("обязательное в окне это ровно условия поиска", () => {
  const search = look(quiver, { full: fullOf(quiver) }), req = wantsOf({ slot: "quiver", item: quiver, r: { worth, made: [] }, search, aim: aims.resolve("guide"), gear: SET.gear, guideFirst: true });
  assert.deepEqual(req.must.map((x) => [x.name, x.now, x.goal, x.ok]), [["уровень снарядов", 1, 1, true], ["скорость атаки", 14, 14, true]]);
  const and = search.query.stats.find((s) => s.type === "and").filters.map((f) => f.value.min);
  assert.deepEqual(and, req.must.map((x) => x.goal));
  assert.deepEqual(req.want.map((x) => [x.name, x.now, x.goal]), [["скорость снарядов", 0, 36], ["урон умений лука", 0, 36], ["урон молнией", 0, 30.5]]);
  assert.deepEqual(req.keep.map((x) => [x.name, x.now]), [["мана за убийство", 13]]);
});
test("закреплённое держится на любой ступени поиска и в выборе вещи", () => {
  const ids = ["#% increased Attack Speed"], locks = locksOf(ids, { slot: "gloves", item: gloves, gear: SET.gear, worth });
  assert.deepEqual(locks, { "#% increased Attack Speed": 14 }, "на надетом нет, держим число гайда");
  for (const step of [0, 1, 2, 3]) assert.ok(look(gloves, { locks, step }).asks.some((a) => a.ref === ids[0] && a.min === 14), `ступень ${step}`);
  const s = look(gloves, { locks });
  assert.equal(s.fits(gloves), false);
  assert.equal(s.fits(make("Gloves", "Barbed Bracers", ["Evasion Rating: 100"], "15% increased Attack Speed")), true);
  assert.equal(look(gloves).fits(gloves), true);
});
test("закрепить то, чего сайт не найдёт, нельзя, а мусор в настройках пропадает", () => {
  // 17 сложились из основы (8) и свойства (9): одним свойством столько не бывает, держим то, что написано в «Ищем».
  const ALL = "#% to all Elemental Resistances", ring = make("Rings", "Prismatic Ring", [], "+9% to all Elemental Resistances", "+8% to all Elemental Resistances");
  assert.deepEqual(locksOf([ALL], { slot: "ring", item: ring, worth: { [ALL]: { at: 13 } } }), { [ALL]: 13 });
  assert.deepEqual(locksOf(["#% Surpassing chance to Pierce a target"], { slot: "quiver", item: make("Quivers", "Broadhead Quiver", [], "100% chance to Pierce an Enemy"), worth: { "#% Surpassing chance to Pierce a target": { at: 500 } } }), {});
  assert.deepEqual(cleanLocks({ Gloves: ["# to maximum Life", "# to maximum Life", 5, "ерунда"], Нос: ["# to maximum Life"], Belt: "x" }, ["Gloves", "Belt"]), { Gloves: ["# to maximum Life"] });
  assert.deepEqual(cleanLocks(null, ["Gloves"]), {});
});

const row = (place, slot, more) => ({ place, slot, gain: 0, score: 0, damage: 0, life: 0, want: [], refs: [], made: [], about: [], ...more });
const worn = PLACES.map(([place, slot]) => ({ place, slot, name: place }));
test("в рейтинге всегда десять мест, а слабый пример не значит «лучше нет»", () => {
  const list = slotsOf({ worn, aim: aims.resolve("even"), ready: true, room: [row("Gloves", "gloves", { gain: 8, score: 8, damage: 8 }), row("Belt", "belt", { gain: -6, score: -6, damage: -1, life: -5 }), row("Boots", "boots", { gain: -2, score: -2, damage: 20, life: -22 })] });
  assert.equal(list.length, 10);
  assert.deepEqual(list.slice(0, 3).map((x) => [x.place, x.strong, x.level]), [["Gloves", false, "mid"], ["Boots", false, "trade"], ["Belt", true, "low"]]);
  assert.match(list[2].why.join(" "), /лучше на рынке может быть/);
  assert.equal(list[2].main.tone, "even");
  assert.ok(list.slice(3).every((x) => x.gain === null && x.score === null), "непосчитанное не ноль");
});
test("у каждой цели свои столбцы, не больше четырёх, и последний объясняет порядок", () => {
  for (const a of aims.AIMS) for (const set of [false, true]) { const cols = colsOf(aims.of({ aim: a.id }), set); assert.ok(cols.length > 1 && cols.length <= 4 && cols.every((c) => c.name.length <= 12), a.id); assert.equal(cols.some((c) => c.id === (a.id === "guide" && set ? "done" : "score")), true); }
  const was = { rate: 2, run: 20, flight: 30, mana: { net: -10, seconds: 30 } }, next = { rate: 2.5, run: 25, flight: 30, mana: null };
  const go = (aim, more) => slotsOf({ worn, aim: aims.resolve(aim), was, ready: true, set: true, room: [row("Weapon 2", "quiver", { now: next, score: 3, ...more })] })[0].cells;
  const farm = go("farm");
  assert.deepEqual([farm.run.text, farm.rate.text, farm.flight.text, farm.score.text], ["+5%", "+0,5", "", "+3"]);
  assert.deepEqual([go("boss").mana.text, go("boss").drain.text], ["хватит", ""], "секунд нет, число не выдумываем");
  assert.equal(go("guide", { set: { done: 0.58, guide: true } }).done.text, "58%");
});
test("доля гайда: среднее по его свойствам, сверх цели не засчитываем", () => {
  const bow = (dmg) => make("Bows", "Obliterator Bow", [`Physical Damage: ${dmg}-${dmg}`, "Attacks per Second: 1.00"], "+5% to Cold Resistance"), share = (slot, item, set = SET) => guideShare(guideRows(slot, item, set));
  assert.equal(share("gloves", gloves, { gear: { gloves: [["# to maximum Life", 80], ["#% to Cold Resistance", 10], ["#% increased Attack Speed", 14], ["#% to Fire Resistance", 20]] } }), 0.375);
  assert.equal(share("gloves", gloves, {}), null, "гайд молчит");
  assert.equal(share("bow", bow(SET.dps / 3)), 1 / 3); assert.equal(share("bow", bow(SET.dps * 2)), 1, "лук любой самый сильный, мерим урон в секунду");
  for (const slot of Object.keys(SET.gear)) assert.ok(guideRows(slot, gloves, SET).every((x) => x.name) && guideRows(slot, gloves, SET).length >= (slot === "bow" ? 1 : SET.gear[slot].length), slot);
});
test("булавка не меняет долю гайда и место в рейтинге, пока вещь та же", () => {
  for (const item of [gloves, quiver]) {
    const see = (ids) => { const full = fullOf(item), locks = locksOf(ids, { slot: item.slot, item, gear: SET.gear, worth }), rows = guideRows(item.slot, item, SET); return { share: guideShare(rows), parts: viewsOf({ slot: item.slot, item, r: null, shop: look(item, { full, locks }), req: wantsOf({ slot: item.slot, item, r: { worth, made: [] }, search: look(item, { full, locks }), aim: aims.resolve("guide"), gear: SET.gear, guideFirst: true, locks }), set: { guide: true, done: guideShare(rows), rows }, aim: aims.resolve("guide"), gear: SET.gear, level: 69 }).parts }; };
    const free = see([]);
    assert.ok(Math.abs(free.parts.reduce((n, x) => n + x.v, 0) - (1 - free.share) * 100) < 0.3, "слагаемые сходятся с долей");
    for (const ref of [...SET.gear[item.slot].map(([r]) => r), "# to maximum Mana", "# to maximum Life"]) assert.deepEqual(see([ref]), free, ref);
  }
});
test("закреплённое число доходит до поиска целиком: сверяем сами числа на всех ступенях", () => {
  const RUN = "#% increased Movement Speed", boots = make("Boots", "Laced Boots", ["Evasion Rating: 100"], "20% increased Movement Speed", "+40 to maximum Life");
  const asked = (s, ref) => s.query.stats.filter((x) => x.type === "and").flatMap((x) => x.filters).filter((f) => [STATS[ref]].flat().includes(f.id)).map((f) => f.value.min);
  const mins = (item, ref, more) => [0, 1, 2, 3].map((step) => { const s = look(item, { ...more, step }), got = asked(s, ref), row = s.asks.filter((a) => a.ref === ref); assert.equal(got.length, 1, `${ref}: условие одно`); assert.deepEqual(row.map((a) => a.min), got, "окно показывает то же"); return got[0]; });
  const full = fullOf(boots), locks = locksOf([RUN], { slot: "boots", item: boots, gear: SET.gear, worth });
  assert.deepEqual(mins(boots, RUN, { full }), [30, 30, 25, 25]);
  assert.deepEqual(mins(boots, RUN, { full, locks }), [35, 35, 35, 35]);
  assert.match(look(boots, { full, locks }).must.join(), /бега не меньше 35%/);
  assert.deepEqual(mins(boots, RUN, { full, locks: { [RUN]: 10 } }), [30, 30, 30, 30], "булавка условие не ослабляет и со ступенями держит");
  assert.deepEqual(mins(quiver, "#% increased Attack Speed", { full: fullOf(quiver), locks: { "#% increased Attack Speed": 16 } }), [16, 16, 16, 16]);
  for (const [item, place] of [[gloves, "gloves"], [boots, "boots"], [quiver, "quiver"]]) for (const mode of [{}, { full: fullOf(item) }, { rule: SET }]) for (const [ref] of SET.gear[place]) {
    const held = locksOf([ref], { slot: place, item, gear: SET.gear, worth });
    if (STATS[ref] && held[ref]) for (const min of mins(item, ref, { ...mode, locks: held })) assert.ok(min >= Math.floor(held[ref]), `${place} ${ref} ${min}`);
  }
  // Урон лука и уклонение нагрудника: булавка держит число, которое видно в окне, обычный поиск его ослабляет.
  const bow = make("Bows", "Obliterator Bow", ["Physical Damage: 100-100", "Attacks per Second: 1.00"], "20% increased Attack Speed"), vest = make("Body Armours", "Layered Vest", ["Evasion Rating: 400"], "+40 to maximum Life"), at = (item, k, more) => [0, 1, 2, 3].map((step) => look(item, { ...more, step }).query.filters.equipment_filters?.filters[k]?.min ?? null);
  const dps = at(bow, "dps", { locks: { dps: 1 } }), ev = at(vest, "ev", { full: fullOf(vest), locks: { ev: 1 } });
  assert.deepEqual(dps, [130, 130, 130, 130]); assert.ok(ev[0] > 700 && ev.every((v) => v === ev[0]), String(ev));
  assert.equal(look(bow, { locks: { dps: 1 } }).fits(bow), false);
});
test("колчан набора без сильных свойств поиску не подходит", () => {
  const s = look(quiver, { full: fullOf(quiver) }), q = (...mods) => make("Quivers", "Broadhead Quiver", [], ...mods);
  assert.equal(s.fits(q("+9 to Dexterity")), false); assert.equal(s.fits(q("+1 to Level of all Projectile Skills")), false);
  assert.equal(s.fits(q("+1 to Level of all Projectile Skills", "12% increased Attack Speed")), true);
  assert.equal(look(quiver).fits(q("+9 to Dexterity")), true, "одной вещи гайд условий не ставит");
});
test("мана в поиске: измеренное важнее нашей оценки, но вместе они не складываются", () => {
  const REGEN = "#% increased Mana Regeneration Rate", ring = make("Rings", "Gold Ring", [], "+40 to maximum Life"), at = (manaGain, focus = "boss") => searchFor({ slot: "ring", worth: { ...worth, [REGEN]: { damage: 0, life: 0, at: 30, manaGain, manaBoss: manaGain } } }, ring, { now, focus, full: fullOf(ring) });
  const low = at(0), high = at(50);
  assert.ok(high.worth[REGEN].g > low.worth[REGEN].g); assert.equal(high.worth[REGEN].g, aims.gain({ damage: 0, life: 0, manaBoss: 50 }, "boss"));
  assert.ok(low.rough.includes(REGEN) && !high.rough.includes(REGEN), "про свою оценку говорим, про измеренное нет");
  assert.equal(at(50, "even").worth[REGEN].g, at(0, "even").worth[REGEN].g, "цели без маны она не нужна");
});
test("скорость снарядов колчана: берём большее из расчёта и оценки, а не сумму", () => {
  const F = "#% increased Projectile Speed", at = (damage) => searchFor({ slot: "quiver", worth: { ...worth, "#% increased Attack Speed": { damage: 6, life: 0, at: 12 }, [F]: { damage, life: 0, at: 30 } } }, quiver, { now, focus: "even", full: fullOf(quiver) });
  assert.equal(at(0).worth[F].g, 0.15 * 30 * 6 / 12); assert.ok(at(0).rough.includes(F));
  assert.equal(at(9).worth[F].g, 9); assert.ok(!at(9).rough.includes(F));
});
test("ману у босса считаем по бою с боссом", () => {
  const n = (net, boss) => ({ mana: { net, seconds: 20 }, manaBoss: { net: boss, seconds: -700 / boss } }), x = { damage: 0, life: 0, was: n(-35, -35), now: n(-35, -28) };
  assert.equal(aims.gain(x, "clear"), 0); assert.ok(aims.gain(x, "boss") > 0);
  assert.equal(aims.gain(aims.axes(x), "boss"), aims.gain(x, "boss"), "сохранённая мерка даёт то же");
  const old = { ...x, was: { mana: x.was.mana }, now: { mana: x.now.mana } }; assert.equal(aims.gain(old, "boss"), 0, "без боя с боссом берём обычную");
});
test("в новом наборе пример не теряет стихии старой вещи: их добирает остальной набор", () => {
  const plan = roomPlan([{ ...gloves, place: "Gloves" }], { level: 66 })[0], each = [...plan.adds.prefix, ...plan.adds.suffix].map((a) => ({ damage: a.refs[0] === "#% increased Attack Speed" ? 9 : 0, life: 0 }));
  const cold = (points) => bestFind(plan, each, "even", points).mods.flat().filter((l) => /^\+.*Cold Resistance/.test(l));
  assert.deepEqual([cold(null), cold({})], [[], ["+20% to Cold Resistance"]]);
});
test("первым делом не советуем вещь, от которой по цели толку нет", () => {
  const next = [{ kind: "wear", title: "Примерь «A»", e: e(0, -4) }, { kind: "find", title: "" }], go = (v) => nextOne({ next: v, worth: (x) => aims.gain(x, "even"), min: 2 });
  assert.equal(go(next).act.kind, "find");
  assert.equal(go([{ ...next[0], e: e(9, 0) }]).act.kind, "wear");
  assert.equal(go([next[0]]), null);
});
test("предупреждаем об отставшем дереве и неизвестных талантах", () => {
  const sheet = sheetOf({ damage: 1, full: { fire: 80, cold: 80, lightning: 80 }, chaos: 50 }), keys = (tree) => alertsOf({ now: sheet, tree }).map((x) => x.key);
  assert.deepEqual(keys({ file: 66, level: 67, behind: 1, lost: 2, old: true }), ["nodes", "tree", "version"]);
  assert.deepEqual(keys({ file: 66, level: 66, behind: 0, lost: 0, old: false }), []);
});
test("шаг плана с живучестью в минус объясняет, что взамен крепче сильный удар", () => {
  const h = (n) => ({ hits: { physical: n, fire: n } }), s = { kind: "wear", name: "A", old: "B", e: e(0, -4, h(100), h(111)) };
  assert.deepEqual(nextOne({ full: { steps: [s] } }).why, ["Вместо «B»", "сильный удар +11%"]);
});

test("зачистка: скорость атаки видна, пустых столбцов нет, охват назван отдельно", () => {
  const was = { rate: 2, arrows: 2, pierce: 1, flight: 30, run: 20 }, room = [row("Gloves", "gloves", { damage: 20, gain: 20, score: 40, now: { ...was, rate: 2.3 } }), row("Boots", "boots", { gain: 5, score: 5, now: { ...was, run: 30 } })];
  assert.deepEqual(colsOf(aims.resolve("clear"), true, room, was).map((c) => c.id), ["damage", "rate", "run", "score"]);
  const list = slotsOf({ worn, aim: aims.resolve("clear"), was, ready: true, set: true, room });
  for (const id of ["damage", "rate", "run", "score"]) assert.ok(list.some((s) => s.cells[id].text), id);
  assert.match(reachOf({ ...was, flying: true }), /снарядов 2, пронзают целей: 1, скорость снарядов \+30%, она уже внутри урона/);
  assert.ok(!/уже внутри/.test(reachOf(was).split(". ")[0])); assert.equal(reachOf(null), "");
});
