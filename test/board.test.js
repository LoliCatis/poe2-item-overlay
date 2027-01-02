"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("fs"), path = require("path");
const { sheetOf, afterCampaign, alertsOf, nextOne } = require("../src/board");
const N = { damage: 1000, life: 1200, full: { fire: 81, cold: 79, lightning: 60 }, cap: { fire: 75, cold: 75, lightning: 75 }, chaos: 10, mana: { net: -27.4, seconds: 29 }, run: 30 };
const both = (n, drop = 10) => { const now = sheetOf(n); return { now, later: afterCampaign(now, drop) }; };
test("запас сверх предела виден отдельно, после кампании снимается 10% стихий, но не хаоса", () => {
  const { now, later } = both(N);
  assert.deepEqual(now.resists.fire, { v: 75, full: 81, cap: 75, over: 6 });
  assert.equal(later.resists.fire.v, 71); assert.equal(later.resists.chaos.v, 10);
  assert.equal(afterCampaign(now, 0), null);
  const hand = sheetOf({ life: 900, fire: 50, cold: 50, lightning: 50, chaos: 0 });
  assert.equal(hand.damage, null, "не посчитано, значит нет, а не ноль"); assert.equal(hand.resists.fire.v, 50);
});
test("мана первая, дальше слабые места, просадка после кампании одной строкой; всё закрыто, строк нет", () => {
  const a = alertsOf({ ...both(N), check: 2 });
  assert.deepEqual(a.map((x) => x.key), ["mana", "lightning", "later", "chaos", "check"]); assert.equal(a[0].level, "bad");
  assert.match(a[2].text, /огонь, холод$/);
  assert.deepEqual(alertsOf(both({ ...N, full: { fire: 90, cold: 90, lightning: 90 }, chaos: 75, mana: { net: 3, seconds: null } })), []);
});
test("следующий шаг один: из плана, иначе из списка дел, иначе ничего", () => {
  assert.equal(nextOne({ full: { steps: [{ kind: "runes", place: "Helmet", e: {} }] } }).act.kind, "runes");
  assert.equal(nextOne({ full: { steps: [] }, next: [{ kind: "find", place: "Boots", title: "" }] }).act.place, "Boots"); assert.equal(nextOne({}), null);
});
test("у каждой страницы окна есть место в разметке и раздел, настройки не потерялись", () => {
  const html = fs.readFileSync(path.join(__dirname, "../src/settings.html"), "utf8"), code = fs.readFileSync(path.join(__dirname, "../src/settings.js"), "utf8");
  for (const id of ["home", "pick", "hero", "plan", "sets", "runes", "history", "builds", "gems", "tree", "rewards", "market", "end", "settings", "sync"]) assert.ok(html.includes(`id="page-${id}"`), id);
  for (const id of ["target", "facts", "trust", "stages", "scale", "opacity", "zoom", "spot", "talk", "full", "skill", "min", "risk", "keep", "hotkey", "wearKey", "haveKey", "viewKey", "manual", "form", "saveUnknown", "clear", "pobFile", "pick", "newFile", "addFile", "openFile", "addOwn", "death", "maps", "doll", "item"]) assert.ok(html.includes(`id="${id}"`), id);
  const made = new Set([...html.matchAll(/id="([\w-]+)"/g)].map((m) => m[1]));
  for (const [, id] of code.matchAll(/\$\("([\w-]+)"\)/g)) assert.ok(made.has(id) || ["legend", "levelNow"].includes(id), `в окне нет «${id}»`);
});
