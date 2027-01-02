"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { parseItem } = require("../src/item");
const { parsePobItem } = require("../src/pob");
const { measure, charmHint } = require("../src/flasks");
const { rank } = require("../src/seen");
const { judge } = require("../src/judge");
const wear = require("../src/wear");
const { DEFAULT_PROFILE } = require("../src/build");

const P = { ...DEFAULT_PROFILE, life: 1516, mana: 761, fire: 79, lightning: 81, cold: 27 };
const ru = (cls, name, ...mods) => parseItem(`Класс предмета: ${cls}\nРедкость: Волшебный\n${name}\n--------\nУровень предмета: 64\n--------\n${mods.join("\n")}`);
const life = (...mods) => ru("Флаконы жизни", "Обильный Возвышенный флакон жизни", ...mods);
const at = (item, place) => ({ ...item, place });
const advice = (item, worn, full = true) => rank([{ id: 1, item }], P, worn, full)[0];

test("числа флакона сходятся с Path of Building, текст игры главнее", () => {
  const pob = parsePobItem("Rarity: MAGIC\nFermented Ultimate Mana Flask of the Apprentice\nImplicits: 0\n69% increased Mana Recovered\nRemoves 15% of Mana Recovered from Life when used\n17% reduced Charges per use");
  const m = measure(pob);
  assert.deepEqual([pob.slot, m.amount, m.seconds, m.use, m.max, m.times, m.price.n], ["mana_flask", 524, 3, 8, 75, 9, 79]);
  const game = parseItem("Класс предмета: Флаконы жизни\nРедкость: Обычный\nВозвышенный флакон жизни\n--------\nВосстанавливает 1 здоровья за 4 секунды\n--------\nУровень предмета: 64".replace(" 1 ", " 1310 "));
  assert.deepEqual([measure(game).amount, measure(game).seconds], [1310, 4]);
});
test("флакон лучше во всём, размен и хуже", () => {
  const old = at(life("20% увеличение объёма восстановления"), "Flask 1");
  assert.equal(advice(life("56% увеличение объёма восстановления"), [old]).advice.label, "Надень");
  assert.equal(advice(life("10% уменьшение объёма восстановления"), [old]).advice.label, "Хуже надетой");
  const swap = advice(life("50% увеличение количества получаемых зарядов"), [old]).advice;
  assert.equal(swap.label, "Спорная замена");
  assert.match(swap.why, /лучше: зарядов на раз −33%; хуже: за один раз −17%/);
});
const charm = (name, when, ...more) => ru("Обереги", name, `Используется, когда вы получаете ${when}`, ...more);
const ruby = () => at(charm("Оберег с рубином", "урон от огня от удара"), "Charm 2"), topaz = () => at(charm("Оберег с топазом", "урон от молнии от удара", "Дарует заряд ярости при использовании"), "Charm 1");
const sapphire = () => charm("Оберег с сапфиром", "урон от холода от удара");
test("оберег на закрытую стихию назван лишним, слабую стихию советуем закрыть вместо него", () => {
  assert.ok(judge(ruby(), P, [ruby()]).facts.some((t) => /лишнее: огонь/.test(t)));
  assert.match(charmHint([ruby(), topaz()], P).text, /сапфиром.*холод 27 → 52%.*вместо «Оберег с рубином»/);
  assert.equal(charmHint([ruby(), at(sapphire(), "Charm 3")], P), null);
  const r = advice(sapphire(), [topaz(), ruby()]);
  assert.deepEqual([r.advice.label, r.compare.place], ["Вероятно лучше", "Charm 2"]);
  assert.deepEqual(r.compare.special, []);
  // Если лишний оберег даёт ещё что-то, это уже размен.
  assert.equal(advice(sapphire(), [topaz()], { unread: ["Charm 2", "Charm 3"] }).advice.label, "Спорная замена");
  assert.equal(advice(charm("Рубцующий оберег", "x"), [ruby(), topaz()]).advice.label, "Норм");
});
test("F5 кладёт оберег на место того, который советовала карточка, движок его не получает", () => {
  const worn = [topaz(), ruby(), at(charm("Тающий оберег", "заморозку"), "Charm 3")];
  assert.equal(wear.mark({}, sapphire(), worn, P).place, "Charm 2");
});
