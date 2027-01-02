"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { createMarket, say } = require("../src/market");
const { prices, busiest, DIV, EX, CHAOS } = require("../src/exchange");
const { appraise, appraiseLoot } = require("../src/appraise");
const { readLoot } = require("../src/loot");
const { parseItem } = require("../src/item");

const LEAGUE = "Test League", HOUR = 3600e3, VAAL = "Metadata/Items/Currency/CurrencyCorrupt";
const trade = (league, a, va, b, vb) => ({ league, market_pair: [a, b], volume_traded: { [a]: va, [b]: vb } });
const digest = (vaal = 1000, league = LEAGUE) => ({ markets: [trade(league, EX, 400000, DIV, 1000), trade(league, CHAOS, 20000, DIV, 1000), trade(league, VAAL, 1000, EX, vaal * 4)] });
const uniques = (over = {}) => ({ v: 1, at: 100 * HOUR, source: "poe.ninja", league: LEAGUE, rates: { exalted: 400, chaos: 20 }, items: { Headhunter: [["Heavy Belt", 280, 500]], Blackheart: [["Iron Ring", 0.005, 900]], "Kitoko's Current": [["Jewelled Gloves", 0.0007, 900], ["Runemastered Jewelled Gloves", 0.05, 40]] }, ...over });
function rig({ trades = () => digest(), list = () => uniques(), t = 100.5 * HOUR, file } = {}) {
  const s = { t, asked: [], changed: 0 }, dir = fs.mkdtempSync(path.join(os.tmpdir(), "market-"));
  s.file = file || path.join(dir, "market.json");
  const get = async (url, o) => { s.asked.push([url, o]); const d = /uniques/.test(url) ? list() : trades(); if (d instanceof Error) throw d; return { ok: !!d, status: d ? 200 : 503, json: async () => d }; };
  s.m = createMarket({ file: s.file, version: "1", get, now: () => s.t, changed: () => s.changed++ });
  return s;
}
const unique = (name, base, more = "") => parseItem(`Item Class: Rings\nRarity: Unique\n${name}\n${base}\n--------\nItem Level: 60\n--------\n+30 to maximum Life${more}`);

