"use strict";
const TIERS = require("./data/tiers.json");
const { russianBase } = require("./english");
const { weightsFor, measured, realGain, ready, COMFORT } = require("./build");
const { russian, jewelBase } = require("./item");
const { isFlask, judgeFlask } = require("./flasks");
const { isMartial, shares } = require("./places");

const GRADES = ["trash", "mid", "good", "top"];
const STAT_LABEL = { top: "Отлично", good: "Хорошо", mid: "Так себе", trash: "Говно", unknown: "Не распознал" };
// Польза свойства билду отдельно от того, насколько удачно оно выпало.
const usefulness = (weight) => (weight >= 6 ? "важно" : weight >= 3 ? "полезно" : weight > 0 ? "мелочь" : "не нужно");
const ITEM_LABEL = { top: "Топ", good: "Хорошая вещь", mid: "Средняя вещь", trash: "Говно" };

const armourType = ({ armour, evasion, es }) =>
  [armour && "str", evasion && "dex", es && "int"].filter(Boolean).join("_") || "dex";

const slotKey = (item) => (item.slot === "jewel" ? `jewel:${jewelBase(item.base || item.name)}` : TIERS.slots[item.slot] ? item.slot : `${item.slot}:${armourType(item.props)}`);

// Лучшее значение стата на такой вещи среди тиров, открытых к уровню персонажа.
function best(table, ref, level) {
  let group = table[ref], index = 0;
  if (!group) {
    const key = Object.keys(table).find((k) => k.split(" + ").includes(ref));
    if (!key) return null;
    group = table[key];
    index = key.split(" + ").indexOf(ref);
  }
  const open = group.tiers.filter((t) => t[0] <= level);
  const from = open.length ? open : group.tiers.slice(0, 1);
  return { value: Math.max(...from.map((t) => Math.max(...t[1][index]))), type: group.type };
}

// Выпало слабо, но урон или живучесть прибавляет заметно: говном это не назовём.
const atLeast = (grade, gain) => GRADES[Math.max(GRADES.indexOf(grade), gain >= 6 ? 2 : gain >= 2 ? 1 : 0)];
function gradeStat(weight, quality) {
  if (!weight || quality <= 0) return "trash";
  const raw = quality >= 0.8 ? 3 : quality >= 0.55 ? 2 : quality >= 0.35 ? 1 : 0;
  return GRADES[Math.min(raw, weight < 3 ? 1 : weight < 6 ? 2 : 3)];
}

// Особое свойство не выпадает на обычных вещах: его не вернуть другой находкой.
const COMMON_REFS = new Set(Object.entries(TIERS.slots).filter(([slot]) => !slot.startsWith("jewel")).flatMap(([, t]) => Object.keys(t).flatMap((k) => k.split(" + "))));
const special = (w, sums) => (w.rarity !== "unique" ? [] : [...sumMods(w.mods).values()].filter((s) => !COMMON_REFS.has(s.ref) && !sums.has(s.ref)))
  .map((s) => russian(s.ref, s.values));

const show = (n) => String(Math.round(n * 10) / 10).replace(".", ",");

// Одинаковые статы складываем: важно, сколько вещь даёт всего.
function sumMods(mods) {
  const sums = new Map();
  for (const mod of mods) {
    const s = sums.get(mod.ref);
    if (!s) { sums.set(mod.ref, { ...mod, values: [...(mod.values || [mod.value])], count: 1 }); continue; }
    s.value += mod.value;
    s.values = s.values.map((v, i) => v + (mod.values?.[i] ?? 0));
    s.count++;
  }
  return sums;
}

