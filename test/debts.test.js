"use strict";
// Оговорки, без которых совет обманывает: сопротивления, хаос, дух для будущего билда, свойства не для этого персонажа.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const { parseItem } = require("../src/item");
const { rank } = require("../src/seen");
const { wornView } = require("../src/worn");
const { readSwap } = require("../src/exact");
const { candidates, search } = require("../src/optimizer");
const { lines, russianName } = require("../src/english");
const { goalOf } = require("../src/goals");
const { DEFAULT_PROFILE } = require("../src/build");

const ME = { ...DEFAULT_PROFILE, fire: 75, lightning: 75, cold: 27 };
const ARCHER = { ...ME, goal: "farmer" };
const mod = (ref, value) => ({ ref, value, values: [value], text: ref.replace("#", value) });
const thing = (slot, name, mods = []) => ({ slot, name, base: "", rarity: "rare", itemClass: "", props: {}, requires: {}, mods, unknown: [], v: 2 });
const was = { damage: 1000, hit: 300, boss: 1000, hitBoss: 300, endure: 1000, life: 1500, pool: 700, spirit: 133, rate: 2, arrows: 2, charms: 3, run: 30, mana: null, fire: 75, cold: 27, lightning: 75, chaos: 30 };
const AT = { belt: "Belt", amulet: "Amulet", bow: "Weapon 1", quiver: "Weapon 2" };
function ask(slot, { item = [], old = [], e = {}, now = {}, missed = [], idle = [], profile = ME } = {}) {
  const fresh = thing(slot, "Новая", item), on = { ...thing(slot, "Старая", old), place: AT[slot] };
  const exact = { exact: true, missed, idle, wornMissed: {}, places: [{ place: AT[slot], damage: 12, hit: 12, life: 0, speed: 0, broken: [], was, now: { ...was, ...now }, ...e }] };
  return rank([{ id: 1, item: fresh }], profile, [on], { unread: [] }, () => exact)[0];
}

test("оговорка о сопротивлении есть при любой точности", () => {
  assert.equal(ask("belt", { now: { lightning: 63 } }).advice.label, "Надень с оговоркой");
  for (const [missed, label] of [[["X"], "Вероятно лучше"], [["X", "Y"], "Предварительно интересно"]]) {
    const r = ask("belt", { missed, now: { lightning: 63 } });
    assert.equal(r.advice.label, label);
    assert.match(r.advice.why, /придётся вернуть молнию: 75 → 63%, после кампании 53%/);
  }
  assert.doesNotMatch(ask("belt", { missed: ["X"] }).advice.why, /вернуть/);
});
test("хаос 30 → 1% тоже цена", () => {
  const r = ask("belt", { now: { chaos: 1 } });
  assert.equal(r.advice.label, "Надень с оговоркой");
  assert.match(r.advice.why, /просядет хаос: 30 → 1%/);
  assert.equal(ask("belt", { now: { chaos: 25 } }).advice.label, "Надень");
});

