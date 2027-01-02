"use strict";
// Случаи из проверки цепочки советов: твёрдое «Надень» не должно появляться зря.
const test = require("node:test");
const assert = require("node:assert/strict");
const { parseItem } = require("../src/item");
const { parseBuild } = require("../src/pob");
const { createExact } = require("../src/exact");
const { rank } = require("../src/seen");
const { judge } = require("../src/judge");
const { stats } = require("../src/passives");
const { DEFAULT_PROFILE: P } = require("../src/build");

const item = (cls, base, name, ...mods) => parseItem(`Item Class: ${cls}\nRarity: Rare\n${name}\n${base}\n--------\nItem Level: 70\n--------\n${mods.join("\n")}`);
const ring = (name, life = 40) => item("Rings", "Ruby Ring", name, `+${life} to maximum Life`);
const same = { damage: 1000, boss: 1000, endure: 1000, life: 1000, pool: 700, rate: 2, arrows: 3, run: 30, mana: null, fire: 75, cold: 75, lightning: 75, chaos: 0 };
const place = (name, e = {}) => ({ place: name, damage: 12, life: 0, speed: 0, broken: [], was: same, now: same, ...e });
const A = { ...ring("Old A"), place: "Ring 1" }, B = { ...ring("Old B"), place: "Ring 2" };
// Совет по новому кольцу. e: что посчитал движок на каждом месте.
const ask = (places, { worn = [A, B], full = { unread: [] }, profile = {}, ...more } = {}) =>
  rank([{ id: 1, item: ring("New", 60) }], { ...P, ...profile }, worn, full, () => ({ exact: true, missed: [], places, ...more }))[0];
const both = (e) => [place("Ring 1", e), place("Ring 2", { damage: -20, life: -20 })];
const label = (...a) => ask(...a).advice.label;

