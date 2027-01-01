"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { parseItem } = require("../src/item");
const { parseBuild } = require("../src/pob");
const { judge, inspect } = require("../src/judge");
const { DEFAULT_PROFILE: P } = require("../src/build");
const { mergeWorn, mark, swap, cleanMarks } = require("../src/wear");

const b = parseBuild(fs.readFileSync(path.join(__dirname, "pob-sample.xml"), "utf8")).worn;
const ring = (name, life, cold) => parseItem(`Item Class: Rings\nRarity: Rare\n${name}\nGold Ring\n--------\nItem Level: 70\n--------\n+${life} to maximum Life\n+${cold}% to Cold Resistance`);
const bow = parseItem(fs.readFileSync(path.join(__dirname, "bow-ru.txt"), "utf8"));

test("без билда: отметил лук, находки сравниваются с ним по DPS", () => {
  const { marks, place, old } = mark({}, bow, [], P);
  assert.deepEqual([place, old], ["Weapon 1", null]);
  const worn = mergeWorn([], marks);
  assert.equal(judge(bow, P, worn).compare.text, "Это сейчас на тебе");
  const better = { ...bow, name: "Другой", props: { ...bow.props, phys: 150 } };
  assert.match(judge(better, P, worn).compare.text, /Лучше надетого: DPS \d+ против 205/);
  assert.equal(mark(marks, bow, [], P), null);
  assert.ok(inspect(worn, P)[0].stats.some((s) => s.text === "15% снижение требований к характеристикам"));
});
test("кольца: сначала свободное место, потом вместо слабого", () => {
  let m = mark({}, ring("A", 100, 30), [], P).marks;
  m = mark(m, ring("B", 5, 6), [], P).marks;
  assert.deepEqual(Object.keys(m), ["Ring 1", "Ring 2"]);
  const r = mark(m, ring("C", 90, 20), [], P);
  assert.deepEqual([r.place, r.old.name], ["Ring 2", "B"]);
  assert.deepEqual(swap({ fire: 59, cold: 24, lightning: 41, chaos: 10 }, r.old, ring("C", 90, 20)), { fire: 59, cold: 38, lightning: 41, chaos: 10 });
});
test("отметка главнее билда, пока билд не импортирован заново", () => {
  const { marks, place } = mark({}, ring("New", 90, 20), b, P);
  assert.equal(mergeWorn(b, marks).find((w) => w.place === place).name, "New");
  assert.equal(mergeWorn(b, marks).length, b.length);
  const fresh = b.map((w) => (w.place === place ? { ...w, name: "Newer" } : w));
  assert.equal(mergeWorn(fresh, marks).find((w) => w.place === place).name, "Newer");
});
test("испорченный файл отметок не мешает", () => {
  for (const bad of [null, [], "x", { Helmet: null }, { Helmet: { item: bow, over: null } }, { Nope: { item: bow, over: null } }]) assert.deepEqual(cleanMarks(bad), {});
  const { marks } = mark({}, bow, [], P);
  assert.deepEqual(Object.keys(cleanMarks(JSON.parse(JSON.stringify(marks)))), ["Weapon 1"]);
});
