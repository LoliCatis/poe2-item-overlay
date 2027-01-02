"use strict";
// Стоит ли вкладываться в вещь. Правила крафта версии 1.0: у редкой до 3 префиксов и 3 суффиксов,
// у волшебной по одному, осквернённую не изменить. Что выпадет, случайно, а шансы игра не раскрывает,
// поэтому показываем лучший случай и сколько свойств вообще полезны.
const TIERS = require("./data/tiers.json");
const { slotKey } = require("./judge");
const { weightsFor } = require("./build");
const { toEnglish, lines } = require("./english");
const { gain, weigh } = require("./exact");
const { russian } = require("./item");
const { isFlask } = require("./flasks");
const { MARTIAL } = require("./places");
const { plural: count } = require("./words");

const ORB = { augment: "Сфера усиления", regal: "Сфера царей", exalt: "Сфера возвышения" };
const QUALITY = { ...Object.fromEntries(MARTIAL.map((s) => [s, "Точильный камень"])), shield: "Деталь доспеха", focus: "Деталь доспеха", body_armour: "Деталь доспеха", helmet: "Деталь доспеха", gloves: "Деталь доспеха", boots: "Деталь доспеха" };
const FULL_QUALITY = 20, SMALL = 2, ANY = 0.3;

// Что можно сделать с вещью и какие свойства могут выпасть.
function options(item, profile) {
  if (isFlask(item.slot)) return null;
  if (item.slot === "jewel" && !TIERS.slots[slotKey(item)]) return null;
  if (item.corrupted) return { stop: "Не меняется", why: "вещь осквернена" };
  if (item.rarity === "normal" || item.rarity === "other" || !item.slot || item.unidentified) return null;
  const quality = QUALITY[item.slot] && (item.props.quality || 0) < FULL_QUALITY ? QUALITY[item.slot] : null;
  if (item.rarity === "unique") return { quality, free: null, adds: [], possible: 0 };
  if (!item.affixes) return { quality, free: null, adds: [], possible: 0, blind: true };
  const { prefix, suffix } = item.affixes;
  const free = (({ prefix: p, suffix: s }, n) => ({ prefix: Math.max(0, n - p), suffix: Math.max(0, n - s) }))(item.affixes, item.slot === "jewel" ? 2 : 3);
  const orb = item.rarity === "magic" ? (prefix + suffix < 2 ? "augment" : "regal") : free.prefix + free.suffix ? "exalt" : null;
  // Волшебной вещи сфера усиления даёт только недостающую половину.
  const open = (type) => (orb === "augment" ? item.affixes[type] === 0 : free[type] > 0);
  const have = new Set(item.mods.map((m) => m.ref)), weights = weightsFor(item.slot, profile), level = item.props.ilvl || 1;
  const adds = [];
  let possible = 0;
  for (const [key, group] of Object.entries(orb ? TIERS.slots[slotKey(item)] || {} : {})) {
    const refs = key.split(" + "), tier = group.tiers.filter((t) => t[0] <= level).pop();
    if (!open(group.type) || !tier || refs.some((r) => have.has(r))) continue;
    possible++;
    // Весов для самоцветов нет, поэтому примеряем всё подряд.
    if (item.slot !== "jewel" && !refs.some((r) => weights[r] > 0)) continue;
    adds.push({ weight: Math.max(...refs.map((r) => weights[r] || 0)), mods: refs.map((ref, i) => {
      const v = Math.max(...tier[1][i]), count = (ref.match(/#/g) || []).length;
      return { ref, value: v, values: Array(count).fill(v) };
    }) });
  }
  return { quality, free, orb: orb && ORB[orb], adds: adds.sort((a, b) => b.weight - a.weight), possible };
}
// Варианты вещи для движка: какая есть, с полным качеством и с каждым полезным свойством.
function variants(item, o) {
  const now = toEnglish(item);
  if (!now) return null;
  const extra = !o || o.stop ? [] : [...(o.quality ? [{ ...now, quality: FULL_QUALITY }] : []), ...o.adds.map((a) => ({ ...now, mods: [...now.mods, ...a.mods.map(lines)] }))];
  // У самоцвета ещё проверяем, что он теряет без каждого свойства.
  const parts = item.slot === "jewel" ? item.mods.map((_, i) => ({ ...now, mods: now.mods.filter((m, k) => k !== i) })) : [];
  return extra.length || parts.length ? [now, ...parts, ...extra] : null;
}

const text = (a) => a.mods.map((m) => russian(m.ref, m.values)).join(" и ");
const sign = (n) => `${n > 0 ? "+" : "−"}${Math.abs(Math.round(n))}%`;
const say = (e) => [Math.abs(e.damage) >= 1 && `урон ${sign(e.damage)}`, Math.abs(e.life) >= 1 && `живучесть ${sign(e.life)}`].filter(Boolean).join(", ");

// По чему видно, что ответы движка относятся к этому же списку вариантов.
const print = (o) => (o && !o.stop ? JSON.stringify([!!o.quality, o.adds.map((a) => a.mods.map((m) => [m.ref, m.value]))]) : "");
// results: { self: вещь против надетой, list: [каждый вариант против самой вещи] } или null, если точного расчёта нет.
function potential(item, r, profile, results) {
  const o = options(item, profile);
  if (!o || (item.slot === "jewel" && !results && !o.stop)) return null;
  const stop = (why) => ({ label: "Не трать сферы", tone: "trash", why, steps: [], best: [] });
  if (o.stop) return { label: o.stop, tone: "trash", why: o.why, steps: [], best: [] };
  const full = !o.orb && !o.blind && item.rarity !== "unique", focus = profile.focus;
  const q = o.quality && results ? results.list[0] : null;
  const ranked = results ? o.adds.map((a, i) => ({ text: text(a), e: results.list[i + (o.quality ? 1 : 0)] })).filter((x) => x.e && !x.e.error && gain(x.e, focus) > 0).sort((a, b) => gain(b.e, focus) - gain(a.e, focus)) : [];
  const top = ranked[0];

  const steps = [];
  if (o.quality) steps.push({ name: `${o.quality}: качество до ${FULL_QUALITY}%`, gives: q ? say(q) || "почти ничего" : "", sure: true });
  if (o.orb) {
    const places = [o.free.prefix && count(o.free.prefix, "префикс", "префикса", "префиксов"), o.free.suffix && count(o.free.suffix, "суффикс", "суффикса", "суффиксов")].filter(Boolean).join(" и ");
    steps.push({ name: `${o.orb}: добавит случайное свойство`, gives: top ? `в лучшем случае ${say(top.e)}` : "", note: `Свободно: ${places}. Билду полезны ${item.slot === "jewel" && results ? ranked.filter((x) => gain(x.e, focus) >= ANY).length : o.adds.length} из ${o.possible} возможных` });
  }
  if (!steps.length) {
    if (o.blind) return null; // старая запись или простой текст: мест не сосчитать
    if (item.rarity === "unique") return null;
    return r.grade === "top" ? { label: "Уже топ", tone: "top", why: "все места заняты, улучшать нечего", steps, best: [] } : stop("мест нет, новая сфера может испортить хорошее");
  }
  if (results) {
    const best = (q ? Math.max(0, gain(q, focus)) : 0) + (top ? gain(top.e, focus) : 0);
    if (best < SMALL) return r.grade === "top" && full ? { label: "Уже топ", tone: "top", why: "улучшение почти ничего не даст", steps: [], best: [] } : stop("даже удачное улучшение почти ничего не даст");
    // Складываем лучший случай с тем, насколько вещь сейчас хуже надетой.
    if (results.self && ["worse", "breaks"].includes(weigh({ ...results.self, damage: results.self.damage + (q?.damage || 0) + (top?.e.damage || 0), life: results.self.life + (q?.life || 0) + (top?.e.life || 0) }, focus, profile.min))) return stop("даже после удачной сферы хуже надетой");
  } else if (!["good", "top"].includes(r.grade) && r.compare?.verdict !== "better" && item.rarity !== "unique") return stop("свойства слабоваты, сферой такую вещь не вытянуть");
  // На карточку идёт верный шаг, если он заметен, иначе удачный случай.
  const first = (q && gain(q, focus) >= SMALL && steps[0]) || steps.find((s) => !s.sure) || steps[0];
  return { label: "Можно улучшить", tone: "good", why: `${first.sure ? first.name : `${o.orb}`}${first.gives ? `, ${first.gives}` : first.sure ? "" : ", свойство случайное"}`, steps, best: ranked.slice(0, 3).map((x) => ({ text: x.text, gives: say(x.e) })) };
}
module.exports = { options, variants, potential, print };
