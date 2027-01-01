"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { parseItem } = require("../src/item");
const { judge } = require("../src/judge");
const { rank } = require("../src/seen");
const { wornView } = require("../src/worn");
const { contest } = require("../src/advice");
const { SPOTS, spotOf, cleanPin } = require("../src/spot");
const { DEFAULT_PROFILE } = require("../src/build");

const P = { ...DEFAULT_PROFILE, level: 66, life: 1516, fire: 75, lightning: 75, cold: 31 };
const flask = (name, amount, seconds, ...mods) => parseItem(`Класс предмета: Флаконы жизни\nРедкость: Волшебный\n${name}\n--------\nВосстанавливает ${amount} здоровья за ${seconds} сек.\n--------\nУровень предмета: 64\n--------\n${mods.join("\n")}`);
const AGAIN = "Repeatable Attacks have #% chance to Repeat an additional time";
const bow = (name) => parseItem(`Item Class: Bows\nRarity: Rare\n${name}\nDualstring Bow\n--------\nItem Level: 70\n--------\n80% increased Physical Damage`);
const worn = (item, place, rivals = [], missed = null) => wornView(item, place, judge(item, P, [{ ...item, place }]), rivals, missed);

test("надетый флакон: ответ сразу, основа без свойств названа слабее", () => {
  const r = worn(flask("Возвышенный флакон жизни", 1310, 4, "56% увеличение объёма восстановления"), "Flask 1");
  assert.equal(r.advice.label, "Оставь");
  assert.deepEqual([r.meters.big.replace(/\s/g, ""), r.meters.share, r.meters.cells[0].value], ["1310", 86, "327,5"]);
  assert.equal(r.next.now, false);
  assert.match(r.next.text, /Совершенный флакон жизни, но только с хорошими свойствами\. Без них он слабее твоего: у тебя 327,5 в секунду против 306,7/);
  assert.ok(!r.facts.some((t) => /1.?310/.test(t)), "числа не повторяются словами");
});
test("флакон без свойств честно слабее чистой основы следующей ступени", () => {
  const r = worn(flask("Возвышенный флакон жизни", 840, 4), "Flask 1");
  assert.equal(r.next.now, true);
  assert.match(r.next.text, /даже без свойств лучше/);
});
test("если есть чем заменить, карточка надетой говорит то же, что карточка новой", () => {
  const old = flask("Возвышенный флакон жизни", 1310, 4), now = flask("Совершенный флакон жизни", 1564, 3);
  const rivals = rank([{ id: 1, item: now }], P, [{ ...old, place: "Flask 1" }], { unread: [] });
  assert.equal(rivals[0].advice.label, "Надень");
  const r = worn(old, "Flask 1", rivals);
  assert.equal(r.advice.label, "Есть замена");
  assert.match(r.advice.why, /«Совершенный флакон жизни», надень/);
  // Пока соседей считают, о замене молчим.
  assert.match(worn(old, "Flask 1", [{ ...rivals[0], waiting: true, advice: { label: "Считаю…", why: "", go: false } }]).advice.label, /Оставь/);
});
test("шанс повтора на твоём луке: прибавка меньше него спорная, больше него нет", () => {
  const old = { ...bow("Старый"), place: "Weapon 1" }, now = bow("Новый");
  old.mods.push({ ref: AGAIN, value: 21, values: [21], text: "Повторяемые атаки с 21% шансом могут повториться еще раз" });
  const line = "Repeatable Attacks have 21% chance to Repeat an additional time", n = { damage: 1000, boss: 1000, endure: 1000, life: 1000, pool: 300, fire: 60, cold: 60, lightning: 60, chaos: 0 };
  const ask = (damage, repeats) => rank([{ id: 1, item: now }], P, [old], { unread: [] }, () => ({ exact: true, missed: [], repeats, wornMissed: { "Weapon 1": [line] }, places: [{ place: "Weapon 1", damage, hit: damage, life: 0, broken: [], was: n, now: n, warn: [], speed: 0 }] }))[0];
  assert.equal(ask(12).advice.label, "Спорная замена");
  assert.match(ask(12).advice.why, /урон \+12%, но на твоём луке шанс 21% повторить выстрел/i);
  assert.equal(ask(30).advice.label, "Вероятно лучше");
  assert.equal(ask(12, false).advice.label, "Вероятно лучше", "умение повторять нельзя");
  assert.match(worn(old, "Weapon 1", [], [line]).sure.text, /до \+21% урона/);
  // Подбор комплекта считает так же.
  assert.match(contest({ again: 21 }, { damage: 12, life: 0 }, {}, true), /повторить выстрел/);
});
test("карточка всегда целиком на экране и не на курсоре", () => {
  const area = { x: 1920, y: 0, width: 1920, height: 1040 };
  for (const spot of Object.keys(SPOTS)) for (const pin of [null, { x: 1, y: 1 }]) for (const x of [1920, 2300, 2880, 3500, 3839]) for (const y of [0, 500, 1039]) for (const h of [300, 2000]) {
    const b = spotOf({ spot, pin }, { x, y }, area, 440, h);
    assert.ok(b.x >= area.x && b.y >= area.y && b.x + b.width <= area.x + area.width && b.y + b.height <= area.y + area.height, `${spot} ${x} ${y}`);
    if (["tooltip", "cursor"].includes(spot)) assert.ok(x < b.x || x > b.x + b.width, `${spot} накрыла курсор ${x}`);
  }
  const near = spotOf({ spot: "tooltip" }, { x: 3500, y: 500 }, area, 440, 600);
  assert.equal(3500 - (near.x + 440), 362);
  assert.deepEqual([cleanPin({ x: 2, y: -1 }), cleanPin({ x: "1" }), cleanPin(null)], [{ x: 1, y: 0 }, null, null]);
});