const RESIST_CAP = 75;
const RESISTS = {
  fire: ["огонь", "#% to Fire Resistance", "#% to Fire and Cold Resistances", "#% to Fire and Lightning Resistances", "#% to all Elemental Resistances"],
  cold: ["холод", "#% to Cold Resistance", "#% to Fire and Cold Resistances", "#% to Cold and Lightning Resistances", "#% to all Elemental Resistances"],
  lightning: ["молния", "#% to Lightning Resistance", "#% to Fire and Lightning Resistances", "#% to Cold and Lightning Resistances", "#% to all Elemental Resistances"],
  chaos: ["хаос", "#% to Chaos Resistance"],
};
function resistsOf(item) {
  const sums = sumMods(item.mods);
  return Object.fromEntries(Object.entries(RESISTS).map(([key, [, ...refs]]) => [key, given(sums, refs)]));
}
const ATTRIBUTES = {
  str: ["# to Strength", "# to all Attributes", "# to Strength and Dexterity", "# to Strength and Intelligence"],
  dex: ["# to Dexterity", "# to all Attributes", "# to Strength and Dexterity", "# to Dexterity and Intelligence"],
  int: ["# to Intelligence", "# to all Attributes", "# to Strength and Intelligence", "# to Dexterity and Intelligence"],
};
// Что вещь даёт персонажу: сопротивления и характеристики.
function givesOf(item) {
  const sums = sumMods(item.mods);
  return { ...resistsOf(item), ...Object.fromEntries(Object.entries(ATTRIBUTES).map(([key, refs]) => [key, given(sums, refs)])) };
}
const given = (sums, refs) => refs.reduce((n, ref) => n + (sums.get(ref)?.value || 0), 0);

// Балл вещи: набранные очки против трёх лучших префиксов и трёх суффиксов слота.
function rate(item, sums, profile) {
  const weights = weightsFor(item.slot, profile);
  const table = TIERS.slots[slotKey(item)] || {};
  let points = 0;
  const rows = [...sums.values()].map((s) => {
    const weight = weights[s.ref] || 0;
    const top = best(table, s.ref, profile.unsure ? 100 : profile.level);
    // Если тиров нет (стат основы или уникальный), судим только по важности.
    const quality = top ? Math.min(1, s.value / top.value) : s.value > 0 ? 0.6 : 0;
    points += weight * Math.max(0, quality);
    const blind = !measured(profile, weights, s.ref);
    return { s, weight, top, quality, blind, grade: blind ? "unknown" : atLeast(gradeStat(weight, quality), realGain(item.slot, s.ref, s.value, profile)) };
  });
  const pick = (type) => Object.keys(table)
    .filter((k) => !k.includes(" + ") && table[k].type === type)
    .map((k) => weights[k] || 0).sort((a, b) => b - a).slice(0, 3).reduce((a, b) => a + b, 0);
  const ideal = pick("prefix") + pick("suffix");
  const score = ideal ? Math.min(100, Math.round((points / ideal) * 100)) : 0;
  let grade = score >= 58 ? "top" : score >= 40 ? "good" : score >= 25 ? "mid" : "trash";
  const slow = item.slot === "boots" && !sums.has("#% increased Movement Speed");
  if (slow && GRADES.indexOf(grade) > 1) grade = "mid";
  return { rows, score, grade, slow };
}

