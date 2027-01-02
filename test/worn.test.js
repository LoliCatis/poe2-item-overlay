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
  assert.match(ask(12).advice.why, /не учёл повторный выстрел твоего лука \(шанс 21%\), точная прибавка неизвестна\. Свой лук пока сохрани/);
  assert.equal(ask(30).advice.label, "Вероятно лучше");
  assert.equal(ask(12, false).advice.label, "Вероятно лучше", "умение повторять нельзя");
  assert.match(worn(old, "Weapon 1", [], [line]).sure.text, /до \+21% урона/);
  // Подбор комплекта считает так же.
  assert.match(contest({ again: 21 }, { damage: 12, life: 0 }, {}, true), /повторный выстрел/);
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
  // Подсказка путевого камня начинается за ним и шире обычной: карточка встаёт за её дальний край.
  const screen = { x: 0, y: 0, width: 1920, height: 1080 };
  for (const x of [60, 300, 560]) assert.ok(spotOf({ spot: "tooltip" }, { x, y: 500 }, screen, 440, 600, true).x >= x + 870, String(x));
  assert.deepEqual([cleanPin({ x: 2, y: -1 }), cleanPin({ x: "1" }), cleanPin(null)], [{ x: 1, y: 0 }, null, null]);
});
test("надетая видит и неточные, и будущие находки, и комплект", () => {
  const r = { slot: "helmet", grade: "mid", rarity: "rare" };
  const { adviseWorn } = require("../src/worn");
  const find = (name, label, damage, more = {}) => ({ name, slot: "helmet", compare: { place: "Helmet", exact: { damage, life: 0 } }, advice: { label, why: "требуется 70 уровень", go: false }, ...more });
  const why = (list, set) => adviseWorn(r, "Helmet", list, set).why;
  assert.match(why([find("Спорный", "Спорная замена", 5), find("Сильный", "Предварительно интересно", 30)]), /возможно, лучше «Сильный»/);
  assert.match(why([find("Слабее", "Спорная замена", 5), find("Сильнее", "Спорная замена", 9)]), /на выбор есть «Сильнее»/);
  assert.match(why([find("Поздний", "Придержи", 30)]), /на будущее есть «Поздний»: требуется 70 уровень/);
  assert.match(why([find("Хуже", "Хуже надетой", -5)], "Комплектный"), /в «Комплекте» на это место встаёт «Комплектный»/);
  const two = { ...find("Кольцо", "Надень", 9), compare: { place: "Ring 1", name: "Левое", other: { place: "Helmet", kind: "better" } }, advice: { label: "Надень", why: "", go: true } };
  assert.match(why([two]), /«Кольцо» подошло бы и сюда, но выгоднее вместо «Левое»/);
});
test("сопротивление упадёт ниже предела: «Надень с оговоркой» и сколько останется после кампании", () => {
  const { seal } = require("../src/advice"), was = { fire: 75, cold: 31, lightning: 75, chaos: 0 };
  const ask = (now, profile = P, sure = { level: "high", text: "" }) => seal(["Надень", "урон +4%, живучесть +12%"], { view: { exact: { damage: 4, life: 12, broken: [], was, now: { ...was, ...now } } }, sure, profile }).advice;
  assert.deepEqual(ask({ fire: 62 }), ["Надень с оговоркой", "урон +4%, живучесть +12%, но придётся вернуть огонь: 75 → 62%, после кампании 52%"]);
  assert.match(ask({ fire: 62 }, { ...P, stage: "farmer" })[1], /75 → 62%$/);
  assert.equal(ask({ fire: 73 })[0], "Надень");
  assert.equal(ask({ fire: 50 })[0], "Спорная замена");
  assert.deepEqual(ask({ fire: 62 }, P, { level: "medium", text: "" })[0], "Вероятно лучше");
});
test("непонятое свойство не названо ненужным, и слабую из-за него вещь не гоним", () => {
  const old = { ...bow("Старый"), place: "Weapon 1" }, text = "Повторяемые атаки с 21% шансом могут повториться еще раз", line = "Repeatable Attacks have 21% chance to Repeat an additional time";
  old.mods = [{ ref: AGAIN, value: 21, values: [21], text }];
  const r = worn(old, "Weapon 1", [], [line]);
  assert.equal(r.stats.find((s) => s.text === text).label, "Не учтено");
  assert.notEqual(r.advice.label, "Ищи замену");
});
