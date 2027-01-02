"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { previous, diff, grown, verdict } = require("../src/forge");
const mod = (ref, value, more) => ({ ref, value, values: [value], text: ref.replace("#", value), ...more });
const LIFE = mod("+# к здоровью", 50), FIRE = mod("+#% к огню", 30), COLD = mod("+#% к холоду", 20), DEX = mod("+# к ловкости", 12);
const thing = (o = {}) => ({ v: 3, slot: "gloves", rarity: "rare", name: "Тёмная хватка", base: "Кожаные перчатки", props: { ilvl: 70 }, requires: { level: 50, str: 0, dex: 60, int: 0 }, mods: [LIFE, FIRE, COLD], unknown: [], sockets: 0, ...o });
const NOW = 1e12, rec = (item, ago = 60e3, id = 1) => ({ id, time: NOW - ago, item });
test("сфера добавила свойство, убрала, заменила, сменила число", () => {
  const was = thing(), to = (mods) => previous([rec(was)], thing({ mods }), NOW)?.change;
  assert.deepEqual(to([LIFE, FIRE, COLD, DEX]), { gone: [], came: ["+12 к ловкости"], moved: [] });
  assert.deepEqual(to([LIFE, FIRE]), { gone: ["+20% к холоду"], came: [], moved: [] });
  assert.deepEqual(to([LIFE, FIRE, DEX]), { gone: ["+20% к холоду"], came: ["+12 к ловкости"], moved: [] });
  assert.deepEqual(to([LIFE, FIRE, mod("+#% к холоду", 41)]), { gone: [], came: [], moved: [{ text: "+41% к холоду", from: "20" }] });
  assert.equal(to([COLD, FIRE, LIFE]), undefined, "порядок строк не перемена");
});
test("все числа сменились разом: узнаём недавнюю вещь, а давнюю нет", () => {
  const now = thing({ mods: [mod("+# к здоровью", 61), mod("+#% к огню", 22), mod("+#% к холоду", 33)] });
  assert.equal(previous([rec(thing())], now, NOW).change.moved.length, 3);
  assert.equal(previous([rec(thing(), 3600e3)], now, NOW), null);
});
const white = (o) => thing({ rarity: "normal", name: "Кожаные перчатки", base: "", mods: [], ...o }), blue = (mods = [FIRE], o) => thing({ rarity: "magic", name: `${mods.length > 1 ? "Прочные " : ""}Кожаные перчатки огня`, base: "", mods, ...o });
test("магическая получила одно свойство или стала с ним редкой", () => {
  const magic = blue([LIFE, FIRE]);
  assert.ok(grown(magic, thing()));
  assert.ok(grown(blue(), magic));
  assert.ok(!grown(magic, thing({ mods: [LIFE, COLD, DEX] })), "прежнее свойство пропало: это другая вещь");
  assert.ok(!grown(magic, thing({ base: "Замшевые перчатки" })));
  assert.ok(!grown(magic, thing({ props: { ilvl: 71 } })));
  const six = thing({ mods: [FIRE, LIFE, COLD, DEX, mod("+# к силе", 5), mod("+# к мане", 30)] });
  assert.equal(previous([rec(blue(), 18e3)], six, NOW), null, "сразу шесть свойств: чужая редкая с тем же числом");
  assert.ok(!grown(blue([FIRE], { affixes: { prefix: 0, suffix: 1 } }), thing({ affixes: { prefix: 2, suffix: 1 } })), "игра сама назвала три места");
  assert.ok(previous([rec(magic)], thing(), NOW));
});
test("обычную ни с чем не сравниваем, магическую у торговца тоже, а своя выставленная узнаётся по имени", () => {
  const ask = { amount: 5, currency: "exalted" };
  assert.equal(previous([rec(white())], blue(), NOW), null);
  assert.equal(previous([rec(white({ sockets: 1 }))], white({ sockets: 2 }), NOW), null);
  assert.ok(previous([rec(blue())], blue([LIFE, FIRE]), NOW));
  assert.equal(previous([rec(blue())], blue([LIFE, FIRE]), NOW, ask), null);
  assert.ok(previous([rec(thing())], thing({ mods: [LIFE, FIRE, COLD, DEX] }), NOW, ask));
});
test("две одинаковые магические или уникальные с разными гнёздами и качеством не одна вещь", () => {
  const rune = mod("+#% к холоду", 14, { rune: true });
  for (const make of [blue, (mods, o) => thing({ rarity: "unique", name: "Хватка", mods, ...o })]) {
    const one = make([LIFE, FIRE], { sockets: 1 });
    assert.equal(previous([rec(one)], make([LIFE, FIRE], { sockets: 2 }), NOW), null);
    assert.equal(previous([rec(one)], make([LIFE, FIRE], { sockets: 1, props: { ilvl: 70, quality: 20 } }), NOW), null);
    assert.ok(previous([rec(one)], make([LIFE, FIRE, rune], { sockets: 1 }), NOW), "руна видна");
    assert.equal(previous([rec(one, 40 * 864e5)], make([LIFE, FIRE, rune], { sockets: 1 }), NOW), null, "давний взгляд");
  }
});
test("гнёзда со страницы сайта неизвестны, нулём их не считаем", () => {
  const page = { ...rec(thing({ sockets: 0 })), sheet: NOW }, got = thing({ sockets: 2 });
  assert.equal(previous([page], got, NOW), null);
  assert.deepEqual(previous([page], thing({ sockets: 2, mods: [LIFE, FIRE, COLD, DEX] }), NOW).change, { gone: [], came: ["+12 к ловкости"], moved: [] });
  assert.ok(previous([rec(thing({ sockets: 0 }))], got, NOW), "в игре строка гнёзд есть всегда");
});
test("руна, гнездо, качество и осквернение видны; два одинаковых свойства не путаются", () => {
  const rune = mod("+#% к холоду", 14, { rune: true });
  assert.deepEqual(diff(thing({ sockets: 1 }), thing({ sockets: 2, props: { ilvl: 70, quality: 20 }, corrupted: true, mods: [LIFE, FIRE, COLD, rune] })), { gone: [], came: ["+14% к холоду (руна)", "Осквернена, сферами больше не изменить"], moved: [{ text: "Качество 20%", from: "0" }, { text: "Гнёзд: 2", from: "1" }] });
  assert.deepEqual(diff(thing({ mods: [FIRE, FIRE] }), thing({ mods: [FIRE] })).gone, ["+30% к огню"]);
});
test("сравниваем с последним взглядом, а не с любым прежним, и не с записью старой версии", () => {
  const was = thing(), mid = thing({ mods: [LIFE, FIRE, COLD, DEX] });
  assert.equal(previous([rec(was, 9e5, 1), rec(mid, 1e3, 2)], thing({ mods: mid.mods }), NOW), null);
  assert.equal(previous([rec({ ...was, v: 2 })], mid, NOW), null);
});
test("ответ: лучше, хуже, нехватка характеристик и мана важнее процентов", () => {
  const W = { fire: 75, cold: 75, lightning: 75, chaos: 0, spirit: 100, mana: { seconds: 60 } }, p = { focus: "even", min: 2 }, e = (damage, life, more = {}) => ({ damage, life, speed: 0, broken: [], was: W, now: W, ...more });
  assert.equal(verdict(e(5, 0), p).label, "Стало лучше");
  assert.equal(verdict(e(0, -8), p).label, "Стало хуже");
  assert.equal(verdict(e(0.3, 0), p).label, "Для тебя почти то же");
  assert.deepEqual([verdict(e(20, 0, { broken: ["12 ловкости"] }), p).label, verdict(e(20, 0, { broken: ["12 ловкости"] }), p).why], ["Стало хуже", "не хватит 12 ловкости"]);
  const later = (damage, life) => ({ later: { damage, life, was: W, now: W } });
  assert.deepEqual([e(0, 0, later(0, 9)), e(0, 0, later(0, -9)), e(5, 0, later(5, 0)), e(0, 5, later(0, -9))].map((x) => verdict(x, p).label), ["Пригодится после кампании", "Станет хуже после кампании", "Стало лучше", "В чём-то лучше, в чём-то хуже"]);
  assert.match(verdict(e(20, 0, { now: { ...W, mana: { seconds: 9 } } }), p).why, /мана кончится за 9 с/);
  assert.match(verdict(e(5, 0), p, ["Непонятное свойство"]).why, /не посчитано: Непонятное/);
  assert.deepEqual([e(5, 0), e(0, 0)].map((x) => verdict(x, p, ["Непонятное"]).label), ["Скорее стало лучше", "Не могу сказать, лучше ли стало"]);
});
