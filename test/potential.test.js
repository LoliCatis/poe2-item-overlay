"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { parseItem } = require("../src/item");
const { judge } = require("../src/judge");
const { options, variants, potential } = require("../src/potential");
const { DEFAULT_PROFILE: BASE } = require("../src/build");
const P = { ...BASE, target: "leveling" }; // быстрая оценка по гайду
const ringText = fs.readFileSync(path.join(__dirname, "ring-ru.txt"), "utf8").replace(/\r/g, ""); // git на Windows ставит \r\n
const cut = (t, name) => t.replace(new RegExp(`\\{ (Префикс|Суффикс) "${name}"[^\\n]*\\n[^\\n]*\\n?`), "");
const ask = (text, results = null) => { const i = parseItem(text); return potential(i, judge(i, P), P, results); };

test("у полной вещи мест нет, осквернённую не меняем", () => {
  const full = parseItem(ringText);
  assert.deepEqual(full.affixes, { prefix: 3, suffix: 3 });
  assert.match(ask(ringText).label, /Уже топ|Не вкладывайся/);
  assert.deepEqual([ask(`${ringText}\n--------\nОсквернено`).label, ask(`${ringText}\n--------\nОсквернено`).why], ["Не меняется", "вещь осквернена"]);
});
test("свободный суффикс: предлагаем сферу и только свойства, которых ещё нет и которые открыты уровнем", () => {
  const item = parseItem(cut(ringText, "иссушенного"));
  const o = options(item, P);
  assert.deepEqual([o.free, o.orb], [{ prefix: 0, suffix: 1 }, "Сфера возвышения"]);
  const refs = o.adds.flatMap((a) => a.mods.map((m) => m.ref));
  assert.ok(refs.includes("#% to Cold Resistance") && !refs.includes("#% to Lightning Resistance") && !refs.includes("# to maximum Life"));
  assert.ok(o.adds.length < o.possible);
  const v = variants(item, o);
  assert.equal(v.length, o.adds.length + 1);
  assert.ok(v.some((x) => x.mods.some((m) => /^\+\d+% to Cold Resistance$/.test(m[0]))));
  const even = { damage: 0, life: 0, speed: 0, broken: [] };
  const list = o.adds.map((a) => ({ ...even, life: a.mods[0].ref === "#% to Cold Resistance" ? 9 : 0 }));
  const r = ask(cut(ringText, "иссушенного"), { self: even, list });
  assert.equal(r.label, "Можно улучшить");
  assert.match(r.why, /Сфера возвышения.*в лучшем случае живучесть \+9%/);
  assert.match(r.best[0].text, /холоду/);
  // Ничего не даёт или всё равно хуже надетой: тратить валюту незачем.
  assert.equal(ask(cut(ringText, "иссушенного"), { self: even, list: list.map(() => even) }).label, "Не вкладывайся");
  assert.match(ask(cut(ringText, "иссушенного"), { self: { ...even, damage: -40 }, list }).why, /хуже надетой/);
});
test("без заголовков мест не считаем и не выдумываем", () => {
  const plain = parseItem(ringText.replace(/^\{.*\n/gm, ""));
  assert.equal(plain.affixes, undefined);
  assert.equal(potential(plain, judge(plain, P), P, null), null);
});
