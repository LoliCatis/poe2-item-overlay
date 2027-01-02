"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { isPage, pageItems } = require("../src/page");
const { parseItem } = require("../src/item");
const { askOf } = require("../src/trade");

// Страница поиска, как её отдаёт браузер по Ctrl+A, Ctrl+C. Вещи и имена продавцов выдуманы.
const PAGE = `Showing 3 results (3 matched)
Test Loop
Ruby Ring
Ring
Item Level: 70
Requires: Level 52
+25% to Fire Resistance
+33 to maximum Life
+26 to Strength
Sum: 43.83
+85 total maximum Life
~b/o 3 exalted
Asking Price:
3×Exalted Orb
Fee: 1,000
seller_one#1234 listed 2 hours ago
Spare Coil
Gold Ring
Ring
Item Level: 66
P6
+12 to maximum Life
S3+20% to Cold Resistance
Corrupted
Sum: 1,012.5
~price 1/2 divine
Exact Price:
seller_two#4321 listed a day ago
Online`;
test("страница целиком: вещи, суммы, цены и продавцы", () => {
  assert.ok(isPage(PAGE)); assert.equal(isPage("просто текст"), false);
  assert.equal(isPage("Item Class: Rings\nRarity: Rare\nX\nGold Ring\n--------\nItem Level: 60\n--------\nNote: ~price 5 exalted"), false); // одна вещь кнопкой сайта
  const [a, b, ...rest] = pageItems(PAGE);
  assert.equal(rest.length, 0);
  assert.deepEqual([a.sum, a.seller, b.sum, b.seller], [43.83, "seller_one#1234", 1012.5, "seller_two#4321"]);
  const x = parseItem(a.text), y = parseItem(b.text);
  assert.deepEqual([x.slot, x.rarity, x.name, x.base, x.props.ilvl], ["ring", "rare", "Test Loop", "Ruby Ring", 70]);
  assert.deepEqual(x.mods.map((m) => m.value), [25, 33, 26]); // подсчёты сайта («total») в свойства не попали
  assert.deepEqual(y.mods.map((m) => m.value), [12, 20]); assert.equal(y.corrupted, true);
  assert.deepEqual([...x.unknown, ...y.unknown], []);
  assert.deepEqual([askOf(a.text).amount, askOf(b.text).amount, askOf(b.text).currency], [3, 0.5, "divine"]);
});
test("ссылки в скобках и пустой или чужой текст разбор не ломают", () => {
  assert.equal(pageItems(PAGE.replace("Ruby Ring", "[Ruby Ring](https://example.com)"))[0].text.includes("example"), false);
  assert.deepEqual(pageItems(""), []); assert.deepEqual(pageItems("Item Level: 5"), []);
});
test("требования узнаём и без двоеточия, и столбиком", () => {
  const one = (req) => parseItem(pageItems(PAGE.replace("Requires: Level 52", req))[0].text);
  for (const req of ["Requires Level 52, 121 Dex", "Requirements:\nLevel: 52\nDex: 121", "Requires:\nLevel 52\n121 Dex"]) {
    const r = one(req); assert.equal(r.requires.level, 52, req); assert.equal(r.requires.dex, 121, req); assert.equal(r.mods.length, 3, req);
  }
});