const CYRILLIC = /[а-я]/i;
// PoB называет похищение маны иначе, а бонус руны для других классов игра в тексте вещи не повторяет.
const SAME_REF = { "Leeches #% of Physical Damage as Mana": "Leech #% of Physical Attack Damage as Mana", "Leeches #% of Physical Damage as Life": "Leech #% of Physical Attack Damage as Life" };
// Свойства прочитанной вещи не меняются, а сверяем её сотни раз на каждую перерисовку окна, поэтому суммы помним.
const kept = (count) => { const known = new WeakMap(); return (mods) => { let x = known.get(mods); if (!x) known.set(mods, x = count(mods)); return x; }; };
const plain = kept((mods) => sumMods(mods.filter((m) => !m.ref.startsWith("Bonded:")).map((m) => (SAME_REF[m.ref] ? { ...m, ref: SAME_REF[m.ref] } : m))));
const runesOf = kept((mods) => plain(mods.filter((m) => m.rune)));
// Отметку рун хранят записи с третьей версии и вещи из файла Path of Building. Где она есть у обеих, руны сверяем без допуска:
// новая руна меняет вещь, и пропустить её значит советовать другую в занятое гнездо.
const knowsRunes = (x) => (x.v >= 3 || Array.isArray(x.runes)) && !x.runeUnknown;
function sameRunes(a, b) {
  if (!knowsRunes(a) || !knowsRunes(b)) return true;
  const x = runesOf(a.mods), y = runesOf(b.mods);
  return x.size === y.size && [...x].every(([ref, s]) => y.has(ref) && Math.abs(s.value - y.get(ref).value) <= 0.5);
}
// Та же вещь, только если совпали и статы, и их значения: её могли перековать после импорта.
function sameItem(a, b) {
  if (a.slot !== b.slot) return false;
  const nameA = a.pobName || a.name, nameB = b.pobName || b.name;
  // В билде имена английские, в игре русские: одну вещь узнаём по свойствам. Разные имена на одном языке это разные вещи, свойства не сверяем.
  if (nameA !== nameB && (a.rarity !== b.rarity || CYRILLIC.test(nameA) === CYRILLIC.test(nameB))) return false;
  if (!sameRunes(a, b)) return false;
  const x = plain(a.mods), y = plain(b.mods);
  if (nameA !== nameB) {
    const both = [...x].filter(([ref]) => y.has(ref));
    const extra = x.size + y.size - 2 * both.length;
    return both.length >= Math.min(2, x.size) && both.length > 0 && extra <= (both.length >= 6 ? 3 : both.length >= 4 ? 2 : both.length >= 3 ? 1 : 0)
      && both.every(([ref, s]) => Math.abs(s.value - y.get(ref).value) <= 0.5);
  }
  return x.size === y.size && [...x].every(([ref, s]) => y.has(ref) && Math.abs(s.value - y.get(ref).value) <= 0.5);
}

// Персонаж без этой вещи: её сопротивления и характеристики уже не считаются.
function without(sums, profile) {
  const bare = { ...profile };
  for (const [key, [, ...refs]] of Object.entries(RESISTS)) bare[key] = profile[key] - given(sums, refs);
  for (const [key, refs] of Object.entries(ATTRIBUTES)) bare[key] = profile[key] - given(sums, refs);
  return bare;
}

// Сравнение с каждой надетой вещью этого слота. Первой идёт та, которую выгоднее сменить.
function versus(item, sums, profile, worn) {
  const unique = (x) => x.rarity === "unique";
  return shares(item, worn).map((w) => {
    const old = sumMods(w.mods);
    // Сопротивления персонажа уже включают надетую вещь, поэтому сначала снимаем её.
    const bare = without(old, profile);
    const weights = weightsFor(item.slot, bare);
    const now = rate(item, sums, bare), before = rate(w, old, bare).score;
    const diff = new Map();
    for (const [ref, s] of sums) diff.set(ref, s.value - (old.get(ref)?.value || 0));
    const lost = [...old.values()].filter((s) => !sums.has(s.ref) && weights[s.ref])
      .sort((x, y) => weights[y.ref] - weights[x.ref]).map((s) => russian(s.ref, s.values));
    const resists = Object.entries(RESISTS).map(([key, [name, ...refs]]) => {
      // Выше 75% игра не даёт, лишнее не показываем как прибавку.
      const from = Math.min(RESIST_CAP, profile[key]), to = Math.min(RESIST_CAP, Math.round(bare[key] + given(sums, refs)));
      return { key, name, from, to };
    }).filter((r) => r.from !== r.to);
    return { worn: w, bare, now, before, gain: now.score - before, diff, view: { name: w.name, place: w.place, comfort: COMFORT.map(({ id, refs }) => ({ id, from: given(old, refs), to: given(sums, refs) })).filter((x) => x.from || x.to), lost, special: special(w, sums), resists, ...words(item, w, now.score, before, unique(item) || unique(w)) } };
  }).sort((x, y) => (unique(x.worn) - unique(y.worn)) || y.gain - x.gain || x.before - y.before);
}
function words(item, w, score, before, unique) {
  if (unique) return { verdict: "same", text: `Надето: ${w.name}` };
  const dps = bowDps(item), mine = dps && bowDps(w);
  // У оружия, которое бьёт само, главное урон, поэтому при известном DPS сравниваем по нему.
  if (mine) {
    const gain = dps / mine - 1;
    return { verdict: gain >= 0.03 ? "better" : gain <= -0.03 ? "worse" : "same",
      text: `${gain >= 0.03 ? "Лучше надетого" : gain <= -0.03 ? "Хуже надетого" : "Примерно как надетое"}: урон в секунду ${dps} против ${mine}` };
  }
  if (dps && isMartial(w.slot)) return { verdict: "same", text: `По статам ${score} против ${before}`, unsure: "наведи на своё оружие и нажми F5, тогда сравню урон" };
  const d = score - before;
  return { verdict: d >= 3 ? "better" : d <= -3 ? "worse" : "same",
    text: `${d >= 8 ? "Лучше надетой" : d >= 3 ? "Немного лучше надетой" : d <= -8 ? "Хуже надетой" : d <= -3 ? "Немного хуже надетой" : "Примерно как надетая"}: ${score} против ${before}` };
}

