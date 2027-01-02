"use strict";
// Очередь движка: сначала то, на что смотрят, остальная история потом. И память между запусками.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { EventEmitter } = require("events");
const { parseItem } = require("../src/item");
const { createExact, readSwap } = require("../src/exact");
const runes = require("../src/runes");
const { wornView } = require("../src/worn");
const ring = parseItem(fs.readFileSync(path.join(__dirname, "ring-ru.txt"), "utf8")), bow = parseItem(fs.readFileSync(path.join(__dirname, "bow-ru.txt"), "utf8"));
const BASE = { CombinedDPS: 100, HitDPS: 100, BossDPS: 100, TotalEHP: 100, Life: 10 };

function engine(seen, { base = BASE } = {}) {
  return () => {
    const child = Object.assign(new EventEmitter(), { kill() {}, send: (q) => setImmediate(() => {
      seen.push(q.cmd === "swap" ? q.slots[0] : q.cmd);
      const r = q.cmd === "load" ? { base } : q.cmd === "swap" ? { base, slots: Object.fromEntries(q.slots.map((s) => [s, { ...base, CombinedDPS: 110 }])), own: {}, unknown: [] } : q.cmd === "runes" ? { list: q.sets.map(() => base) } : {};
      child.emit("message", { id: q.id, ...r });
    }) });
    child.postMessage = child.send;
    return child;
  };
}
const q = { file: "a", time: 1, penalty: -50, worn: {}, skills: [], rewards: [], read: () => "" }, root = { root: "r", library: "l" };
const wait = async (f) => { for (let i = 0; i < 500 && !f(); i++) await new Promise((r) => setTimeout(r, 2)); assert.ok(f(), "не дождался"); };
const copy = (item, name) => ({ ...item, name });

test("руны вещи под курсором не ждут всю историю, а после неё первым идёт то же место", async () => {
  const seen = [], eye = copy(ring, "та самая"), history = [...Array(20)].map((_, i) => copy(i % 2 ? bow : ring, `вещь ${i}`));
  const x = createExact({ spawn: engine(seen), log() {}, first: () => ({ item: eye, slots: ["bow"] }), changed: (item) => { if (item === eye) x.askFit(eye, "k", null, function* () { yield { list: [{ items: [], runes: {} }] }; return 1; }); } });
  x.update(root, q, [...history, eye]);
  await wait(() => x.settled());
  const swaps = seen.filter((c) => !["start", "load"].includes(c));
  assert.ok(swaps.indexOf("runes") <= 2, `руны на месте ${swaps.indexOf("runes")}`);
  assert.deepEqual(swaps.filter((c) => c !== "runes").slice(1, 11), Array(10).fill("Weapon 1"), "сначала все луки, потом кольца");
  x.stop();
});
test("руны второй вещи считаются по ней самой, а не по первой", async () => {
  const asked = [], spawn = () => {
    const child = Object.assign(new EventEmitter(), { kill() {}, send: (m) => setImmediate(() => {
      if (m.cmd === "runes") asked.push(m);
      const r = m.cmd === "load" ? { base: BASE } : m.cmd === "swap" ? { base: BASE, slots: Object.fromEntries(m.slots.map((s) => [s, BASE])), own: {}, unknown: [] } : m.cmd === "runes" ? { list: m.sets.map(() => BASE) } : {};
      child.emit("message", { id: m.id, ...r });
    }) });
    child.postMessage = child.send;
    return child;
  };
  const two = [ring, bow], x = createExact({ spawn, log() {}, changed() {} });
  x.update(root, q, two);
  await wait(x.settled);
  // Один и тот же номер у разных вещей: так вопрос задаёт карточка.
  for (const item of two) { x.askFit(item, "k", 0, function* () { yield { list: [{ items: [{ place: "Ring 1", id: 1 }], runes: {} }] }; return { ok: true }; }); await wait(() => x.fitKey(item) === "k"); }
  assert.equal(asked.length, 2);
  const keys = asked.map((m) => m.sets[0].items[0].key);
  assert.notEqual(keys[0], keys[1]);
  asked.forEach((m, i) => assert.deepEqual(Object.keys(m.items), [keys[i]]));
});