const SPIRIT = [mod("# to Spirit", 33)];
test("амулет с духом для будущего билда: слово совета прежнее, но снятый просим не продавать", () => {
  const note = /Снятый не продавай: 33 духа на нём нужны для «Lightning Arrow Farmer»/;
  const both = (more) => [ME, ARCHER].map((profile) => ask("amulet", { old: SPIRIT, profile, ...more }).advice);
  for (const [more, label] of [[{ now: { spirit: 100 } }, "Надень"], [{ e: { damage: 0, hit: 0 }, now: { cold: 39 } }, "Норм"]]) {
    const [a, b] = both(more);
    assert.deepEqual([a.label, b.label], [label, label]);
    assert.doesNotMatch(a.why, /не продавай/);
    assert.match(b.why, note);
  }
  assert.match(both({ e: { damage: 0, hit: 0 }, now: { cold: 39 } })[1].why, /холод 27 → 39%/);
  assert.doesNotMatch(ask("amulet", { old: SPIRIT, item: [mod("# to Spirit", 31)], profile: ARCHER }).advice.why, /не продавай/);
});
test("к билду готовятся по своему выбору: умение, гайд прокачки и свой билд требований не включают", () => {
  for (const more of [{}, { target: "leveling" }, { target: "own1" }, { goal: "нет такого" }, { goal: "constructor" }]) assert.equal(goalOf({ ...ME, mainSkill: "Lightning Arrow", ...more }), null);
  assert.ok(goalOf({ ...ME, target: "farmer" }));
  assert.ok(goalOf({ ...ME, target: "own1", goal: "farmer" }));
});
test("духа не хватает на включённые умения: надевать нельзя", () => {
  assert.deepEqual([ask("amulet", { e: { broken: ["3 духа"] } }).advice.label], ["Не надевай"]);
});
test("надетый амулет с духом просит не продавать, снятый остаётся в запас", () => {
  const item = thing("amulet", "Цепь", SPIRIT), r = { slot: "amulet", grade: "trash" };
  const a = wornView(item, "Amulet", r, [], null, null, goalOf(ARCHER)).advice;
  assert.equal(a.label, "Ищи замену");
  assert.match(a.why, /Не продавай: 33 духа/);
  assert.equal(wornView(item, "Amulet", r, [], null, null, null).advice.label, "Ищи замену");
  const kept = ask("amulet", { item: SPIRIT, e: { damage: -9, hit: -9 }, profile: ARCHER });
  assert.deepEqual([kept.advice.label, kept.advice.why], ["На потом", "не продавай: 33 духа на нём нужны для «Lightning Arrow Farmer»"]);
});
test("комплект без нужного духа показывает цену", () => {
  const r = ask("amulet", { old: SPIRIT, e: { damage: 20, hit: 20 }, now: { spirit: 100 }, profile: ARCHER });
  const { list } = candidates([r]), run = search(list);
  let step = run.next();
  while (!step.done) step = run.next(step.value.list.map((s) => s.items[0].e));
  assert.ok(step.value.list.length);
  assert.match(step.value.list[0].price.join(), /нужен амулет от 30 духа/);
});

test("свойство не для этого персонажа расчёту не мешает", () => {
  const item = { ...thing("ring", "A", [mod("# to maximum Life", 50)]), unknown: ["15% увеличение дальности песчаного диска", "Что-то новое"] };
  const r = readSwap(item, { missed: item.unknown }, { base: {}, slots: {}, unknown: ["Strange line"], idle: ["Minions are blue"] }, ["sand disk"]);
  assert.deepEqual([r.missed, r.idle], [["Что-то новое", "Strange line"], ["15% увеличение дальности песчаного диска", "Minions are blue"]]);
  assert.deepEqual(readSwap(item, { missed: item.unknown }, { base: {}, slots: {} }, []).idle, []);
  const shown = ask("belt", { item: [mod("#% increased Sand Disk Travel Distance", 15)], idle: ["15% increased Sand Disk Travel Distance"] });
  assert.equal(shown.sure.level, "high");
  assert.equal(shown.stats[0].label, "Не для тебя");
});
test("знак внутри строки: движок узнаёт её только с плюсом", () => {
  assert.ok(lines(mod("Bow Attacks have #% Surpassing chance to fire an additional Projectile", 50)).includes("Bow Attacks have +50% Surpassing chance to fire an additional Projectile"));
});
test("лишняя стрела и больший повтор: худшей такую вещь не называем", () => {
  const less = { damage: -5, hit: -5 };
  assert.equal(ask("quiver", { e: less }).advice.label, "Хуже надетой");
  const r = ask("quiver", { e: less, now: { arrows: 2.5 } });
  assert.equal(r.advice.label, "Спорная замена");
  assert.match(r.advice.why, /снарядов 2 → 2,5.*до \+25%/);
  const again = (n) => [mod("Repeatable Attacks have #% chance to Repeat an additional time", n)];
  const bow = ask("bow", { item: again(40), old: again(21), e: { damage: -8, hit: -8 }, missed: ["X"] });
  assert.equal(bow.advice.label, "Спорная замена");
  assert.match(bow.advice.why, /выше на 19%/);
  assert.equal(ask("bow", { item: again(40), old: again(21), e: { damage: -18, hit: -18 }, missed: ["X"] }).advice.label, "Вероятно хуже");
  // Стрелы больше, но повтор надетого лука пропадёт: об этом говорим прямо.
  const lost = ask("bow", { old: again(21), e: { damage: -3, hit: -3 }, now: { arrows: 2.5 } }).advice;
  assert.equal(lost.label, "Хуже надетой");
  assert.match(lost.why, /пропадёт повторный выстрел \(шанс 21%\)/);
  assert.equal(ask("quiver", { e: { damage: -22, hit: -22 }, now: { arrows: 2.5 } }).advice.label, "Хуже надетой");
  const blunt = ask("quiver", { old: [mod("#% Surpassing chance to Pierce a target", 100)], e: less, now: { arrows: 2.5 } }).advice;
  assert.match(blunt.why, /пропадёт пробивание/);
  assert.doesNotMatch(blunt.why, /до \+25%/);
  assert.equal(ask("bow", { item: again(40), old: again(21), e: { damage: -30, hit: -30 }, missed: ["X"] }).advice.label, "Вероятно хуже");
});
test("редкая вещь из импорта без русского имени названа по основе", () => {
  assert.equal(russianName({ slot: "jewel", name: "Phoenix Heart", base: "Emerald" }), "Изумруд");
  assert.equal(russianName({ slot: "ring", name: "Роковая петля", base: "Ruby Ring" }), "Роковая петля");
  assert.equal(russianName({ slot: "charm", name: "Ruby Charm", base: "" }), "Ruby Charm");
  assert.match(russianName({ slot: "ring", name: "Doom Loop", base: "Ruby Ring" }), /^[А-Я]/);
});