function judge(item, profile, worn = []) {
  if (!item) return { error: "Это не вещь" };
  if (!item.slot) return { error: "Такие вещи пока не оцениваю", name: item.name, base: item.itemClass };
  if (item.unidentified) return { error: "Сначала опознай вещь", name: item.name, base: item.base };

  const sums = sumMods(item.mods);
  const mine = worn.some((w) => sameItem(w, item));
  // Весов для самоцветов нет, их судит только движок, см. jewel.js.
  if (item.slot === "jewel") {
    return { name: item.name, base: item.base, slot: "jewel", rarity: item.rarity, dps: "", dpsValue: 0, need: "", score: null, grade: "unknown", label: "Самоцвет", compare: mine ? { verdict: "same", text: "Это сейчас на тебе" } : null,
      notes: item.rarity === "unique" ? ["Уникальный самоцвет: особые свойства могли посчитаться не полностью"] : [],
      stats: [...item.mods, ...item.unknown.map((text) => ({ text }))].map((m) => ({ text: m.text, ref: m.ref, grade: "unknown", label: m.ref ? "" : STAT_LABEL.unknown, weight: 0 })) };
  }
  if (isFlask(item.slot)) return judgeFlask(item, profile, worn, mine);
  const options = mine ? [] : versus(item, sums, profile, worn);
  const cmp = options[0];
  const r = cmp?.now || rate(item, sums, mine ? without(sums, profile) : profile);

  const stats = r.rows.map(({ s, weight, top, quality, grade, blind }) => ({
    text: s.count > 1 ? russian(s.ref, s.values) : s.text,
    ref: s.ref, grade, label: blind ? "Не посчитал" : weight ? STAT_LABEL[grade] : ready(profile.target) ? "Не нужно" : "Не влияет", weight,
    // Три отдельные оценки: как выпало, нужно ли билду, что меняется против надетой.
    quality: top ? GRADES[quality >= 0.8 ? 3 : quality >= 0.55 ? 2 : quality >= 0.35 ? 1 : 0] : null,
    tier: s.count === 1 && s.tier || null, use: usefulness(weight) + (grade === "trash" && weight >= 3 ? ", но слабо" : ""), range: top ? `${show(s.value)} из ${show(top.value)}` : "",
    delta: cmp ? Math.round(cmp.diff.get(s.ref) * 10) / 10 : null, deltaText: cmp ? signed(cmp.diff.get(s.ref)) : "",
  }));
  stats.sort((a, b) => GRADES.indexOf(b.grade) - GRADES.indexOf(a.grade) || b.weight - a.weight);
  for (const text of item.unknown) stats.push({ text, grade: "unknown", label: STAT_LABEL.unknown, weight: 0 });

  const notes = [];
  const q = item.requires;
  const have = cmp?.bare || profile;
  const short = (key, name) => !profile.unsure && q[key] > have[key] && `${q[key]} ${name}${q[key] > profile[key] ? "" : `, а без снятой вещи останется ${have[key]}`}`;
  const miss = [
    !profile.unsure && q.level > profile.level && `${q.level} уровень`,
    short("str", "силы"), short("dex", "ловкости"), short("int", "интеллекта"),
  ].filter(Boolean);
  const need = miss.length ? `Пока не наденешь, требуется ${miss.join(", ")}` : "";
  if (r.slow) notes.push("Нет скорости передвижения");

  const dps = bowDps(item);
  const dpsText = dps && !(cmp && bowDps(cmp.worn)) ? `урон в секунду ${dps}` : "";

  // Без гайда и без движка пользу части свойств никто не мерил: балл вышел бы заниженным, поэтому его нет.
  const known = profile.worth && (!profile.worth.partial || profile.worth[item.slot]);
  const blind = !known && r.rows.some((x) => x.blind) && !(dps && cmp && bowDps(cmp.worn));
  const unique = item.rarity === "unique";
  if (unique) notes.push("Уникальная вещь: её особые свойства могли посчитаться не полностью");
  let compare = null;
  if (mine) compare = { verdict: "same", text: "Это сейчас на тебе" };
  // Второе кольцо показываем рядом: что будет, если сменить его.
  else if (cmp) compare = { ...cmp.view, other: options[1]?.view || null };
  return {
    name: item.name, base: item.base, slot: item.slot, rarity: item.rarity, dps: dpsText, dpsValue: dps, need, early: !profile.unsure && q.level > profile.level, asks: asksOf(item, sums), notes, stats, compare,
    score: unique || blind ? null : r.score, blind,
    grade: unique || blind ? "unknown" : r.grade,
    label: unique ? "Уникальная" : blind ? "Не посчитал" : ITEM_LABEL[r.grade],
  };
}

