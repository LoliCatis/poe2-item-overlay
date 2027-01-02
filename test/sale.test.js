"use strict";
// Вещь не для билда игрока: карточка отвечает, продать её, не брать или проверить цену.
const test = require("node:test"), assert = require("node:assert/strict");
const { parseItem } = require("../src/item"), { appraise } = require("../src/appraise"), trade = require("../src/trade");

const SWORD = "Класс предмета: Одноручные мечи\nРедкость: Уникальный\nСинее жало\nКороткий меч\n--------\nУровень предмета: 70\n--------\n+10% к шансу критического удара";
const WAND = "Item Class: Wands\nRarity: Rare\nWand\nWithered Wand\n--------\nItem Level: 81\n--------\n+4 to Level of all Chaos Spell Skills\n55% more Spell Damage\n28% increased Cast Speed\n+20 to maximum Mana";
const WEAK = "Item Class: Wands\nRarity: Rare\nWand\nWithered Wand\n--------\nItem Level: 81\n--------\n+20 to maximum Mana";
const rates = { exalted: 300, chaos: 18 };
const shop = (div, more = {}) => ({ rates: () => rates, state: () => ({}), uniqueOf: () => ({ div, low: div, high: div, listed: 500, at: Date.now(), source: "list", ...more }) });
const see = (text, market = shop(0.003)) => { const ask = trade.askOf(text); return appraise(parseItem(text), market, Date.now(), ask, trade.inExalted(ask, rates)); };
const say = (...a) => { const s = see(...a).sale; return `${s.label} | ${s.why}`; };

