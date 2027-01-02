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
const { plural: count } = require("./words");
const craft = require("./craft");

const ORB = { augment: "Сфера усиления", regal: "Сфера царей", exalt: "Сфера возвышения" };
const QUALITY = { bow: "Точильный камень", body_armour: "Деталь доспеха", helmet: "Деталь доспеха", gloves: "Деталь доспеха", boots: "Деталь доспеха" };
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
  const packed = item.rarity === "rare" && item.slot !== "jewel" && !free.prefix && !free.suffix;
  const orb = item.rarity === "magic" ? (prefix + suffix < 2 ? "augment" : "regal") : free.prefix + free.suffix ? "exalt" : null;
  // Волшебной вещи сфера усиления даёт только недостающую половину.
  const open = (type) => packed || (orb === "augment" ? item.affixes[type] === 0 : free[type] > 0);
  const have = new Set(item.mods.map((m) => m.ref)), weights = weightsFor(item.slot, profile), level = item.props.ilvl || 1;
  const adds = [];
  let possible = 0;
  for (const [key, group] of Object.entries(orb || packed ? TIERS.slots[slotKey(item)] || {} : {})) {
    const refs = key.split(" + "), tier = group.tiers.filter((t) => t[0] <= level).pop();
    if (!open(group.type) || !tier || refs.some((r) => have.has(r))) continue;
    possible++;
    // Весов для самоцветов нет, поэтому примеряем всё подряд.
    if (item.slot !== "jewel" && !refs.some((r) => weights[r] > 0)) continue;
    adds.push({ type: group.type, tiers: group.tiers.filter((t) => t[0] <= level), weight: Math.max(...refs.map((r) => weights[r] || 0)), mods: refs.map((ref, i) => {
      const v = Math.max(...tier[1][i]), count = (ref.match(/#/g) || []).length;
      return { ref, value: v, values: Array(count).fill(v) };
    }) });
  }
  return { quality, free, kind: orb || (packed ? "chaos" : null), orb: orb && ORB[orb], adds: adds.sort((a, b) => b.weight - a.weight), possible, ...craft.tries(item, { packed, have, weights }) };
}
// Варианты вещи для движка: какая есть, с полным качеством и с каждым полезным свойством.
function variants(item, o) {
  const now = toEnglish(item);
  if (!now) return null;
  const extra = !o || o.stop ? [] : [...(o.quality ? [{ ...now, quality: FULL_QUALITY }] : []), ...o.adds.map((a) => ({ ...now, mods: [...now.mods, ...a.mods.map(lines)] })),
    ...(o.sure || []).map((a) => ({ ...now, mods: [...now.mods, ...a.mods.map(lines)] })), ...(o.strip || []).map((s) => ({ ...now, mods: now.mods.filter((m, k) => !s.at.includes(k)) }))];
  // У самоцвета ещё проверяем, что он теряет без каждого свойства.
  const parts = item.slot === "jewel" ? item.mods.map((_, i) => ({ ...now, mods: now.mods.filter((m, k) => k !== i) })) : [];
  return extra.length || parts.length ? [now, ...parts, ...extra] : null;
}

const text = (a) => a.mods.map((m) => russian(m.ref, m.values)).join(" и ");
const sign = (n) => `${n > 0 ? "+" : "−"}${Math.abs(Math.round(n))}%`;
const say = (e) => [Math.abs(e.damage) >= 1 && `урон ${sign(e.damage)}`, Math.abs(e.life) >= 1 && `живучесть ${sign(e.life)}`].filter(Boolean).join(", ");

// По чему видно, что ответы движка относятся к этому же списку вариантов.
const print = (o) => (o && !o.stop ? JSON.stringify([!!o.quality, o.adds.map((a) => a.mods.map((m) => [m.ref, m.value])), (o.sure || []).map((a) => a.en), (o.strip || []).map((s) => s.at)]) : "");
// results: { self: вещь против надетой, list: [каждый вариант против самой вещи] } или null, если точного расчёта нет.
// others: что ещё есть на это место: { name, mine, cost, e } против надетого. По ним видно, не проще ли взять готовое.
function potential(item, r, profile, results, others = []) {
  const o = options(item, profile);
  if (!o || (item.slot === "jewel" && !results && !o.stop)) return null;
  const stop = (why, steps = [], lead = "") => ({ label: "Не трать сферы", tone: "trash", why, steps, best: [], lead });
  if (o.stop) return { label: o.stop, tone: "trash", why: o.why, steps: [], best: [] };
  const full = !o.orb && !o.blind && item.rarity !== "unique", focus = profile.focus, level = item.props.ilvl || 1;
  const q = o.quality && results ? results.list[0] : null, skip = o.quality ? 1 : 0, at = (i) => results?.list[skip + i];
  const good = (x) => x.e && !x.e.error && gain(x.e, focus) > 0, byGain = (a, b) => gain(b.e, focus) - gain(a.e, focus);
  const ranked = results ? o.adds.map((a, i) => ({ text: text(a), add: a, e: at(i) })).filter(good).sort(byGain) : [];
  const sure = results ? (o.sure || []).map((a, i) => ({ ...a, text: text(a), e: at(o.adds.length + i) })).filter((x) => good(x) && !x.e.broken?.length && gain(x.e, focus) >= SMALL).sort(byGain) : [];
  const strip = results ? (o.strip || []).map((x, i) => ({ ...x, e: at(o.adds.length + (o.sure || []).length + i) })).filter((x) => x.e && !x.e.error) : [];
  const top = ranked[0], best = ranked.slice(0, 3).map((x) => ({ text: x.text, gives: say(x.e) }));

  const steps = [];
  if (o.quality) steps.push({ name: `${o.quality}: качество до ${FULL_QUALITY}%`, gives: q ? say(q) || "почти ничего" : "", sure: true });
  const orb = o.orb && craft.pick(o.kind, level);
  if (o.orb) {
    const places = [o.free.prefix && count(o.free.prefix, "префикс", "префикса", "префиксов"), o.free.suffix && count(o.free.suffix, "суффикс", "суффикса", "суффиксов")].filter(Boolean).join(" и ");
    steps.push({ name: `${orb.ru}: добавит случайное свойство`, cost: orb.cost, gives: top ? `в лучшем случае ${say(top.e)}` : "", note: [`Свободно: ${places}. Билду полезны ${item.slot === "jewel" && results ? ranked.filter((x) => gain(x.e, focus) >= ANY).length : o.adds.length} из ${o.possible} возможных`,
      top && craft.spread(top.add, orb, russian), "Ничего не снимет, но неудачное свойство займёт место"].filter(Boolean).join(". ") });
    // Сущность ставит известное свойство. Сфера царей за похожую цену даёт случайное.
    if (item.rarity === "magic" && sure[0]) steps.push({ name: `${sure[0].ru}: точно даст ${sure[0].text}`, cost: craft.costOf(sure[0].en), gives: say(sure[0].e), note: "Вещь станет редкой, ничего не снимет", firm: true });
    if (item.rarity === "magic" && item.slot !== "jewel") steps.push({ name: "Дальше сферы возвышения на свободные места", cost: craft.pick("exalt", level).cost, gives: "", note: "По одной, и только пока вещь лучше надетой" });
  }
  // Все места заняты: новая сфера обязательно что-то снимет. Сначала считаем, сколько свойств не жалко.
  if (full && !o.quality && strip.length) {
    const found = craft.replace(strip, ranked, sure, { focus, gain, level });
    if (!found) return r.grade === "top" ? { label: "Уже топ", tone: "top", why: "все места заняты, улучшать нечего", steps, best: [] } : stop("мест нет, а сфера чаще снимет нужное, чем найдёт лучше");
    if (results.self && hopeless(results.self, found.e, focus, profile.min)) return stop("даже после удачной сферы хуже надетой");
    return ready({ label: found.sure ? "Можно улучшить" : "Можно рискнуть", tone: found.sure ? "good" : "mid", why: `${found.ru}${found.cost ? `, ${found.cost}` : ""}: ${found.why}`, steps: [{ name: found.name, cost: found.cost, gives: found.best, note: found.worst }], best: found.sure ? [] : best }, results.self, found.e, others, focus);
  }
  if (!steps.length) {
    if (o.blind) return null; // старая запись или простой текст: мест не сосчитать
    if (item.rarity === "unique") return null;
    return r.grade === "top" ? { label: "Уже топ", tone: "top", why: "все места заняты, улучшать нечего", steps, best: [] } : stop("мест нет, новая сфера может испортить хорошее");
  }
  const firm = item.rarity === "magic" ? sure[0] : null, lucky = sum(q, top && firm ? [top, firm].sort(byGain)[0].e : top?.e || firm?.e);
  if (results) {
    if ((q ? Math.max(0, gain(q, focus)) : 0) + Math.max(0, gain(lucky, focus) - (q ? gain(q, focus) : 0)) < SMALL) return r.grade === "top" && full ? { label: "Уже топ", tone: "top", why: "улучшение почти ничего не даст", steps: [], best: [] } : stop("даже удачное улучшение почти ничего не даст");
    // Складываем лучший случай с тем, насколько вещь сейчас хуже надетой.
    if (results.self && hopeless(results.self, lucky, focus, profile.min)) return stop("даже после удачной сферы хуже надетой");
  } else if (!["good", "top"].includes(r.grade) && r.compare?.verdict !== "better" && item.rarity !== "unique") return stop("свойства слабоваты, сферой такую вещь не вытянуть");
  // На карточку идёт верный шаг, если он заметен, иначе удачный случай. Пока у волшебной пусто место, сначала дешёвая сфера усиления.
  const first = (q && gain(q, focus) >= SMALL && steps[0]) || (o.kind === "regal" && steps.find((s) => s.firm)) || steps.find((s) => !s.sure) || steps[0], name = first.sure || first.firm ? first.name : orb.ru;
  return ready({ label: "Можно улучшить", tone: "good", why: `${name}${first.cost ? `, ${first.cost}` : ""}${first.gives ? `: ${first.gives}` : first.sure ? "" : ": свойство случайное"}`, steps, best }, results?.self, lucky, others, focus);
}
const sum = (...list) => list.filter(Boolean).reduce((a, e) => ({ damage: a.damage + (e.damage || 0), life: a.life + (e.life || 0) }), { damage: 0, life: 0 });
const hopeless = (self, e, focus, min) => ["worse", "breaks"].includes(weigh({ ...self, ...sum(self, e) }, focus, min));
// Есть вещь, которая и без сфер не хуже этой после удачи. Своя отменяет крафт, чужую предлагаем рядом с ценой.
function ready(p, self, lucky, others, focus) {
  if (!self) return p;
  const need = gain(sum(self, lucky), focus), fit = others.filter((x) => x.e && !x.e.broken?.length && gain(x.e, focus) >= Math.max(need, SMALL)), mine = fit.filter((x) => x.mine).sort(byBest(focus))[0];
  if (mine) return { ...p, label: "Не трать сферы", tone: "trash", why: `«${mine.name}» из твоих вещей уже не хуже, чем эта после удачной сферы`, steps: [], best: [] };
  const shop = fit.filter((x) => x.cost != null).sort((a, b) => a.cost - b.cost)[0];
  return shop ? { ...p, ready: `У торговца видел «${shop.name}» за ${craft.money(shop.cost)}: она и без удачи не хуже` } : p;
}
const byBest = (focus) => (a, b) => gain(b.e, focus) - gain(a.e, focus);
module.exports = { options, variants, potential, print };