test("посчитанное переживает перезапуск, но не смену чисел персонажа", async () => {
  const memory = new Map(), saved = { get: (k) => memory.get(k) || null, put: (k, v) => memory.set(k, JSON.parse(JSON.stringify(v))) };
  const run = async (base) => { const seen = [], x = createExact({ spawn: engine(seen, { base }), log() {}, changed() {}, saved }); x.update(root, q, [ring, bow]); await wait(() => x.settled()); const got = x.get(bow); x.stop(); await new Promise((r) => setTimeout(r, 5)); return [seen.filter((c) => !["start", "load"].includes(c)).length, Math.round(got.places[0].damage)]; };
  assert.deepEqual(await run(BASE), [2, 10]);
  assert.deepEqual(await run(BASE), [0, 10], "второй запуск ничего не считает");
  assert.deepEqual(await run({ ...BASE, TotalEHP: 120 }), [2, 10], "персонаж вышел другим: прежнему не верим");
});
test("шипы и слава точность не снижают, а усиление шипами удара остаётся непонятым", () => {
  const r = { base: BASE, slots: { Ring: BASE }, own: {}, unknown: ["53 to 69 Physical Thorns damage", "20% chance to deal your Thorns Damage to Enemies you Hit with Melee Attacks"] };
  const got = readSwap(ring, { missed: ["Накапливает 1 славы при получении удара от врага", "От 53 до 69 физического урона шипами", "Неведомое свойство"] }, r, ["glory"]);
  assert.deepEqual(got.idle, ["Накапливает 1 славы при получении удара от врага", "От 53 до 69 физического урона шипами"]);
  assert.ok(got.missed.includes("Неведомое свойство"));
  assert.equal(readSwap(ring, { missed: ["Накапливает 1 славы при получении удара от врага"] }, { ...r, unknown: [] }, []).missed.length, 1, "слава нужна персонажу: честно говорим, что не поняли");
});
test("карточке надетой достаётся её руна из общего набора, остальные названы отдельно", () => {
  const full = (life) => ({ fire: 60, cold: 40, lightning: 75, life }), view = (o) => ({ ...full(o), full: full(o), cap: { fire: 75, cold: 75, lightning: 75 } });
  const compare = (a, b) => ({ damage: 0, hit: 0, life: a.n - b.n, broken: [], was: view(b.n), now: view(a.n) });
  const go = (place, holes) => { const g = runes.mount({ holes, place, tier: "usual", focus: "even" }, compare); let s = g.next(); while (!s.done) s = g.next(s.value.list.map((x) => ({ n: Object.values(x.runes).flat().reduce((n, r) => n + (r === "Body Rune" ? 5 : 1), 0) }))); return s.value; };
  const holes = { "Body Armour": 2, Helmet: 1 }, body = go("Body Armour", holes), helmet = go("Helmet", holes);
  assert.deepEqual([body.runes, body.e.life, body.rest.map((x) => x.place)], [[{ name: runes.ruName("Body Rune"), n: 2 }], 10, ["Helmet"]]);
  assert.deepEqual([helmet.runes[0].n, helmet.e.life, helmet.rest.map((x) => x.place)], [1, 5, ["Body Armour"]]);
});
test("средняя вещь с сильными свойствами: говорим, чего ей не хватает", () => {
  const r = { slot: "body_armour", grade: "mid", stats: [{ ref: "#% to Cold Resistance", text: "+28% к сопротивлению холоду", weight: 9, grade: "top" }] };
  assert.match(wornView({ mods: [], unknown: [] }, "Body Armour", r, [], []).advice.why, /вещь средняя: здоровья на ней нет/);
  assert.doesNotMatch(wornView({ mods: [], unknown: [] }, "Body Armour", { ...r, stats: [{ ref: "# to maximum Life", weight: 9 }] }, [], []).advice.why, /здоровья на ней нет/);
});

test("повторный F5 без перемен ничего не пересчитывает, а смена вещи отбрасывает ответы про прошлого персонажа", async () => {
  const seen = [], x = createExact({ spawn: engine(seen), log() {}, changed() {} });
  x.update(root, q, [ring]);
  await wait(x.settled);
  const before = seen.length;
  x.update(root, { ...q }, [ring]);
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(seen.length, before);
  let got = false;
  x.askFit(ring, "k", 0, function* () { yield { list: [{ items: [{ place: "Ring 1", id: 1 }], runes: {} }] }; got = true; return { ok: true }; });
  x.update(root, { ...q, worn: { Belt: { name: "другой" } } }, [ring]);
  assert.equal(x.get(ring), null);
  await wait(x.settled);
  assert.equal(got, false);
  assert.equal(x.fitKey(ring), undefined);
});