test("цена торговцев игры: дань и золото, в другую валюту не переводим", () => {
  for (const [line, amount, currency] of [["Цена: 1 000 дани", 1000, "tribute"], ["Цена: 1\u00a0268 дани", 1268, "tribute"], ["Цена:\n850 дани", 850, "tribute"], ["Price: 1,200x Tribute", 1200, "tribute"], ["Дань: 1268", 1268, "tribute"], ["Цена: 5400 золота", 5400, "gold"]]) {
    const text = `${SWORD}\n--------\n${line}`, ask = trade.askOf(text);
    assert.deepEqual([ask?.amount, ask?.currency], [amount, currency], line);
    assert.equal(trade.inExalted(ask, rates), null);
    assert.deepEqual(parseItem(text).unknown, [], line);
  }
  assert.equal(trade.askOf(SWORD), null);
});
test("уникальная: решение по цене, одна валюта, верный падеж", () => {
  assert.equal(say(SWORD, shop(1 / 300)), "Дешёвая, не бери | Игроки просят около 1 экзальта. С лучшими числами бывает дороже");
  assert.match(say(SWORD, shop(21 / 300)), /^На продажу, около 21 экзальта \|/);
  assert.match(say(SWORD, shop(11 / 300)), /^На продажу, около 11 экзальтов \|/);
  assert.match(say(SWORD, shop(2)), /^На продажу, около 2 дивайнов \|/);
  assert.match(say(SWORD, shop(1.5)), /^На продажу, около 1,5 дивайна \|/);
  assert.match(say(SWORD, shop(0.003, { few: true })), /^Похоже, дешёвая, не бери \|.*Объявлений мало/);
  assert.match(say(SWORD, { ...shop(1), uniqueOf: () => null }), /^Цены не знаю, проверь \|/);
});
test("за дань: дешёвую не бери, у дорогой курса не выдумываем", () => {
  assert.match(say(`${SWORD}\n--------\nЦена: 1 000 дани`), /^Дешёвая, не бери \|.*Дань лучше сберечь$/);
  assert.match(say(`${SWORD}\n--------\nЦена: 1 000 дани`, shop(2)), /^На продажу, около 2 дивайнов \|.*Стоит ли это 1\s000 дани, решать тебе: курса у меня нет$/);
});
test("чужое объявление: по обычной цене ради продажи не берём", () => {
  assert.match(say(`${SWORD}\n--------\nNote: ~b/o 3 divine`, shop(2)), /^Не бери на продажу \|/);
  assert.match(say(`${SWORD}\n--------\nNote: ~b/o 1 divine`, shop(2)), /^Просят дёшево, проверь \|/);
  // Валюту не пересчитать, разброс или мало данных: твёрдого ответа нет, и своей вещью чужую не считаем.
  for (const [note, more] of [["5 annul"], ["1 mirror"], ["3 divine", { low: 0.02, div: 0.02, high: 50, loose: true }], ["3 divine", { few: true }]]) {
    const s = see(`${SWORD}\n--------\nNote: ~b/o ${note}`, shop(2, more)).sale;
    assert.equal(s.label, "Проверь цену", note); assert.equal(s.sell, false); assert.match(s.why, /^Прос|^Продавец/);
  }
  const rare = see(`${WAND}\n--------\nNote: ~b/o 5 annul`).sale;
  assert.equal(rare.sell, false); assert.match(rare.why, /Продавец просит/);
});
test("редкая: денег не называем, свойства оцениваем глазами покупателя", () => {
  const m = see(WAND);
  assert.equal(m.sale.label, "Может стоить дорого, проверь"); assert.ok(!/экзальт|дивайн/.test(m.sale.why));
  assert.ok(m.stats.filter((s) => s.grade).every((s) => s.mark)); assert.equal(m.stats.length, 4);
  assert.match(say(WEAK), /^Скорее дешёвая, не бери \|/);
  assert.match(say(`${WEAK}\n--------\nЦена: 900 дани`), /Дань лучше сберечь$/);
});
test("предельное свойство без соседей дешёвым не называем", () => {
  const m = see("Item Class: Wands\nRarity: Rare\nWand\nWithered Wand\n--------\nItem Level: 81\n--------\n{ Prefix Modifier }\n+20 to maximum Mana\n{ Prefix Modifier }\n+21 to maximum Mana\n{ Prefix Modifier }\n+22 to maximum Mana\n{ Suffix Modifier }\n+5 to Level of all Chaos Spell Skills\n{ Suffix Modifier }\n+6 to Intelligence\n{ Suffix Modifier }\n10% increased Light Radius");
  assert.equal(m.label, "Обычная вещь"); assert.equal(m.sale.label, "Цены не знаю, проверь");
});
test("мелочи: пересчитанная валюта названа, единственная ступень считается предельной", () => {
  const ask = { amount: 5, currency: "annul" }, s = appraise(parseItem(SWORD), shop(2), Date.now(), ask, 120).sale;
  assert.match(s.why, /^Просят 120 экзальтов в пересчёте/);
  const data = require("../src/data/market.json"), { worth } = require("../src/value");
  const [name, base] = Object.entries(data.bases).find(([, b]) => data.tables[b[1]].slot === "quiver"), mods = data.tables[base[1]].mods, ref = Object.keys(mods).find((r) => /^# to Level of all/.test(r));
  const mod = (r, value) => ({ ref: r, value, text: r }), dull = Object.entries(mods).filter(([r, m]) => m.tiers.length > 5 && !r.includes(" + ")).slice(0, 2);
  const w = worth({ slot: "quiver", rarity: "rare", base: name, name: "X", props: { ilvl: 80 }, unknown: [], affixes: { prefix: 3, suffix: 3 }, mods: [mod(ref, mods[ref].tiers.at(-1)[1][1]), ...dull.map(([r, m]) => mod(r, m.tiers[0][1][0]))] });
  assert.ok(w.keep || w.peak, `${ref} ${w.label}`);
});
test("белая основа, неопознанная и самоцвет", () => {
  assert.match(say("Item Class: Two Hand Swords\nRarity: Normal\nUltra Greatsword\n--------\nItem Level: 82"), /^(Можно продать, проверь цену|Скорее дешёвая, не бери) \|/);
  assert.match(say(SWORD + "\n--------\nНеопознано"), /^Сначала опознай/);
  const j = see("Item Class: Jewels\nRarity: Rare\nX\nRuby\n--------\nItem Level: 60\n--------\n12% increased Attack Damage\n18% increased Armour");
  assert.match(j.sale.label, /^Скорее дешёвый, не бери$/); assert.equal(j.stats.find((s) => /Attack Damage/.test(s.ref)).mark, "сильное");
});
