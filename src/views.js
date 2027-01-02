"use strict";
// Одно место с трёх сторон: надетая вещь, образец гайда и лучшая возможная. Строки у всех одни и те же и в одном порядке.
// «Идеальная» собрана по правилам игры: свойства своей основы, ступени по уровню, не больше трёх префиксов и трёх суффиксов. Это не товар с рынка, и цены у неё нет.
const TIERS = require("./data/tiers.json");
const { slotKey } = require("./judge");
const { has } = require("./trade");
const { terms, resolve, gain } = require("./aims");
const { brief, nowOf, unitOf } = require("./wants");
const { VESTS } = require("./room");
const { plural } = require("./words");

const SIDE = 3, PARTS = 4, MOST_PARTS = 8;
const ELE = ["Fire", "Cold", "Lightning"].map((x) => `#% to ${x} Resistance`), STATS = ["Strength", "Dexterity", "Intelligence"].map((x) => `# to ${x}`), ALL_RES = "#% to all Elemental Resistances", ALL_ATTR = "# to all Attributes";
const wideOf = (ref) => (ELE.includes(ref) ? ALL_RES : STATS.includes(ref) ? ALL_ATTR : null);
const tenth = (n) => Math.round(n * 10) / 10;
// Ступень требует уровень предмета, а от игрока только 0,8 от него. В записях вещей это сошлось на всех ступенях, которые читаются однозначно.
const opens = (tier, level) => Math.floor(tier[0] * 0.8) <= level;
// Лучшая ступень, с которой вещь ещё можно надеть, и её среднее число: край выпадает совсем редко.
function bestTier(group, level) {
  const t = group.tiers.filter((x) => opens(x, level)).at(-1);
  return t ? { level: t[0], at: t[1].map(([a, b]) => tenth((a + b) / 2)) } : null;
}
// Уклонение той же основы с другими свойствами. Качество берём то же, руны не считаем. Новому набору нужна основа чистого уклонения, её считаем с качеством 20%.
const FLAT = "# to Evasion Rating", INC = "#% increased Evasion Rating", MORE = /^#% increased (Evasion Rating|Armour and Evasion|Evasion and Energy Shield|Armour, Evasion and Energy Shield)$/;
const evasionOn = (plain, q) => (values) => Math.round((plain + (values[FLAT] || 0)) * q * (1 + Object.entries(values).reduce((n, [ref, v]) => n + (MORE.test(ref) ? v : 0), 0) / 100));
function evasionOf(item) {
  const own = (runes) => item.mods.filter((m) => MORE.test(m.ref) && (runes || !m.rune)).reduce((n, m) => n + m.value, 0), q = 1 + (item.props?.quality || 0) / 100, was = item.props?.evasion || 0;
  const plain = was / q / (1 + own(true) / 100) - has(item, FLAT, true);
  return was > 0 && plain > 0 ? evasionOn(plain, q) : null;
}
// Редкость бывает и префиксом, и суффиксом: это два разных свойства, хотя строка одна. Группы тогда стоят парой: суффикс, префикс.
const familiesOf = (table) => Object.entries(table).flatMap(([k, g]) => (g.both ? Object.entries(g.both).map(([type, tiers]) => ({ k, type, tiers, groups: g.groups.filter((x) => /Prefix$/.test(x) === (type === "prefix")) })) : [{ k, ...g }]));
// Сколько свойства даёт вещь этого места по средним числам ступеней. Одной строкой, а если на надетом уже столько есть, то двумя разными.
function mostOf(key, ref, level, now = 0) {
  const best = {};
  for (const f of familiesOf(TIERS.slots[key] || {})) { const i = f.k.split(" + ").indexOf(ref), t = i >= 0 && bestTier(f, level); if (t) for (const g of f.groups) best[g] = Math.max(best[g] || 0, t.at[i]); }
  const all = Object.values(best).sort((a, b) => b - a), one = all[0] || 0;
  return tenth(one > now ? one : one + (all[1] || 0));
}
// worth: { ref: { g, at } } польза свойства по цели. must: что обязано быть, [[ref, сколько]].
function idealOf({ slot, item, level, worth = {}, must = [], vest = false }) {
  const key = item && slotKey(item), own = vest && slot === "body_armour" ? "body_armour:dex" : key, table = TIERS.slots[own];
  if (!table) return null;
  const coat = vest && slot === "body_armour" && VESTS.findLast(([l]) => l <= level), evasion = coat ? evasionOn(coat[2], 1.2) : own === key ? evasionOf(item) : null;
  // Прибавка и прирост уклонения перемножаются, поэтому ценим уклонение вещи целиком: сколько пользы в одной его единице.
  const unit = evasion && own.endsWith(":dex") ? [INC, FLAT].map((ref) => (worth[ref]?.at > 0 && worth[ref].g > 0 ? worth[ref].g / (evasion({ [ref]: worth[ref].at }) - evasion({})) : 0)).find((v) => v > 0 && Number.isFinite(v)) || 0 : 0;
  const per = (ref) => { if (unit && (ref === INC || ref === FLAT)) return 0; const one = (r) => (worth[r]?.at > 0 ? worth[r].g / worth[r].at : 0), parts = ref === ALL_RES ? ELE : ref === ALL_ATTR ? STATS : null; return one(ref) || (parts ? parts.reduce((n, r) => n + one(r), 0) : 0); };
  const all = familiesOf(table).map((f) => { const refs = f.k.split(" + "), t = bestTier(f, level); return t && { type: f.type, groups: f.groups, refs, at: t.at, level: t.level, g: refs.reduce((n, ref, i) => n + per(ref) * t.at[i], 0) }; }).filter(Boolean);
  const sum = (list) => { const v = {}; for (const x of list) x.refs.forEach((ref, i) => { v[ref] = tenth((v[ref] || 0) + x.at[i]); }); return v; };
  const read = (values, ref) => (ref === "ev" ? evasion?.(values) ?? null : ref.includes("#") ? tenth((values[ref] || 0) + (values[wideOf(ref)] || 0)) || null : null);
  const score = (list) => list.reduce((n, x) => n + x.g, 0) + (unit ? unit * (evasion(sum(list)) - evasion({})) : 0);
  // Двух свойств одной группы на вещи не бывает.
  const fits = (x, list) => !list.includes(x) && list.filter((t) => t.type === x.type).length < SIDE && !list.some((t) => t.groups.some((g) => x.groups.includes(g)));
  let took = [];
  // Сначала обязательное, пока не наберётся нужное число. Закрывает сразу несколько свойств: берём полезнейшее, иначе то, что даёт больше.
  for (const [ref, goal] of must) for (let now = read(sum(took), ref) || 0; now < goal;) {
    const adds = all.filter((x) => fits(x, took)).map((x) => ({ x, v: read(sum([...took, x]), ref) || 0 })).filter((a) => a.v > now), full = adds.filter((a) => a.v >= goal);
    const best = full.length ? full.sort((a, b) => score([...took, b.x]) - score([...took, a.x]))[0] : adds.sort((a, b) => b.v - a.v)[0];
    if (!best) break;
    took.push(best.x); now = best.v;
  }
  const met = (list) => { const v = sum(list); return must.map(([ref, goal]) => Math.min(goal, read(v, ref) || 0)); }, had = met(took), kept = (list) => met(list).every((v, i) => v >= had[i]);
  const best = (lists) => lists.map((list) => ({ list, v: score(list) })).sort((a, b) => b.v - a.v)[0];
  // Добираем полезнейшее, потом меняем по одному, пока становится лучше, а обязательное держится.
  for (let n = 0; n < 24; n++) {
    const now = score(took), grow = best(all.filter((x) => fits(x, took)).map((x) => [...took, x]));
    if (grow?.v > now + 0.1) { took = grow.list; continue; }
    const swap = best(took.flatMap((old) => { const rest = took.filter((x) => x !== old); return all.filter((x) => x !== old && fits(x, rest)).map((x) => [...rest, x]); }).filter(kept));
    if (!(swap?.v > now + 0.05)) break;
    took = swap.list;
  }
  if (!took.length) return null;
  const values = sum(took);
  return { values, score: score(took), read: (ref) => read(values, ref), took, prefixes: took.filter((x) => x.type === "prefix").length, suffixes: took.filter((x) => x.type === "suffix").length, level: Math.max(...took.map((x) => x.level)) };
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
  const { w } = resolve(aim), tough = ["life", "hits", "pool", "resist"].some((k) => w[k] > 0), names = [...(["damage", "boss"].some((k) => w[k] > 0) ? ["урон"] : []), ...(tough ? ["защита"] : []), ...[["run", "бег"], ["arrows", "снаряды"], ["loot", "редкость находок"], ["mana", "мана на бою"], ["flight", "скорость снарядов"]].filter(([k]) => w[k] > 0).map(([, n]) => n)];
  return terms(r, aim).map((t, i) => ({ name: names[i], v: t.v * t.w }));
}
// Сумма сходится: мелкое складываем в «прочее». Оно не больше названного, иначе называем ещё.
function short(parts) {
  const list = parts.filter((x) => Math.abs(x.v) >= 0.05).sort((a, b) => Math.abs(b.v) - Math.abs(a.v)), sum = (l) => l.reduce((n, x) => n + x.v, 0);
  let n = list.length > PARTS ? PARTS - 1 : list.length;
  while (n < Math.min(list.length, MOST_PARTS) && Math.abs(sum(list.slice(n))) > Math.abs(list[n - 1].v)) n++;
  return [...list.slice(0, n), ...(n < list.length ? [{ name: "прочее", v: sum(list.slice(n)) }] : [])].map((x) => ({ name: x.name, v: tenth(x.v), unit: "" }));
}
// Всё полезное на надетом: строки подбора и собственные свойства, которые что-то дают по цели. Чего движок не мерил, тоже называем.
function strongOf(item, rows, r, aim) {
  const out = rows.filter((x) => x.now > 0).map((x) => ({ id: x.id, name: x.name, goal: x.now, unit: x.unit })), shown = new Set(out.map((x) => x.id));
  for (const m of item.mods) {
    const e = r?.worth?.[m.ref], name = brief(m.ref);
    if (m.rune || !(m.value > 0) || !m.ref.includes("#") || shown.has(m.ref) || !name || (e && !e.error && !(gain(e, aim) > 0.1)) || (m.ref === ALL_RES && ELE.every((x) => shown.has(x)))) continue;
    shown.add(m.ref);
    out.push({ id: m.ref, name, goal: nowOf(item, m.ref), unit: unitOf(m.ref) });
  }
  return out;
}
// gear: вещи гайда или null, level: какой уровень вещи игроку годится, strong: наш пример слабее надетого, offers: вещи торговцев с ценой в экзальтах [{ id, name, item, cost, gain }].
function viewsOf({ slot, item, r, shop, req, set = null, aim, gear = null, title = "", level, strong = false, limit = null, offers = [] }) {
  const rows = [...req.must.map((x) => ({ ...x, must: true })), ...req.want], guide = Object.fromEntries(gear?.[slot] || []);
  const worth = shop?.worth || {}, ideal = idealOf({ slot, item, level, worth, vest: !!set, must: req.must.filter((x) => x.goal > 0).map((x) => [x.id, x.goal]) });
  const base = (x, v) => ({ id: x.id, name: x.name, v, unit: x.unit, must: !!x.must, gives: x.gives, state: stateOf(v, x.goal) });
  const side = (name, note, of) => ({ title: name, note, rows: rows.map((x) => base(x, of(x))) });
  const views = {
    mine: item ? side(item.name, "", (x) => x.now) : null,
    guide: gear?.[slot]?.length ? side(title, "", (x) => guide[x.id] ?? null) : null,
    ideal: ideal ? side("Возможная", `${plural(ideal.prefixes, "префикс", "префикса", "префиксов")} и ${plural(ideal.suffixes, "суффикс", "суффикса", "суффиксов")}, ступени до ${ideal.level} уровня предмета, надеть можно с ${level}, средние числа. Это расчёт, а не товар: есть ли такая на рынке и почём, не знаем.${rows.some((x) => x.id === "dps") ? " Урон в секунду тут не считаем." : ""}`, (x) => ideal.read(x.id) ?? (x.id === "charms" ? has(item, "Has # Charm Slot") || null : null)) : null,
  };
  const aimed = rows.filter((x) => x.goal != null), near = offers.filter((o) => Number.isFinite(o.cost) && (limit == null || o.cost <= limit) && o.gain > 0).sort((a, b) => b.gain - a.gain)[0];
  const beat = strong && item ? strongOf(item, rows, r, aim) : [];
  return { views, parts: short(partsOf({ r, shop, req, set, aim })), closed: { done: aimed.filter((x) => x.ok).map((x) => x.name), left: aimed.filter((x) => !x.ok).map((x) => x.name) },
    beat: beat.length ? beat : null, reach: near ? { id: near.id, name: near.name, cost: near.cost, sure: true, gain: tenth(near.gain), rows: rows.map((x) => base(x, x.id.includes("#") ? has(near.item, x.id) : null)) } : null, sure: false };
}
module.exports = { viewsOf, idealOf, mostOf };
