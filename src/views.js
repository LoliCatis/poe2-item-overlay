"use strict";
// Одно место с трёх сторон: надетая вещь, образец гайда и лучшая возможная. Строки у всех одни и те же и в одном порядке.
// «Идеальная» собрана по правилам игры: свойства своей основы, ступени по уровню, не больше трёх префиксов и трёх суффиксов. Это не товар с рынка, и цены у неё нет.
const TIERS = require("./data/tiers.json");
const { slotKey } = require("./judge");
const { has } = require("./trade");
const { terms, resolve } = require("./aims");
const { brief } = require("./wants");
const { plural } = require("./words");

const SIDE = 3, PARTS = 4, BEAT = 4;
const tenth = (n) => Math.round(n * 10) / 10;
// Лучшая ступень, которую вещь может нести на этом уровне, и её среднее число: край выпадает совсем редко.
function bestTier(group, level) {
  const open = group.tiers.filter((t) => t[0] <= level), t = open.at(-1);
  return t ? { level: t[0], at: t[1].map(([a, b]) => tenth((a + b) / 2)) } : null;
}
// worth: { ref: { g, at } } польза свойства по цели. must: что обязано быть, [[ref, сколько]].
function idealOf({ slot, item, level, worth = {}, must = [], vest = false }) {
  const table = item && TIERS.slots[vest && slot === "body_armour" ? "body_armour:dex" : slotKey(item)];
  if (!table) return null;
  const all = Object.entries(table).map(([key, group]) => {
    const refs = key.split(" + "), t = bestTier(group, level);
    if (!t) return null;
    const need = must.some(([ref, v]) => refs.includes(ref) && t.at[refs.indexOf(ref)] > 0 && v > 0), g = refs.reduce((n, ref, i) => n + (worth[ref]?.at > 0 ? (worth[ref].g / worth[ref].at) * t.at[i] : 0), 0);
    return { type: group.type, refs, at: t.at, level: t.level, need, g };
  }).filter((x) => x && (x.need || x.g > 0.1));
  const pick = (type) => all.filter((x) => x.type === type).sort((a, b) => b.need - a.need || b.g - a.g).slice(0, SIDE), took = [...pick("prefix"), ...pick("suffix")];
  if (!took.length) return null;
  const values = {};
  for (const x of took) x.refs.forEach((ref, i) => { values[ref] = tenth((values[ref] || 0) + x.at[i]); });
  return { values, prefixes: took.filter((x) => x.type === "prefix").length, suffixes: took.filter((x) => x.type === "suffix").length, level: Math.max(...took.map((x) => x.level)) };
}
// Строка без числа у этой стороны: none. low: меньше, чем ищем.
const stateOf = (v, goal) => (!(v > 0) ? "none" : goal == null || v >= goal ? "ok" : "low");
function partsOf({ r, shop, req, set, aim }) {
  if (set?.guide) {
    const rows = [...req.must, ...req.want].filter((x) => x.from === "guide" && x.goal > 0);
    return rows.map((x) => ({ name: x.name, v: (1 - Math.max(0, Math.min(1, (x.now || 0) / x.goal))) * 100 / rows.length }));
  }
  if (set && shop?.parts) return shop.parts.map((x) => ({ name: x.ref ? brief(x.ref) : "потеряешь с надетой", v: x.v }));
  if (!r) return [];
  const { w } = resolve(aim), tough = ["life", "hits", "pool", "resist"].some((k) => w[k] > 0), names = [...(["damage", "boss"].some((k) => w[k] > 0) ? ["урон"] : []), ...(tough ? ["защита"] : []), ...[["run", "бег"], ["arrows", "снаряды"], ["loot", "редкость находок"], ["mana", "запас маны"]].filter(([k]) => w[k] > 0).map(([, n]) => n)];
  return terms(r, aim).map((t, i) => ({ name: names[i], v: t.v * t.w }));
}
// Не больше четырёх слагаемых, сумма сходится: мелкое складываем в «прочее».
function short(parts) {
  const list = parts.filter((x) => Math.abs(x.v) >= 0.05).sort((a, b) => Math.abs(b.v) - Math.abs(a.v)), rest = list.length > PARTS ? list.slice(PARTS - 1) : [];
  return [...(rest.length ? list.slice(0, PARTS - 1) : list), ...(rest.length ? [{ name: "прочее", v: rest.reduce((n, x) => n + x.v, 0) }] : [])].map((x) => ({ name: x.name, v: tenth(x.v), unit: "" }));
}
// gear: вещи гайда или null, level: какой уровень вещи игроку годится, strong: наш пример слабее надетого, offers: вещи торговцев с ценой в экзальтах [{ id, name, item, cost, gain }].
function viewsOf({ slot, item, r, shop, req, set = null, aim, gear = null, title = "", level, strong = false, limit = null, offers = [] }) {
  const rows = [...req.must.map((x) => ({ ...x, must: true })), ...req.want], guide = Object.fromEntries(gear?.[slot] || []);
  const worth = shop?.worth || {}, ideal = idealOf({ slot, item, level, worth, vest: !!set, must: req.must.filter((x) => x.id.includes("#")).map((x) => [x.id, x.goal]) });
  const base = (x, v) => ({ id: x.id, name: x.name, v, unit: x.unit, must: !!x.must, gives: x.gives, state: stateOf(v, x.goal) });
  const side = (name, note, of) => ({ title: name, note, rows: rows.map((x) => base(x, of(x))) });
  const views = {
    mine: item ? side(item.name, "", (x) => x.now) : null,
    guide: gear?.[slot]?.length ? side(title, "", (x) => guide[x.id] ?? null) : null,
    ideal: ideal ? side("Возможная", `${plural(ideal.prefixes, "префикс", "префикса", "префиксов")} и ${plural(ideal.suffixes, "суффикс", "суффикса", "суффиксов")}, ступени до ${level} уровня, средние числа. Это расчёт, а не товар: есть ли такая на рынке и почём, не знаем.${rows.some((x) => ["dps", "ev"].includes(x.id)) ? " Урон в секунду и уклонение самой вещи тут не считаем." : ""}`, (x) => ideal.values[x.id] ?? (x.id === "charms" ? has(item, "Has # Charm Slot") || null : null)) : null,
  };
  const aimed = rows.filter((x) => x.goal != null), near = offers.filter((o) => Number.isFinite(o.cost) && (limit == null || o.cost <= limit) && o.gain > 0).sort((a, b) => b.gain - a.gain)[0];
  // Вещь, которая не хуже надетой по каждому полезному свойству и лучше хоть по одному, точно её обойдёт.
  const beat = strong && item ? rows.filter((x) => x.now > 0).slice(0, BEAT).map((x) => ({ id: x.id, name: x.name, goal: x.now, unit: x.unit })) : [];
  return { views, parts: short(partsOf({ r, shop, req, set, aim })), closed: { done: aimed.filter((x) => x.ok).map((x) => x.name), left: aimed.filter((x) => !x.ok).map((x) => x.name) },
    beat: beat.length ? beat : null, reach: near ? { id: near.id, name: near.name, cost: near.cost, sure: true, gain: tenth(near.gain), rows: rows.map((x) => base(x, x.id.includes("#") ? has(near.item, x.id) : null)) } : null, sure: false };
}
module.exports = { viewsOf, idealOf };