test("чистая вещь с хорошей прибавкой по-прежнему даёт твёрдое «Надень»", () => assert.equal(label(both()), "Надень"));
test("непонятое свойство снимаемой вещи снижает доверие только к её замене и названо словами", () => {
  const r = ask(both(), { wornMissed: { "Ring 1": ["Strange line"] } });
  assert.equal(r.advice.label, "Вероятно лучше");
  assert.match(r.sure.text, /Strange line.*Выгода может быть меньше/);
  const worse = [place("Ring 1", { damage: -9 }), place("Ring 2", { damage: -20 })];
  assert.equal(label(worse, { wornMissed: { "Ring 1": ["Strange line"] } }), "Хуже надетой");
  assert.equal(label(both(), { wornMissed: { "Weapon 2": ["Strange line"] } }), "Надень");
});
test("пустое место: требования и живучесть проверяются, второе кольцо не мешает", () => {
  const one = { worn: [A] };
  const r = ask([place("Ring 1", { damage: 1, life: 0 }), place("Ring 2", { damage: 9 })], one);
  assert.deepEqual([r.advice.label, r.compare.place, r.compare.where], ["Надень", "Ring 2", "Место под второе кольцо свободно"]);
  assert.equal(label([place("Ring 1", { broken: ["5 силы"] }), place("Ring 2", { broken: ["5 силы"] })], one), "Не надевай");
  assert.equal(label([place("Ring 1", { life: -20, damage: 90 }), place("Ring 2", { life: -20, damage: 90 })], one), "Рискованно");
  // Без расчёта твёрдого слова нет.
  assert.equal(rank([{ id: 1, item: ring("New", 60) }], P, [A], { unread: [] })[0].advice.label, "Предварительно интересно");
});
test("вещь в билде не разобрали: место занято, а не свободно", () => {
  const xml = `<PathOfBuilding2><Build level="66"/><Items><Item id="1">Rarity: RARE\nOdd\nUnheard Thing\nImplicits: 0\n</Item><ItemSet id="1"><Slot name="Ring 1" itemId="1"/></ItemSet></Items></PathOfBuilding2>`;
  assert.deepEqual(parseBuild(xml).unread, ["Ring 1"]);
  const hid = { worn: [B], full: { unread: ["Ring 1"] } };
  assert.equal(label(both(), hid), "Вероятно лучше");
  assert.equal(rank([{ id: 1, item: ring("New", 60) }], P, [B], hid.full)[0].advice.label, "Недостаточно данных");
});
test("потеря живучести больше порога рискованна при любой прибавке урона, порог выбирает игрок", () => {
  assert.equal(label(both({ damage: 80, life: -12 })), "Рискованно");
  assert.equal(label(both({ damage: 80, life: -12 }), { profile: { risk: 20 } }), "Надень");
});
test("за большую прибавку тоже платят: скорость атаки, стрелы, босс, сопротивления, здоровье, мана, хаос", () => {
  const pay = (now, damage = 12) => { const a = ask(both({ damage, now: { ...same, ...now } })).advice; return [a.label, a.why]; };
  const cases = [[{ rate: 1.7 }, /скорость атаки −15%/], [{ arrows: 2 }, /снарядов станет меньше/], [{ boss: 940 }, /урон по боссу −6%/], [{ cold: 27 }, /холод упадёт до 27%/],
    [{ life: 800 }, /здоровье −200/], [{ mana: { net: -40, seconds: 18 } }, /кончится за 18 с/], [{ chaos: -30 }, /хаос упадёт до −30%/]];
  for (const [now, why] of cases) { const [l, w] = pay(now); assert.equal(l, "Спорная замена", w); assert.match(w, why); }
  // Малая прибавка не проходит легче большой.
  for (const now of [{ boss: 850 }, { mana: { net: -40, seconds: 8 } }, { chaos: -40, life: 700 }, { cold: 10 }]) assert.equal(pay(now, 4)[0], "Спорная замена", JSON.stringify(now));
  assert.equal(pay({}, 4)[0], "Надень");
  // Мелкая потеря или прибавка втрое больше неё: советуем твёрдо.
  assert.equal(pay({ rate: 1.95 })[0], "Надень");
  assert.equal(pay({ rate: 1.7 }, 60)[0], "Надень");
  assert.equal(pay({ boss: 940 }, 30)[0], "Надень");
});
test("урон и живучесть те же: изменение сопротивлений всё равно названо", () => {
  const level = (cold, next) => ask(both({ damage: 0.5, was: { ...same, cold }, now: { ...same, cold: next } })).advice;
  assert.match(level(27, 45).why, /холод 27 → 45%/);
  assert.equal(level(27, 45).label, "Норм");
  assert.equal(level(70, 40).label, "Хуже надетой");
});
test("непонятая строка без чисел замечена, а пояснение игры нет", () => {
  const q = parseItem("Item Class: Quivers\nRarity: Rare\nQ\nBroadhead Quiver\n--------\nItem Level: 70\n--------\n+40 to maximum Life\nSomething wholly new\n--------\nCan only be equipped if you are wielding a Bow.");
  assert.deepEqual(q.unknown, ["Something wholly new"]);
});
test("полезное свойство с малым числом: сказано, что выпало слабо", () => {
  const s = judge(item("Rings", "Ruby Ring", "R", "+5 to maximum Life"), P).stats[0];
  assert.deepEqual([s.label, /но слабо/.test(s.use)], ["Говно", true]);
});
test("свойства талантов по-русски, даже разбитые на строки", () => {
  assert.deepEqual(stats(["12% increased Armour and Evasion Rating", "Line nobody knows"]), ["12% увеличение брони и уклонения", "Line nobody knows"]);
});