// Сколько характеристик вещь требует и сколько даёт сама: надеть её надо раньше, чем она что-то даст.
const asksOf = (item, sums = sumMods(item.mods)) => Object.entries(ATTRIBUTES).filter(([key]) => item.requires[key]).map(([key, refs]) => ({ key, need: item.requires[key], own: given(sums, refs) }));
// Руна «Наследие Ливня перьев» ускоряет лук, но режет урон от атак. В строке урона на самой вещи игра этого не показывает.
const bowDps = (item) => {
  const p = item.props, less = item.mods.filter((m) => m.ref === "#% more Attack Damage").reduce((n, m) => n * (1 + m.value / 100), 1);
  return isMartial(item.slot) && p.aps ? Math.round(((p.phys || 0) + (p.ele || 0) + (p.chaos || 0)) * p.aps * less) : 0;
};
const signed = (n) => (Math.abs(n) < 0.05 ? "столько же" : `${n > 0 ? "+" : "−"}${show(Math.abs(n))} к надетой`);

// Надетые вещи для окна персонажа, слабые сверху.
function inspect(worn, profile) {
  return worn.map((w) => {
    // Надетую вещь судим так же, как новую: по тому, что она закрывает.
    const r = judge(w, profile, [w]);
    return {
      place: w.place, slot: w.slot, name: r.facts ? r.name : w.name, base: r.meters ? r.base : russianBase(w.base), score: r.score, grade: r.grade, label: r.label, rarity: w.rarity, item: w, facts: r.facts, meters: r.meters, next: r.next, short: r.short, icon: r.icon,
      stats: (r.stats || []).map((s) => {
        const sum = s.ref && sumMods(w.mods).get(s.ref);
        return { ...s, text: sum && !/[а-я]/i.test(s.text) ? russian(s.ref, sum.values) : s.text };
      }),
    };
  }).sort((a, b) => (a.score ?? 101) - (b.score ?? 101));
}

module.exports = { asksOf, slotKey, bowDps, judge, inspect, givesOf, sameItem, gradeStat, best, kept };