// Карточку рисует окно, поэтому вместо страницы подставляем простые узлы и читаем получившийся текст.
function cardText(r) {
  const node = (tag) => ({ tag, kids: [], text: "", style: {}, set textContent(t) { this.text = t; }, append(...k) { this.kids.push(...k); }, replaceChildren(...k) { this.kids = k; }, before() {}, after(...k) { this.kids.push(...k); }, setAttribute() {}, querySelector() { return node("i"); } });
  const ctx = vm.createContext({ window: { ICONS: {} }, document: { createElement: node, createElementNS: (_, t) => node(t) } });
  for (const f of ["ui.js", "card.js"]) vm.runInContext(fs.readFileSync(path.join(__dirname, "../src", f), "utf8"), ctx);
  const card = node("div");
  ctx.card = card; ctx.r = r;
  vm.runInContext("drawCard(card, r)", ctx);
  const read = (n) => (typeof n === "string" ? n : `${n.text} ${n.kids.map(read).join(" ")}`);
  return read(card);
}
test("короткая карточка всегда показывает потерю духа", () => {
  const r = ask("amulet", { old: SPIRIT, now: { spirit: 100, life: 1900, fire: 40, cold: 70, lightning: 40, chaos: 60 } });
  const text = cardText({ ...r, slot: "amulet", full: false });
  assert.match(text, /Дух/);
  assert.match(text, /133 → 100/);
});
test("короткая карточка валюты и карты не прячет предупреждений", () => {
  const { readLoot, judgeLoot } = require("../src/loot");
  const now = { resists: { fire: 75, cold: 30, lightning: 75, chaos: 0 }, level: 66, profile: { ...DEFAULT_PROFILE, hotkey: "F4" }, gems: null,
    worn: [{ ...parseItem("Item Class: Rings\nRarity: Rare\nDoom Loop\nGold Ring\n--------\nItem Level: 70\n--------\n+110 to maximum Life\n+40% to Cold Resistance"), affixes: { prefix: 2, suffix: 2 } }] };
  const text = (t) => cardText({ ...judgeLoot(readLoot(t), now), full: false });
  assert.match(text("Класс предмета: Валюта\nРедкость: Валюта\nСфера возвышения\n--------\nX"), /Сфера ценная/);
  assert.match(text("Класс предмета: Путевые камни\nРедкость: Редкий\nПуть\nПутевой камень (Ур. 10)\n--------\nУровень предмета: 74\n--------\nУрон монстров пробивает 15% сопротивлений стихиям"), /выше твоего/);
});