const engine = { root: "r", library: "l" };
function fake() {
  const asked = [], child = { on(k, f) { this[k] = f; }, kill() {}, send(q) { asked.push(q); } };
  const until = async (cmd) => { for (;;) { const i = asked.findIndex((q) => q.cmd === cmd); if (i >= 0) return asked.splice(i, 1)[0]; await new Promise(setImmediate); } };
  return { asked, until, answer: (q, r) => child.message({ id: q.id, ...r }), spawn: () => child };
}
const settle = () => new Promise((r) => setTimeout(r, 10));
test("персонажа убрали, пока движок грузился: поздний ответ не оживает", async () => {
  const f = fake(), x = createExact({ spawn: f.spawn, log() {}, changed() {} }), q = { file: "f", time: 1, read: () => "" };
  x.update(engine, q, []);
  f.answer(await f.until("start"), {});
  const load = await f.until("load");
  x.update(engine, null, []);
  f.answer(load, { base: { CombinedDPS: 1 }, skills: [], unknown: {} });
  await settle();
  assert.deepEqual([x.state().ready, x.state().busy], [false, false]);
  x.stop();
});
test("файл билда не прочитался: старые числа убраны, программа пробует ещё раз", async () => {
  const f = fake(), x = createExact({ spawn: f.spawn, log() {}, changed() {} });
  x.update(engine, { file: "f", time: 1, read: () => "" }, []);
  f.answer(await f.until("start"), {});
  f.answer(await f.until("load"), { base: { CombinedDPS: 1 }, skills: [], unknown: {} });
  await settle();
  assert.equal(x.state().ready, true);
  let tries = 0;
  const q = { file: "f", time: 2, read: () => { if (!tries++) throw new Error("занят"); return "new"; } };
  x.update(engine, q, []);
  assert.deepEqual([x.state().ready, x.state().problem], [false, "занят"]);
  x.update(engine, q, []); // тот же файл, как при повторе
  assert.equal((await f.until("load")).xml, "new");
  x.stop();
});
test("пробивание из списка «не хочу терять» ловится, даже если движок его не понял", () => {
  const q = (name, ...m) => item("Quivers", "Broadhead Quiver", name, ...m), old = { ...q("Old", "+100% Surpassing chance to Pierce a target", "+40 to maximum Life"), place: "Weapon 2" };
  const go = (keep) => rank([{ id: 1, item: q("New", "+60 to maximum Life") }], { ...P, keep }, [old], { unread: [] }, () => ({ exact: true, missed: [], wornMissed: { "Weapon 2": ["+100% Surpassing chance to Pierce a target"] }, places: [place("Weapon 2", { damage: 30 })] }))[0].advice;
  assert.equal(go([]).label, "Вероятно лучше");
  assert.deepEqual([go(["pierce"]).label, go(["pierce"]).why], ["Спорная замена", "упадёт пробивание целей, а ты просил не терять"]);
});
test("уникальная вещь: непонятая строка без чисел замечена, описание нет", () => {
  const q = parseItem("Item Class: Rings\nRarity: Unique\nOdd One\nRuby Ring\n--------\nItem Level: 70\n--------\n+40 to maximum Life\nSomething wholly new\n--------\nA tale of old kings.");
  assert.deepEqual(q.unknown, ["Something wholly new"]);
});
test("выводы обычного выстрела и всех эффектов разные: замена спорная и названы оба числа", () => {
  const a = ask([place("Ring 1", { damage: 12, hit: -4 }), place("Ring 2", { damage: -20, hit: -20 })]).advice;
  assert.deepEqual([a.label, a.why], ["Спорная замена", "обычным выстрелом урон −4%, со всеми эффектами +12%"]);
  assert.equal(label([place("Ring 1", { damage: 12, hit: 10 }), place("Ring 2", { damage: -20, hit: -20 })]), "Надень");
  // Оба числа малы: это не повод тревожить игрока.
  assert.equal(label([place("Ring 1", { damage: 0.2, hit: -3 }), place("Ring 2", { damage: -20, hit: -20 })]), "Норм");
  // По боссу считается худший из двух расчётов.
  assert.match(ask(both({ damage: 12, hit: 12, was: { ...same, hitBoss: 1000 }, now: { ...same, hitBoss: 900 } })).advice.why, /урон по боссу обычным выстрелом −10%/);
});
test("талант, который помогает только по метке, не обгоняет постоянный", () => {
  const t = (id, damage, hit) => ({ id, name: `T${id}`, points: 1, damage, hit, boss: damage, hitBoss: hit, life: 0, broken: [], others: [], via: [], text: [] });
  assert.deepEqual(require("../src/tree").adviseTree({ take: [t(1, 54, 0), t(2, 6, 6)], taken: [], used: 1 }, "even").take.map((x) => x.id), [2]);
});
