"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { parseItem, matchLine } = require("../src/item");
const { judge } = require("../src/judge");
const { WEIGHTS, weightsFor, DEFAULT_PROFILE: BASE } = require("../src/build");
const P = { ...BASE, target: "leveling" }; // быстрая оценка по гайду
const TIERS = require("../src/data/tiers.json");
const LINES = require("../src/data/lines.json");
const s = require("../src/sample");
const stat = (r, ref) => r.stats.find((x) => x.ref === ref);

test("русский нагрудник: одинаковые статы складываются", () => {
  const item = parseItem(s.chestRu);
  assert.equal(item.slot, "body_armour");
  assert.deepEqual(item.requires, { level: 58, str: 0, dex: 110, int: 0 });
  assert.deepEqual(item.unknown, []);
  const r = judge(item, P);
  assert.match(stat(r, "# to maximum Life").text, /160/);
  assert.equal(stat(r, "#% to Cold Resistance").grade, "top");
  assert.equal(stat(r, "#% to Fire Resistance").grade, "trash");
  assert.ok(["good", "top"].includes(r.grade), r.score);
});
test("английский лук: DPS и разбор урона", () => {
  const item = parseItem(s.bowEn);
  assert.equal(item.props.phys, 48.5);
  assert.equal(item.props.ele, 86);
  const r = judge(item, P);
  assert.ok(r.dps.startsWith("урон в секунду 161"));
  assert.equal(stat(r, "#% increased Light Radius").grade, "trash");
});
test("кольцо без подробного текста, неизвестный стат не ругаем", () => {
  const r = judge(parseItem(s.ringPlain), P);
  assert.ok(stat(r, "#% to all Elemental Resistances"));
  assert.equal(r.stats.at(-1).label, "Не распознал");
  assert.match(r.need, /70 уровень/);
});
test("числа внутри текста и отрицательные статы", () => {
  assert.equal(matchLine("5% increased Attack Speed per 10 Dexterity").value, 5);
  assert.equal(matchLine("10% reduced Attack Speed").value, -10);
});
test("не вещь и неподдерживаемый класс", () => {
  assert.equal(parseItem("пароль"), null);
  assert.ok(judge(null, P).error);
  assert.ok(judge(parseItem("Item Class: Waystones\nRarity: Rare\nA\nWaystone\n--------\nItem Level: 5"), P).error);
});
test("каждый важный стат известен игре на обоих языках", () => {
  for (const lang of ["ru", "en"]) {
    const known = new Set(Object.values(LINES[lang]).map((x) => x[0]));
    for (const slot of Object.keys(WEIGHTS))
      for (const ref of Object.keys(weightsFor(slot, P))) assert.ok(known.has(ref), `${lang}: ${ref}`);
  }
});
test("лучшие статы дают высокий балл, ненужные низкий, в каждом слоте", () => {
  for (const slot of Object.keys(WEIGHTS)) {
    const key = TIERS.slots[slot] ? slot : `${slot}:dex`;
    const table = TIERS.slots[key], w = weightsFor(slot, P);
    const refs = Object.keys(table).filter((k) => !k.includes(" + "));
    const take = (type, f) => refs.filter((k) => table[k].type === type).sort(f).slice(0, 3);
    const make = (f) => judge({
      slot, rarity: "rare", props: { evasion: 100 }, requires: {}, unknown: [],
      mods: [...take("prefix", f), ...take("suffix", f)].map((ref) => ({ ref, text: ref, value: 9999 })),
    }, P);
    const hi = make((a, b) => (w[b] || 0) - (w[a] || 0)), lo = make((a, b) => (w[a] || 0) - (w[b] || 0));
    assert.equal(hi.score, 100, slot);
    assert.ok(lo.score < 45, `${slot} ${lo.score}`);
  }
});
test("качество, польза и разница с надетой считаются отдельно, тир берётся только из текста игры", () => {
  const ring = (...m) => parseItem(["Класс предмета: Кольца", "Редкость: Редкий", "Око", "Золотое кольцо", "--------", "Уровень предмета: 65", "--------", ...m].join("\n"));
  const worn = ring("+40 к максимуму здоровья");
  const r = judge(ring('{ Префикс "Ярый" (Уровень: 2) — Здоровье }', "+90(85-99) к максимуму здоровья"), P, [worn]);
  const life = stat(r, "# to maximum Life");
  assert.equal(life.tier, 2);
  assert.equal(life.use, "важно");
  assert.equal(life.quality, "good");
  assert.equal(life.delta, 50);
  assert.equal(stat(judge(worn, P), "# to maximum Life").tier, null);
});
test("стат, который билду не нужен, не называется плохим", () => {
  const junk = judge(parseItem(s.bowEn), P).stats.find((x) => !x.weight);
  assert.equal(junk.label, "Не нужно");
});
test("настоящее кольцо с русского клиента: всё распознано, тиры игры сходятся с таблицей, первый лучший", () => {
  const item = parseItem(require("fs").readFileSync(require("path").join(__dirname, "ring-ru.txt"), "utf8"));
  assert.deepEqual(item.unknown, []);
  assert.equal(item.mods.length, 7);
  const r = judge(item, P);
  assert.ok(stat(r, "#% increased Rarity of Items found in Map").weight > 0);
  assert.equal(stat(r, "#% to Fire Resistance").tier, null, "сумма двух свойств тира не имеет");
  for (const m of item.mods.filter((x) => x.tier)) {
    const { tiers } = TIERS.slots.ring[m.ref];
    const at = tiers.findLastIndex((t) => m.value >= t[1][0][0]);
    assert.equal(tiers.length - at, m.tier, m.ref);
  }
});
test("свойство в несколько строк остаётся одним свойством", () => {
  const item = parseItem(["Класс предмета: Обувь", "Редкость: Уникальный", "Странствующий рыцарь", "Кольчужные сабатоны", "--------", "Броня: 35", "Уклонение: 27", "--------", "Уровень предмета: 12", "--------",
    "{ Уникальное свойство — Защита }", "61(60-100)% повышение брони и уклонения", "{ Уникальное свойство }", "Меняется каждые 5 секунд:", "100% увеличение брони", "100% увеличение уклонения", "{ Уникальное свойство }", "+40(30-50) к порогу оглушения"].join("\r\n"));
  assert.deepEqual(item.mods.map((m) => m.ref), ["#% increased Armour and Evasion", "Alternating every 5 seconds:\n#% increased Armour\n#% increased Evasion Rating", "# to Stun Threshold"]);
  assert.deepEqual(item.unknown, []);
});
test("предупреждает о потере особого свойства уникальной вещи", () => {
  const { parsePobItem } = require("../src/pob");
  const w = { ...parsePobItem("Rarity: UNIQUE\nWhisper of the Brotherhood\nSapphire Ring\nItem Level: 60\nImplicits: 1\n+26% to Cold Resistance\n10% increased Skill Speed\n+14 to Dexterity\n100% of Cold Damage Converted to Lightning Damage"), place: "Ring 1" };
  const ring = parseItem(require("fs").readFileSync(require("path").join(__dirname, "ring-ru.txt"), "utf8"));
    const DEFAULT_PROFILE = P;
  assert.deepEqual(judge(ring, DEFAULT_PROFILE, [w]).compare.special, ["10% повышение скорости умений", "100% урона от холода становится уроном от молнии"]);
});
test("надетые сапоги со свойством в несколько строк узнаются в игре", () => {
  const { parsePobItem } = require("../src/pob"), { sameItem } = require("../src/judge");
  const en = parsePobItem("Rarity: UNIQUE\nThe Knight-errant\nMail Sabatons\nItem Level: 12\nImplicits: 0\n10% increased Movement Speed\n61% increased Armour and Evasion\nAlternating every 5 seconds:\n100% increased Armour\n100% increased Evasion Rating");
  const ru = parseItem("Класс предмета: Обувь\nРедкость: Уникальный\nСтранствующий рыцарь\nКольчужные сабатоны\n--------\nУровень предмета: 12\n--------\n10% повышение скорости передвижения\n61% повышение брони и уклонения\nМеняется каждые 5 секунд:\n100% увеличение брони\n100% увеличение уклонения");
  assert.equal(en.mods.length, 3);
  assert.ok(sameItem(en, ru));
});
test("похищение на самом луке: русская строка та же, что на кольце, а свойство своё", () => {
  const text = (kind) => `Класс предмета: ${kind}\nРедкость: Редкий\nПроба\n${kind === "Луки" ? "Составной лук" : "Кольцо с рубином"}\n--------\nУровень предмета: 70\n--------\n6,57% физического урона от атак похищается в виде маны`;
  const bow = parseItem(text("Луки")), ring = parseItem(text("Кольца"));
  assert.deepEqual(bow.mods.map((m) => m.ref), ["Leeches #% of Physical Damage as Mana"]);
  assert.deepEqual(ring.mods.map((m) => m.ref), ["Leech #% of Physical Attack Damage as Mana"]);
});
