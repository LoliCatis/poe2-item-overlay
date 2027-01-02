"use strict";
// Что искать на каждое место: обязательное, желательное и чего не потерять, со столбцом «сейчас» и «ищем».
// Обязательное это ровно те условия, которые поставит поиск (asks из trade.js), своих здесь не придумываем.
const { has, found, ATTRS } = require("./trade");
const { bowDps } = require("./judge");
const { gain, leadRefs } = require("./aims");
const { COMFORT } = require("./build");

// Свойство одним-двумя словами.
const WORDS = [[/^ev$/, "уклонение вещи"], [/^dps$/, "урон в секунду"], [/^charms$|Charm Slot/, "места под обереги"], [/Mana per enemy/, "мана за убийство"], [/Life per enemy killed/, "здоровье за убийство"], [/Life Regeneration/, "восстановление здоровья"],
  [/maximum Life/, "здоровье"], [/maximum Mana/, "мана"], [/Mana Regeneration/, "восстановление маны"], [/all Elemental Resist/, "все стихии"], [/Fire Resistance/, "огонь"], [/Cold Resistance/, "холод"], [/Lightning Resistance/, "молния"], [/Chaos Resistance/, "хаос"], [/Spirit/, "дух"], [/Movement Speed/, "бег"], [/all Projectile Skills/, "уровень снарядов"], [/Level of all/, "уровень умений"], [/Attack Speed/, "скорость атаки"], [/Deflection/, "отклонение"],
  [/Armour and Evasion/, "броня и уклонение"], [/^#% increased Evasion/, "прирост уклонения"], [/Evasion/, "уклонение"], [/Armour/, "броня"], [/^#% increased Energy Shield/, "прирост энергощита"], [/Energy Shield/, "энергощит"], [/Critical.*(Damage|Multiplier)/, "сила крита"], [/Critical/, "шанс крита"], [/Accuracy/, "меткость"], [/Rarity/, "редкость"], [/Strength/, "сила"], [/Dexterity/, "ловкость"], [/Intelligence/, "интеллект"], [/additional (Arrow|Projectile)/, "лишняя стрела"], [/Projectile Speed/, "скорость снарядов"], [/Pierce/, "пронзание"],
  [/Bow Skills/, "урон умений лука"], [/Elemental Damage with Attacks/, "урон стихиями"], [/Lightning damage/i, "урон молнией"], [/Cold damage/i, "урон холодом"], [/Fire damage/i, "урон огнём"], [/^#% increased Physical/, "прирост физ. урона"], [/Physical/, "физический урон"], [/Damage|damage/, "урон"]];
const brief = (ref) => WORDS.find(([re]) => re.test(ref))?.[1] || "";
const unitOf = (ref) => (/#%/.test(ref) ? "%" : "");
const MOST = 5, LOCKS = 4, TIGHT = 60;
// Что даёт само свойство, отдельно от остальных: урон, живучесть и итог по цели. at: за сколько единиц это посчитано.
const tenth = (n) => Math.round((n || 0) * 10) / 10;
const givesOf = (e, aim) => (e && !e.error && aim ? { at: e.at, damage: tenth(e.damage), life: tenth(e.life), sum: tenth(gain(e, aim)) } : null);
const SPECIAL = new Set(["ev", "dps", "charms"]);
const REGEN = "#% increased Mana Regeneration Rate";

function nowOf(item, ref, runes = false) {
  if (!item) return null;
  const p = item.props || {};
  if (ref === "ev") return p.evasion || 0;
  if (ref === "dps") return p.aps ? bowDps(item) : null;
  if (ref === "charms") return has(item, "Has # Charm Slot") + has(item, "# Charm Slot");
  const both = ref === "#% increased Evasion Rating" ? has(item, "#% increased Armour and Evasion", runes) : 0; // на смешанной основе та же строка зовётся иначе
  return Math.round((has(item, ref, runes || ref === "# to Spirit") + both) * 10) / 10;
}
// Закреплённое свойство держим на уровне гайда, а если гайд о нём молчит, то не хуже надетого.
function locksOf(ids = [], { slot, item, gear = null, worth = {} }) {
  return Object.fromEntries(ids.map((ref) => {
    if (SPECIAL.has(ref)) return [ref, 1];
    const goal = gear?.[slot]?.find(([r]) => r === ref)?.[1] ?? 0, own = nowOf(item, ref) || 0, at = worth[ref]?.at || 0, tries = [goal, own, at].filter((v) => v > 0);
    // Надетое складывает основу и свойство, и такого числа одним свойством не бывает. Тогда держим то, которое показано в «Ищем».
    return [ref, tries.find((v) => item && found(item, ref, v)) ?? tries[0] ?? 1];
  }).filter(([ref, v]) => SPECIAL.has(ref) || (item && found(item, ref, v))));
}
const cleanLocks = (raw, places) => Object.fromEntries(Object.entries(raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}).filter(([p, l]) => places.includes(p) && Array.isArray(l)).map(([p, l]) => [p, [...new Set(l.filter((x) => typeof x === "string" && x.length <= 100 && brief(x)))].slice(0, LOCKS)]).filter(([, l]) => l.length));

// r: строка рейтинга (exact.room), search: ответ trade.searchFor, gear: вещи гайда или null, guideFirst: игрок идёт по гайду.
// blind: id свойств, которые цель ценит, а движок в урон не переводит. needs, attrs: характеристики персонажа и сколько их просят вещи.
function wantsOf({ slot, item, r, search, aim = null, gear = null, guideFirst = false, blind = [], locks = {}, needs = {}, attrs = {}, seconds = null }) {
  const used = new Set(), row = (ref, goal, from) => {
    if (used.has(ref) || !brief(ref)) return null;
    used.add(ref);
    const now = nowOf(item, ref, from === "worn"), g = goal == null ? null : Math.round(goal * 10) / 10;
    return { id: ref, name: brief(ref), now, goal: g, unit: unitOf(ref), ok: now != null && (g == null ? now > 0 : now >= g), pinned: ref in locks, lock: SPECIAL.has(ref) || (!!item && found(item, ref, g ?? now ?? 1)), from, gives: givesOf(r?.worth?.[ref], aim) };
  };
  const rows = (list) => list.map((x) => row(...x)).filter(Boolean);
  const must = rows((search?.asks || []).map((a) => [a.ref, a.min, a.ref in locks ? "pin" : a.ref === search.wish ? "wish" : a.ref === "dps" || a.ref === "ev" ? "calc" : gear ? "guide" : "worn"]));
  const guide = (gear?.[slot] || []).map(([ref, v]) => [ref, v, "guide"]), best = (r?.made || []).map((m) => [m.ref, m.at, "calc"]);
  const lack = Object.entries(search?.lack || {}).filter(([, v]) => v > 0 && ["ring", "amulet", "belt"].includes(slot)).map(([a, v]) => [ATTRS[a], Math.ceil(v), "need"]).filter(([ref, v]) => r?.worth?.[ref] && found(item, ref, Math.min(v, 1)));
  const dry = seconds != null && seconds < TIGHT && ["ring", "amulet"].includes(slot) ? [[REGEN, 30, "need"]] : [];
  const wish = [...(aim ? leadRefs(aim) : []), ...COMFORT.filter((c) => blind.includes(c.id)).flatMap((c) => c.refs)].filter((ref) => item && found(item, ref, 1)).map((ref) => [ref, guide.find((g) => g[0] === ref)?.[1] ?? null, "aim"]);
  const want = rows(guideFirst ? [...guide, ...lack, ...dry, ...best] : [...best, ...wish, ...lack, ...dry, ...guide]).slice(0, MOST + (gear ? 1 : 0));
  // Что уйдёт вместе с надетым и чего не видно в уроне и живучести. Уже названное выше не повторяем.
  const shown = new Set([...must, ...want].map((x) => x.id)), keep = [];
  const hold = (ref, text) => { const now = nowOf(item, ref); if (now > 0 && !shown.has(ref)) { shown.add(ref); keep.push({ id: ref, name: text || brief(ref), now, goal: null, unit: unitOf(ref), ok: true, pinned: ref in locks, lock: found(item, ref, now), from: "worn" }); } };
  if (item) {
    if (shown.has("charms")) shown.add("Has # Charm Slot");
    for (const c of COMFORT) for (const ref of c.refs) hold(ref);
    hold("# to Spirit");
    for (const [a, ref] of Object.entries(ATTRS)) if ((attrs[a] ?? Infinity) - has(item, ref, true) < (needs[a] || 0)) hold(ref);
    // Строка без числа это особое свойство основы или уникальной вещи: замену ему не найти.
    for (const m of item.mods || []) if (m.ref && !m.ref.includes("#") && m.text) keep.push({ id: null, name: m.text.slice(0, 90), now: null, goal: null, unit: "", ok: true, pinned: false, lock: false, from: "worn" });
  }
  return { must, want, keep };
}
// Чего гайд хочет от этого места и сколько есть на надетом. Берём из самого гайда, а не из строк окна: булавка и «Хочу больше» строки переставляют, а вещь та же.
// Лук гайд просит любой самый сильный, поэтому у него мерим урон в секунду, а не отдельные свойства.
function guideRows(slot, item, { gear = {}, spirit = 0, charms = 0, dps = 0 }) {
  const asks = slot === "bow" ? [["dps", dps]] : [...(gear[slot] || []), ...(slot === "amulet" ? [["# to Spirit", spirit]] : slot === "belt" ? [["charms", charms]] : [])];
  return asks.filter(([, goal]) => goal > 0).map(([ref, goal]) => ({ id: ref, name: brief(ref), now: nowOf(item, ref) || 0, goal })).map((x) => ({ ...x, done: Math.max(0, Math.min(1, x.now / x.goal)) }));
}
// Какую долю вещи гайда закрывает надетое: среднее по его свойствам, сверх цели не засчитываем.
const guideShare = (rows) => (rows.length ? rows.reduce((n, x) => n + x.done, 0) / rows.length : null);
module.exports = { nowOf, unitOf, guideRows, guideShare, brief, wantsOf, locksOf, cleanLocks };
