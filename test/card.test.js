"use strict";
// Карточка F4: один ответ, честные гнёзда и цена продавца.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { parseItem } = require("../src/item");
const runes = require("../src/runes");
const trade = require("../src/trade");
const { appraise } = require("../src/appraise");
const { weighBoth } = require("../src/exact");

const src = (f) => fs.readFileSync(path.join(__dirname, "../src", f), "utf8");
const box = vm.createContext({ window: { ICONS: {} }, document: {} });
vm.runInContext(`${src("ui.js")}\n${src("card.js")}\nthis.decide = decide;`, box);
const body = (lines, more = "") => `Класс предмета: Нательные доспехи\nРедкость: Уникальный\nВеличие Атзири\nЖертвенное облачение\n--------\nБроня: 1016\n--------\nТребуется: Уровень 65\n--------\nГнезда: S S S S S S \n--------\nУровень предмета: 80\n--------\n${lines.join("\n")}${more}`;
const CORE = ["В этом предмете можно разместить только ядра душ", "Этот предмет получает бонусы от размещенных ядер душ, как если бы он также был и перчатками", "+14% к сопротивлению всем стихиям"];

test("куда входят только ядра душ, руны не советуем", () => {
  const item = parseItem(body(CORE));
  assert.equal(runes.ruleOf(item), "core");
  assert.equal(runes.empty(item), 6);
  assert.equal(runes.forRunes(item), 0);
  const names = runes.coresFor(item, "Body Armour").map((x) => x.rune);
  assert.ok(names.length && names.every((n) => /Soul Core|Thesis/.test(n)));
  assert.ok(names.includes("Soul Core of Puhuarte"), "ядро для перчаток тоже подходит");
  assert.ok(!runes.coresFor(parseItem(body([CORE[0]])), "Body Armour").some((x) => x.rune === "Soul Core of Puhuarte"));
  assert.ok(!names.some((n) => /^Atziri's Soul Core/.test(n)), "то, что нельзя даже заменить, не предлагаем");
});
test("обычная вещь и вещь с особыми гнёздами", () => {
  assert.equal(runes.forRunes(parseItem(body(["+14% к сопротивлению всем стихиям"]))), 6);
  const odd = (line) => runes.ruleOf({ mods: [{ ref: line }], unknown: [] });
  for (const l of ["#% increased effect of Socketed Runes", "#% increased Maximum Life per Socket filled", "This item gains bonuses from Socketed Items as though it was a Shield"]) assert.equal(odd(l), "odd");
  assert.equal(runes.ruleOf({ mods: [], unknown: ["В этот предмет можно разместить что-то новое 3"] }), "odd");
});
test("скорость бега в один процент не делает явное «хуже» спорным", () => {
  assert.equal(weighBoth({ damage: 0, hit: 0, life: -7, speed: 1, broken: [] }).kind, "worse");
  assert.equal(weighBoth({ damage: 0, hit: 0, life: -7, speed: 10, broken: [] }).kind, "trade");
});
test("цена продавца", () => {
  for (const [line, amount, currency] of [["Примечание: ~b/o 4 chaos", 4, "chaos"], ["Note: ~price 2 divine", 2, "divine"], ["4x Сфера хаоса", 4, "chaos"]]) {
    const text = body(CORE, `\n--------\n${line}`), ask = trade.askOf(text);
    assert.equal(ask.amount, amount);
    assert.equal(ask.currency, currency);
    assert.ok(trade.priceLine(text));
    assert.deepEqual(parseItem(text).unknown, []);
  }
  assert.equal(trade.priceLine(body(CORE)), "");
  assert.equal(trade.askOf(body(["+13% к сопротивлению хаосу"])), null);
  const market = { rates: () => ({ exalted: 333, chaos: 18 }), uniqueOf: () => ({ div: 0.0149, low: 0.0149, high: 0.0149, listed: 8711, at: Date.now(), source: "list" }) };
  const m = appraise(parseItem(body(CORE)), market, Date.now(), { amount: 4, currency: "chaos" }, 74);
  assert.equal(m.ask.text, "просят 4 сферы хаоса, это 74 экзальта");
  assert.equal(m.price.about, "около 5 экзальтов");
});
test("ответ всегда «бери» или «не бери»", () => {
  const e = (life, damage = 0) => ({ exact: { life, damage } }), say = (label, c, more = {}) => box.decide({ slot: "body_armour", sure: { level: "high" }, advice: { label, why: "причина" }, ...more }, c).label;
  assert.equal(say("Надень", e(10)), "Бери");
  assert.equal(say("Надень", e(10), { owned: true }), "Надень");
  assert.equal(say("Хуже надетой", e(-10)), "Не бери");
  assert.equal(say("Хуже надетой", e(-10), { market: { keep: true } }), "Тебе не нужна");
  assert.equal(say("Хуже надетой", e(-10), { market: { keep: true, sale: { sell: true, label: "На продажу, около 2 дивайнов", why: "", tone: "top" } } }), "На продажу, около 2 дивайнов");
  assert.equal(say("Хуже надетой", e(-10), { owned: true, market: { keep: true, sale: { sell: true } } }), "Оставь свою");
  assert.equal(say("Спорная замена", e(-7)), "Не бери");
  assert.equal(say("Спорная замена", e(-5, 30)), "Бери");
  assert.equal(say("Вероятно лучше", e(10), { sure: { level: "medium" } }), "Скорее бери");
  const fit = (cost) => ({ advice: { label: "Придержи", why: "с рунами станет лучше" }, runes: { cores: true, cost, e: { life: 8, damage: 0 }, runes: [{ n: 6, name: "Ядро" }] } });
  assert.equal(say("", e(-7), fit(532)), "Не бери");
  assert.equal(say("", e(-7), fit(null)), "Не бери");
  assert.equal(say("", e(-7), fit(5)), "Бери");
});

test("размен с дырой, потеря духа и сухая мана не «бери»", () => {
  const { bar } = require("../src/advice");
  const side = (x = {}) => ({ spirit: 133, fire: 73, cold: 45, lightning: 75, full: { fire: 73, cold: 45, lightning: 91 }, cap: { fire: 75, cold: 75, lightning: 75 }, mana: { seconds: 46 }, ...x });
  const full = (fire, cold = 45, lightning = 91) => ({ full: { fire, cold, lightning } });
  const say = (label, damage, life, now, more = {}) => { const exact = { damage, life, was: side(), now: side(now) }; return box.decide({ slot: "ring", sure: { level: "high" }, advice: { label, why: "причина" }, bar: bar(exact), ...more }, { exact }); };
  for (const [args, why] of [
    [["Спорная замена", 14, 0, full(40)], "Огонь 73 → 40%"],
    [["Спорная замена", 17, -8, full(73, 31)], "Холод 45 → 31%"],
    [["Спорная замена", 10, -5, { ...full(54), spirit: 100 }], "Потеряешь 33 духа"],
    [["Спорная замена", 48, 0, { mana: { seconds: 16 } }], "Мана кончится за 16 с стрельбы"],
    [["Надень", 0, 28, { spirit: 100 }], "Потеряешь 33 духа"],
  ]) { const r = say(...args); assert.equal(r.label, "Не бери"); assert.equal(r.why, why); }
  const boots = { damage: 0, life: 22, speed: -24, was: side(), now: side() }, slow = box.decide({ slot: "boots", sure: { level: "high" }, advice: { label: "Надень", why: "причина" }, bar: bar(boots) }, { exact: boots });
  assert.deepEqual([slow.label, slow.why], ["Не бери", "Бег медленнее на 24%"]);
  // Запас сверх предела и малая просадка не мешают.
  assert.equal(say("Спорная замена", 30, -5, full(73, 45, 76)).label, "Бери");
  assert.equal(say("Спорная замена", 30, -5, full(68)).label, "Бери");
  assert.equal(say("Надень", 30, 5, full(60)).label, "Бери");
  assert.equal(say("Надень", 0, 28, { spirit: 100 }, { owned: true }).label, "Оставь свою");
});
