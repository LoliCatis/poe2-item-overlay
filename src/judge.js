"use strict";
const TIERS = require("./data/tiers.json");
const { weightsFor } = require("./build");
const { russian } = require("./item");

const GRADES = ["trash", "mid", "good", "top"];
const STAT_LABEL = { top: "Отлично", good: "Хорошо", mid: "Так себе", trash: "Говно", unknown: "Не распознал" };
const ITEM_LABEL = { top: "Топ", good: "Хорошая вещь", mid: "Средняя вещь", trash: "Говно" };

const armourType = ({ armour, evasion, es }) =>
  [armour && "str", evasion && "dex", es && "int"].filter(Boolean).join("_") || "dex";

const slotKey = (item) => (TIERS.slots[item.slot] ? item.slot : `${item.slot}:${armourType(item.props)}`);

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

function gradeStat(weight, quality) {
  if (!weight || quality <= 0) return "trash";
  const raw = quality >= 0.8 ? 3 : quality >= 0.55 ? 2 : quality >= 0.35 ? 1 : 0;
  return GRADES[Math.min(raw, weight < 3 ? 1 : weight < 6 ? 2 : 3)];
}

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
const given = (sums, refs) => refs.reduce((n, ref) => n + (sums.get(ref)?.value || 0), 0);