test("польза свойств на месте надетой вещи не ждёт всю историю, а с прошлого запуска берётся сразу", async () => {
  const order = [], notes = {}, saved = { get: (k) => structuredClone(notes[k] || null), put: (k, v) => { notes[k] = structuredClone(v); } };
  const spawn = () => {
    const child = Object.assign(new EventEmitter(), { kill() {}, send: (m) => setImmediate(() => {
      order.push(m.cmd === "variants" ? m.slot : m.cmd);
      child.emit("message", { id: m.id, ...(m.cmd === "load" ? { base: BASE } : m.cmd === "swap" ? { base: BASE, slots: Object.fromEntries(m.slots.map((s) => [s, BASE])), own: {}, unknown: [] } : m.cmd === "variants" ? { list: m.items.map(() => BASE) } : {}) });
    }) });
    child.postMessage = child.send;
    return child;
  };
  const plans = () => [["Belt", "belt"], ["Ring 1", "ring"], ["Ring 2", "ring"]].map(([place, slot]) => ({ place, slot, blank: {}, adds: { prefix: [{ refs: ["a"], at: 1, mods: [] }], suffix: [] } }));
  const history = [...Array(20)].map((_, i) => copy(bow, `лук ${i}`)), eye = copy(ring, "надетое");
  const go = () => { const parts = [], x = createExact({ spawn, saved, log() {}, first: () => ({ item: eye, slots: ["ring"] }), changed: () => { x.askRoom(plans, () => ({}), "even"); parts.push(x.roomPart().map((g) => g.place)); } }); x.update(root, q, [...history, eye]); return { x, parts }; };
  const a = go();
  await wait(() => a.x.room() && a.x.settled());
  const swaps = (list) => list.filter((c) => c === "swap").length;
  assert.ok(swaps(order.slice(0, order.lastIndexOf("Ring 2"))) <= 2, order.join());
  assert.ok(order.indexOf("Belt") > order.lastIndexOf("swap"), "остальные места после истории");
  assert.ok(!a.parts.some((p) => p.length === 1 && p[0].startsWith("Ring")), "одно кольцо без другого не показываем");
  await new Promise((r) => setTimeout(r, 20));
  a.x.stop();
  order.length = 0;
  const b = go();
  await wait(() => b.x.room());
  assert.ok(!order.some((c) => /Ring|Belt/.test(c)), order.join());
  assert.deepEqual(b.x.room(), a.x.room());
  b.x.stop();
});
test("испорченная память расчётов выбрасывается, а недописанный файл ей не мешает", async () => {
  const { openCalc } = require("../src/calc"), dir = fs.mkdtempSync(path.join(require("os").tmpdir(), "calc-")), file = path.join(dir, "calc.json");
  const a = openCalc(file, "1", 0);
  a.put("кто", { proof: "1", items: { x: { places: [] } }, fits: {} });
  await wait(() => fs.existsSync(file));
  assert.equal(openCalc(file, "1").get("кто").proof, "1");
  fs.writeFileSync(`${file}.new`, "{обрыв");
  assert.equal(openCalc(file, "1").get("кто").proof, "1");
  const good = fs.readFileSync(file, "utf8");
  for (const bad of [good.replace("[]", "7"), good.replace('"fits":{}', '"fits":null'), good.slice(0, 40), "null", "[]", ""]) {
    fs.writeFileSync(file, bad);
    assert.equal(openCalc(file, "1").get("кто"), null, bad.slice(0, 60));
    assert.ok(!fs.existsSync(file));
  }
  fs.writeFileSync(file, good);
  assert.equal(openCalc(file, "2").get("кто"), null);
  fs.rmSync(dir, { recursive: true, force: true });
});
test("цель на боссе: черновой перебор видит урон по боссу, а его пропажа это ошибка, а не обычный урон", async () => {
  const run = async (boss, numbers) => {
    const asked = [], got = [], spawn = () => {
      const child = Object.assign(new EventEmitter(), { kill() {}, send: (m) => setImmediate(() => {
        if (["runes", "sets"].includes(m.cmd)) asked.push(m);
        child.emit("message", { id: m.id, ...(m.cmd === "load" ? { base: BASE } : ["runes", "sets"].includes(m.cmd) ? { list: m.sets.map(() => numbers) } : {}) });
      }) });
      child.postMessage = child.send;
      return child;
    };
    const x = createExact({ spawn, log() {}, changed() {}, boss: () => boss }), list = [{ items: [{ place: "Ring 1", id: 1 }], runes: {} }];
    x.update(root, q, []);
    await wait(() => x.state().ready);
    x.askOutfit("buy", "k", 0, (compare) => (function* () { const [a] = yield { list }; got.push(compare(a, BASE).boss ?? compare(a, BASE).now.boss); return { ok: true }; })(), () => ring);
    await wait(() => x.outfit("buy", "k") !== "wait");
    x.askSets("s", { start: () => (function* () { got.push((yield { list })[0].now.boss); return { list: [] }; })(), item: () => ring }, {});
    await wait(() => x.sets());
    x.stop();
    return { asked: asked.map((m) => m.boss), got, out: x.outfit("buy", "k") };
  };
  const { BossDPS, ...plain } = BASE;
  assert.equal(BossDPS, 100);
  const seen = await run(true, { ...BASE, BossDPS: 150 });
  assert.deepEqual(seen.asked, [true, true]); assert.deepEqual(seen.got, [150, 150]);
  const lost = await run(true, plain);
  assert.deepEqual(lost.got, [], "без босса перебор ответа не получает");
  assert.deepEqual((await run(false, plain)).asked, [false, false]);
});