test("цена товара это середина по проданным штукам, одна дикая сделка её не сдвигает", () => {
  const wild = { markets: [trade(LEAGUE, VAAL, 1, DIV, 5)] }, p = prices([digest(), digest(), digest(), wild], LEAGUE);
  assert.equal(Math.round(p.goods[VAAL].div * 400), 4);
  assert.equal(Math.round(p.rates.exalted), 400);
});
test("другие лиги в счёт не идут, хардкор и стандарт не выбираются", () => {
  const d = { markets: [...digest().markets, ...digest(9000, "Standard").markets, ...digest(9000, "HC Test League").markets, trade("Standard", VAAL, 1, EX, 9)] };
  assert.equal(busiest([d]), LEAGUE);
  assert.equal(Math.round(prices([d], LEAGUE).goods[VAAL].div * 400), 4);
});
test("за час в сеть ходим один раз, в запросе нет ничего об игроке", async () => {
  const s = rig();
  await s.m.refresh(); await s.m.refresh();
  assert.equal(s.asked.length, 4);
  assert.equal(s.changed, 1);
  for (const [url, o] of s.asked) { assert.match(url, /^https:\/\/(web\.poecdn\.com|raw\.githubusercontent\.com)\//); assert.deepEqual(Object.keys(o.headers), ["User-Agent"]); assert.equal(o.headers["User-Agent"], "PoE2-Item-Overlay/1"); }
  s.t += HOUR; await s.m.refresh();
  assert.equal(s.asked.length, 8);
});
test("сети нет: прежние цены остаются и названы старыми, повтор через пять минут", async () => {
  const s = rig(); await s.m.refresh();
  const again = rig({ file: s.file, trades: () => new Error("нет сети"), list: () => null, t: s.t + 30 * HOUR });
  assert.equal(await again.m.refresh(), false);
  assert.equal(again.m.priceOf("Vaal Orb").old, true);
  assert.equal(again.m.uniqueOf("Headhunter", "Heavy Belt").old, true);
  const n = again.asked.length;
  await again.m.refresh(); assert.equal(again.asked.length, n);
  again.t += 6 * 60e3; await again.m.refresh(); assert.ok(again.asked.length > n);
});
test("выключенные цены в сеть не ходят, испорченный файл не мешает", async () => {
  const s = rig(); fs.writeFileSync(s.file, "{");
  const m = createMarket({ file: s.file, get: () => assert.fail("в сеть ходить нельзя") });
  m.setOff(true);
  assert.equal(await m.refresh(), false);
  assert.equal(m.priceOf("Vaal Orb"), null);
});
test("цены уникальных из другой лиги не показываем", async () => {
  const s = rig({ list: () => uniques({ league: "Old League" }) }); await s.m.refresh();
  assert.equal(s.m.uniqueOf("Headhunter", "Heavy Belt"), null);
});
test("основа уникальной вещи важна: неузнанная даёт разброс, а не одну цену", async () => {
  const s = rig(); await s.m.refresh();
  assert.equal(s.m.uniqueOf("Kitoko's Current", "Jewelled Gloves").high, 0.0007);
  const p = s.m.uniqueOf("Kitoko's Current", undefined);
  assert.ok(p.loose && p.low === 0.0007 && p.high === 0.05);
  const r = appraise(unique("Kitoko's Current", "Strange Gloves"), s.m, s.t);
  assert.match(r.note, /основу не узнал/);
  assert.equal(r.keep, true, "верхняя граница дорогая, значит предупреждаем");
});
test("уникальная: дорогую не отдавать торговцу, у неизвестной цены нет, но и дешёвой её не зовём", async () => {
  const s = rig(); await s.m.refresh();
  const dear = appraise(unique("Headhunter", "Heavy Belt"), s.m, s.t);
  assert.equal(dear.warn, "Не продавай торговцу"); assert.match(dear.price.text, /280 дивайнов/);
  assert.equal(appraise(unique("Blackheart", "Iron Ring"), s.m, s.t).keep, false);
  const none = appraise(unique("Nobody Knows", "Iron Ring"), s.m, s.t);
  assert.equal(none.price, null); assert.equal(none.keep, true); assert.match(none.why, /цены на неё у меня нет/);
  assert.equal(appraise(unique("Headhunter", "Heavy Belt"), null).price, null);
});
test("валюта: стопка считается целиком, русское и английское имя дают одну цену", async () => {
  const s = rig(); await s.m.refresh();
  const loot = (name, head = "Stack Size: 7/20") => readLoot(`Item Class: Stackable Currency\nRarity: Currency\n${name}\n--------\n${head}`);
  const a = appraiseLoot(loot("Vaal Orb"), s.m, s.t), b = appraiseLoot(loot("Сфера ваал", "Размер стопки: 7/20"), s.m, s.t);
  assert.equal(a.price.text, "28 экзальтов за 7 шт."); assert.equal(b.price.text, a.price.text);
  assert.equal(appraiseLoot(loot("Chance Shard"), s.m, s.t)?.price ?? null, null);
  assert.equal(readLoot("Item Class: Bows\nRarity: Rare\nVaal Orb\nHeavy Bow\n--------\nItem Level: 1")?.kind, "currency");
});
test("слова о деньгах", () => {
  const r = { exalted: 400 };
  assert.equal(say(1, r), "1 дивайн"); assert.equal(say(2.5, r), "2,5 дивайна"); assert.equal(say(0.0125, r), "5 экзальтов"); assert.equal(say(0.00001, r), "меньше 0,1 экзальта"); assert.equal(say(0.01, r, 0.02), "4–8 экзальтов");
});
test("уровень неогранённого камня отдельной строкой: цена своего уровня", () => {
  const gem = (name, line) => readLoot(`Item Class: Uncut Skill Gems\nRarity: Currency\n${name}\n--------\n${line}`)?.en;
  assert.equal(gem("Uncut Skill Gem", "Level: 20"), "Uncut Skill Gem (Level 20)");
  assert.equal(gem("Неогранённый камень умения", "Уровень: 19"), "Неогранённый камень умения (уровень 19)");
  assert.equal(gem("Uncut Skill Gem (Level 19)", "x"), "Uncut Skill Gem (Level 19)");
});

test("испорченная строка снимка не роняет карточку, остальные цены остаются", async () => {
  const u = uniques(); u.items.Broken = "нет"; u.items.Half = [["Iron Ring", "x", 1], ["Gold Ring", 2, 30]];
  const { m } = rig({ list: () => u });
  await m.refresh();
  assert.equal(m.uniqueOf("Broken", "Iron Ring"), null);
  assert.equal(m.uniqueOf("Half", "Gold Ring").div, 2);
  assert.equal(m.uniqueOf("Headhunter", "Heavy Belt").div, 280);
});
test("обмен не загрузился: лигу снимка сверить не с чем, и карточка об этом говорит", async () => {
  const { m, t } = rig({ trades: () => new Error("нет сети") });
  await m.refresh();
  const a = appraise(unique("Blackheart", "Iron Ring"), m, t);
  assert.match(a.note, /лигу цены сверить пока не с чем/); assert.match(a.note, /с лучшими числами бывает дороже/); assert.equal(a.sure, "low");
});
