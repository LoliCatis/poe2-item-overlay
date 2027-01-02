"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { parseItem } = require("../src/item");
const { parseBuild } = require("../src/pob");
const { judge, inspect } = require("../src/judge");
const { DEFAULT_PROFILE: P } = require("../src/build");
const { mergeWorn, mark, unmark, swap, cleanMarks } = require("../src/wear");

const b = parseBuild(fs.readFileSync(path.join(__dirname, "pob-sample.xml"), "utf8")).worn;
const ring = (name, life, cold) => parseItem(`Item Class: Rings\nRarity: Rare\n${name}\nGold Ring\n--------\nItem Level: 70\n--------\n+${life} to maximum Life\n+${cold}% to Cold Resistance`);
const bow = parseItem(fs.readFileSync(path.join(__dirname, "bow-ru.txt"), "utf8"));

test("без билда: отметил лук, находки сравниваются с ним по DPS", () => {
  const { marks, place, old } = mark({}, bow, [], P);
  assert.deepEqual([place, old], ["Weapon 1", null]);
  const worn = mergeWorn([], marks);
  assert.equal(judge(bow, P, worn).compare.text, "Это сейчас на тебе");
  const better = { ...bow, name: "Другой", props: { ...bow.props, phys: 150 } };
  assert.match(judge(better, P, worn).compare.text, /Лучше надетого: урон в секунду \d+ против 206/);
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
test("отметку можно отменить: возвращаются прошлая вещь и цифры", () => {
  const one = mark({}, ring("A", 50, 10), [], P).marks, two = mark(one, ring("B", 50, 20), [], P).marks;
  const r = mark(two, ring("C", 90, 30), [], P);
  const numbers = { fire: 59, cold: 24, lightning: 41, chaos: 10 };
  const after = swap(numbers, r.old, r.marks[r.place].item);
  const u = unmark(r.marks, r.place);
  assert.equal(mergeWorn([], u.marks).find((w) => w.place === r.place).name, r.old.name);
  assert.deepEqual(swap(after, u.item, u.old), numbers);
  assert.equal(unmark(u.marks, "Helmet"), null);
});
test("F5 на «Зубце», «Хвате» и снова «Зубце»: надеты оба, советовать нечего", () => {
  const named = (name, place, life, cold) => ({ ...ring(name, life, cold), place });
  const build = [named("Shepot", "Ring 1", 1, 26), named("Hvat", "Ring 2", 20, 12)];
  const tooth = ring("Зубец", 122, 17), grasp = ring("Hvat", 20, 12);
  const places = (m) => Object.fromEntries(mergeWorn(build, m).map((w) => [w.place, w.name]));
  const one = mark({}, tooth, build, P, "Ring 2", 1000);
  assert.deepEqual(places(one.marks), { "Ring 1": "Shepot", "Ring 2": "Зубец" });
  const two = mark(one.marks, grasp, build, P, null, 11000);
  assert.deepEqual([places(two.marks), two.place, two.both.name, two.old.name], [{ "Ring 1": "Зубец", "Ring 2": "Hvat" }, "Ring 1", "Зубец", "Shepot"]);
  assert.equal(mark(two.marks, tooth, build, P, null, 17000), null);
  // Позже то же нажатие значит, что старое кольцо вернули.
  assert.equal(mark(one.marks, grasp, build, P, "Ring 2", 999000).both, undefined);
  // Карточка назвала место, туда и пишем.
  assert.equal(mark({}, tooth, build, P, "Ring 1").place, "Ring 1");
});
test("после нового импорта кольцо не надето на обе руки", () => {
  const named = (name, place, life, cold) => ({ ...ring(name, life, cold), place });
  const build = [named("Shepot", "Ring 1", 1, 26), named("Hvat", "Ring 2", 20, 12)], tooth = ring("Tooth", 122, 17);
  const { marks } = mark({}, tooth, build, P, "Ring 2");
  const again = [{ ...tooth, place: "Ring 1" }, build[1]];
  assert.deepEqual(mergeWorn(again, marks).map((w) => w.name).sort(), ["Hvat", "Tooth"]);
  // Отметка из прошлой версии программы, где та же вещь прочитана менее подробно, остаётся.
  const old = JSON.parse(JSON.stringify(marks));
  old["Ring 2"].over = JSON.stringify(["Hvat", [["# to maximum Life", 20], ["#% to Cold Resistance", 12], ["странное свойство", 1]]]);
  assert.ok(mergeWorn(build, old).some((w) => w.name === "Tooth" && w.place === "Ring 2"));
});
