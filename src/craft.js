"use strict";
// Крафт по шагам: какую сферу взять, сколько она стоит, что точно даст и что может снять.
// Шансы свойств игра не раскрывает, в её файлах стоит только «бывает» и «не бывает». Поэтому процентов здесь нет: считаем случаи и называем лучший и худший.
const ESSENCES = require("./data/essences.json");
const { priceOf, rates, say } = require("./market");
const { plural } = require("./words");

// floor: ниже этого уровня свойств большая сфера не даёт. Числа из разборов обновлений 0.3 и 0.5, в игре 1.0 не сверены.
const ORBS = {
  augment: [["Orb of Augmentation", "Сфера усиления", 0], ["Greater Orb of Augmentation", "Большая сфера усиления", 44]],
  regal: [["Regal Orb", "Сфера царей", 0], ["Greater Regal Orb", "Большая сфера царей", 35]],
  exalt: [["Exalted Orb", "Сфера возвышения", 0], ["Greater Exalted Orb", "Большая сфера возвышения", 35]],
  chaos: [["Chaos Orb", "Сфера хаоса", 0], ["Greater Chaos Orb", "Большая сфера хаоса", 35]],
};
const CHEAP = 10; // экзальтов: за столько большую сферу советуем вместо обычной
const exalts = (en) => { const p = priceOf(en), r = rates(); return p && r?.exalted ? p.div * r.exalted : null; };
const costOf = (en) => { const p = priceOf(en); return p ? say(p.div, rates()) : ""; };
const money = (n) => (rates()?.exalted ? say(n / rates().exalted, rates()) : `${Math.round(n * 10) / 10} экз.`.replace(".", ","));
// Большая сфера отсекает слабые ступени. Берём её, если уровень предмета позволяет и она недорогая. Цены не знаем: обычная.
function pick(kind, level) {
  const [plain, big] = ORBS[kind], cost = exalts(big[0]), use = level >= big[2] && cost != null && cost <= CHEAP ? big : plain;
  return { en: use[0], ru: use[1], floor: use[2], cost: costOf(use[0]) };
}
// От какого числа до какого выпадет это свойство. Если все его ступени ниже порога, игра даёт верхнюю.
function spread(add, orb, russian) {
  const fit = add.tiers.filter((t) => t[0] >= orb.floor), low = (fit.length ? fit : add.tiers.slice(-1))[0], text = add.mods.map((m, i) => russian(m.ref, m.values.map(() => Math.min(...low[1][i])))).join(" и ");
  return orb.floor && fit.length ? `Если повезёт с самим свойством, будет не слабее, чем ${text}` : "";
}
// Что ещё примерить движку: сущности, у которых свойство известно заранее, и вещь без каждого её свойства.
function tries(item, { packed, have, weights }) {
  if (item.slot === "jewel" || !(item.rarity === "magic" || packed)) return {};
  const groups = new Map();
  item.mods.forEach((m, i) => { if (m.side) groups.set(m.of, { side: m.side, lock: !!m.lock || groups.get(m.of)?.lock, at: [...(groups.get(m.of)?.at || []), i], text: [groups.get(m.of)?.text, m.text].filter(Boolean).join(" и ") }); });
  // Не все свойства привязаны к местам (старая запись): что снимет сфера, не сосчитать.
  const whole = groups.size === item.affixes.prefix + item.affixes.suffix, crafted = item.mods.some((m) => m.crafted);
  // Изготовленное свойство на вещи бывает только одно.
  const sure = crafted || (packed && !whole) ? [] : (ESSENCES[item.slot] || []).filter(([, , grade, , list]) => grade === (packed ? "rare" : "magic") && !list.some(([ref]) => have.has(ref)) && (packed || list.some(([ref]) => weights[ref] > 0)))
    .map(([en, ru, , side, list]) => ({ en, ru, type: side, mods: list.map(([ref, values]) => ({ ref, values, value: values.length ? values.reduce((a, b) => a + b, 0) / values.length : 1 })) }));
  return { sure, strip: packed && whole ? [...groups.values()].filter((g) => !g.lock) : [] };
}
const sign = (n) => `${n > 0 ? "+" : "−"}${Math.abs(Math.round(n))}%`, both = (a, b) => ({ damage: (a?.damage || 0) + (b?.damage || 0), life: (a?.life || 0) + (b?.life || 0) });
const words = (e) => [Math.abs(e.damage) >= 1 && `урон ${sign(e.damage)}`, Math.abs(e.life) >= 1 && `живучесть ${sign(e.life)}`].filter(Boolean).join(", ") || "почти без изменений";
const LEAST = 2, WEAK = 0.5; // прибавка, ради которой стоит рисковать, и потеря, которой не жалко
// Полная редкая вещь. strip: чего стоит каждое свойство, adds: что могло бы выпасть, sure: сущности. null: менять невыгодно.
function replace(strip, adds, sure, { focus, gain, level }) {
  const value = (e) => gain(e, focus), cases = (n) => plural(n, "случае", "случаях", "случаях");
  const found = sure.map((s) => {
    // Новому свойству нужно место своей половины, значит и снимет оно одно из неё.
    const list = strip.filter((x) => x.side === s.type).map((x) => ({ x, e: both(s.e, x.e), bad: !!x.e.broken?.length })).sort((a, b) => a.bad - b.bad || value(b.e) - value(a.e));
    return { s, list, wins: list.filter((c) => !c.bad && value(c.e) >= 1).length, mean: list.length ? list.reduce((a, c) => a + value(c.e), 0) / list.length : 0 };
  }).filter((c) => c.list.length && c.wins * 3 >= c.list.length * 2 && c.mean >= LEAST).sort((a, b) => b.mean - a.mean)[0];
  if (found) {
    const { s, list, wins } = found, last = list.at(-1);
    return { sure: true, ru: s.ru, cost: costOf(s.en), e: list[0].e, why: `станет лучше в ${wins} ${cases(wins).split(" ")[1]} из ${list.length}`, name: `${s.ru}: точно даст ${s.text}`, best: `в лучшем случае ${words(list[0].e)}`,
      worst: `Снимет один ${s.type === "prefix" ? "префикс" : "суффикс"}, какой, случайно. В худшем случае уйдёт «${last.x.text}»: ${last.bad ? `не хватит ${last.x.e.broken.join(" и ")}` : words(last.e)}` };
  }
  const weak = strip.filter((x) => !x.e.broken?.length && value(x.e) > -WEAK), hit = weak.map((x) => ({ x, add: adds.find((a) => a.add.type === x.side) })).filter((c) => c.add).map((c) => ({ ...c, e: both(c.x.e, c.add.e) })).sort((a, b) => value(b.e) - value(a.e))[0];
  if (!hit || weak.length * 2 < strip.length || value(hit.e) < LEAST) return null;
  const orb = pick("chaos", level), worst = [...strip].sort((a, b) => !!b.e.broken?.length - !!a.e.broken?.length || value(a.e) - value(b.e))[0];
  return { sure: false, ru: orb.ru, cost: orb.cost, e: hit.e, why: `не жалко ${weak.length} из ${strip.length} свойств, но новое случайно`, name: `${orb.ru}: заменит одно случайное свойство другим случайным`, best: `в лучшем случае ${words(hit.e)}`,
    worst: `В худшем уйдёт «${worst.text}»: ${worst.e.broken?.length ? `не хватит ${worst.e.broken.join(" и ")}` : words(worst.e)}, а взамен ничего полезного` };
}
module.exports = { ORBS, pick, spread, tries, replace, costOf, money };