// Балл вещи: набранные очки против трёх лучших префиксов и трёх суффиксов слота.
function rate(item, sums, profile) {
  const weights = weightsFor(item.slot, profile);
  const table = TIERS.slots[slotKey(item)] || {};
  let points = 0;
  const rows = [...sums.values()].map((s) => {
    const weight = weights[s.ref] || 0;
    const top = best(table, s.ref, profile.level);
    // Если тиров нет (стат основы или уникальный), судим только по важности.
    const quality = top ? Math.min(1, s.value / top.value) : s.value > 0 ? 0.6 : 0;
    points += weight * Math.max(0, quality);
    return { s, weight, top, quality, grade: gradeStat(weight, quality) };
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

// Та же вещь, только если совпали и статы, и их значения: её могли перековать после импорта.
function sameItem(a, b) {
  if (a.slot !== b.slot || a.name !== b.name) return false;
  const x = sumMods(a.mods), y = sumMods(b.mods);
  return x.size === y.size && [...x].every(([ref, s]) => y.has(ref) && Math.abs(s.value - y.get(ref).value) <= 0.5);
}

// Сравнение с надетым. Из колец берём то, которое слабее: менять будешь его.
function versus(item, sums, profile, worn) {
  const options = worn.filter((w) => w.slot === item.slot).map((w) => {
    const old = sumMods(w.mods);
    // Сопротивления персонажа уже включают надетую вещь, поэтому сначала снимаем её.
    const bare = { ...profile };
    for (const [key, [, ...refs]] of Object.entries(RESISTS)) bare[key] = profile[key] - given(old, refs);
    return { w, old, bare, before: rate(w, old, bare).score };
  }).sort((a, b) => a.before - b.before);
  if (!options.length) return null;
  const mine = worn.find((w) => sameItem(w, item));
  if (mine) return { same: true };
  const { w, old, bare, before } = options[0];
  const weights = weightsFor(item.slot, bare);
  const diff = new Map();
  for (const [ref, s] of sums) diff.set(ref, s.value - (old.get(ref)?.value || 0));
  const lost = [...old.values()].filter((s) => !sums.has(s.ref) && weights[s.ref])
    .sort((a, b) => weights[b.ref] - weights[a.ref]).map((s) => russian(s.ref, s.values));
  const resists = Object.entries(RESISTS).map(([key, [name, ...refs]]) => {
    const from = profile[key], to = Math.round(bare[key] + given(sums, refs));
    return { key, name, from, to };
  }).filter((r) => r.from !== r.to);
  return { name: w.name, unique: w.rarity === "unique", before, bare, diff, lost, resists, worn: w };
}

function judge(item, profile, worn = []) {
  if (!item) return { error: "Это не вещь" };
  if (!item.slot) return { error: "Такие вещи пока не оцениваю", name: item.name, base: item.itemClass };
  if (item.unidentified) return { error: "Сначала опознай вещь", name: item.name, base: item.base };

  const sums = sumMods(item.mods);
  const cmp = versus(item, sums, profile, worn);
  const r = rate(item, sums, cmp?.bare || profile);

  const stats = r.rows.map(({ s, weight, top, quality, grade }) => ({
    text: s.count > 1 ? russian(s.ref, s.values) : s.text,
    ref: s.ref, grade, label: STAT_LABEL[grade], weight,
    why: !weight ? "билду не нужен" : !top ? "полезен билду" : `${show(s.value)} из ${show(top.value)}`,
    hint: (s.count > 1 ? "в сумме " : "")
      + (cmp?.diff ? versusText(cmp.diff.get(s.ref), s.value) : top ? `${show(s.value)} из ${show(top.value)} возможных` : "полезно билду"),
    fill: top && weight ? Math.max(0, Math.round(quality * 100)) : 0,
  }));
  stats.sort((a, b) => GRADES.indexOf(b.grade) - GRADES.indexOf(a.grade) || b.weight - a.weight);
  for (const text of item.unknown) stats.push({ text, grade: "unknown", label: STAT_LABEL.unknown, why: "", hint: "", weight: 0, fill: 0 });

  const notes = [];
  const q = item.requires;
  const miss = [
    q.level > profile.level && `${q.level} уровень`,
    q.str > profile.str && `${q.str} силы`,
    q.dex > profile.dex && `${q.dex} ловкости`,
    q.int > profile.int && `${q.int} интеллекта`,
  ].filter(Boolean);
  const need = miss.length ? `Пока не наденешь, требуется ${miss.join(", ")}` : "";
  if (r.slow) notes.push("Нет скорости передвижения");

  let dpsText = "";
  const dps = bowDps(item);
  if (dps) {
    const old = cmp?.worn && bowDps(cmp.worn);
    if (!old) dpsText = `DPS ${dps}`;
  }

  const unique = item.rarity === "unique";
  if (unique) notes.push("Уникальная вещь: её особые свойства считай сам");
  let compare = null;
  if (cmp?.same) compare = { verdict: "same", text: "Это сейчас на тебе" };
  else if (cmp && (unique || cmp.unique)) compare = { verdict: "same", text: `Надето: ${cmp.name}`, lost: cmp.lost, resists: cmp.resists };
  else if (cmp) {
    const d = r.score - cmp.before;
    compare = {
      verdict: d >= 3 ? "better" : d <= -3 ? "worse" : "same",
      text: `${d >= 8 ? "Лучше надетой" : d >= 3 ? "Немного лучше надетой" : d <= -8 ? "Хуже надетой" : d <= -3 ? "Немного хуже надетой" : "Примерно как надетая"}: ${r.score} против ${cmp.before}`,
      name: cmp.name, lost: cmp.lost, resists: cmp.resists,
    };
    // У лука главное урон, поэтому при известном DPS сравниваем по нему.
    const mine = dps && bowDps(cmp.worn);
    if (mine) {
      const gain = dps / mine - 1;
      compare.verdict = gain >= 0.03 ? "better" : gain <= -0.03 ? "worse" : "same";
      compare.text = `${gain >= 0.03 ? "Лучше надетого" : gain <= -0.03 ? "Хуже надетого" : "Примерно как надетый"}: DPS ${dps} против ${mine}`;
    } else if (dps) {
      compare.unsure = "сначала нажми клавишу на своём луке, чтобы сравнить DPS";
      compare.verdict = "same";
      compare.text = `По статам ${r.score} против ${cmp.before}`;
    }
  }
  return {
    name: item.name, base: item.base, slot: item.slot, rarity: item.rarity, dps: dpsText, dpsValue: dps, need, notes, stats, compare,
    score: unique ? null : r.score,
    grade: unique ? "unknown" : r.grade,
    label: unique ? "Уникальная" : ITEM_LABEL[r.grade],
  };
}

const bowDps = (item) => {
  const p = item.props;
  return item.slot === "bow" && p.aps ? Math.round(((p.phys || 0) + (p.ele || 0)) * p.aps) : 0;
};
// diff равен самому значению, если на надетой вещи такого стата нет.
function versusText(diff, value) {
  if (Math.abs(diff) < 0.05) return "столько же, как у надетой";
  if (diff === value) return "на надетой такого нет";
  return `на ${show(Math.abs(diff))} ${diff > 0 ? "больше" : "меньше"}, чем у надетой`;
}

// Надетые вещи для окна персонажа, слабые сверху.
function inspect(worn, profile) {
  return worn.map((w) => {
    const r = judge(w, profile);
    return {
      place: w.place, slot: w.slot, name: w.name, base: w.base, score: r.score, grade: r.grade, label: r.label,
      stats: (r.stats || []).map((s) => {
        const sum = s.ref && sumMods(w.mods).get(s.ref);
        return { ...s, text: sum && !/[а-я]/i.test(s.text) ? russian(s.ref, sum.values) : s.text };
      }),
    };
  }).sort((a, b) => (a.score ?? 101) - (b.score ?? 101));
}

module.exports = { judge, inspect, resistsOf, sameItem, gradeStat, best };
