"use strict";
const TIERS = require("./data/tiers.json");
const { weightsFor } = require("./build");

const GRADES = ["trash", "mid", "good", "top"];
const STAT_LABEL = { top: "Отлично", good: "Хорошо", mid: "Так себе", trash: "Говно", unknown: "Не распознал" };
const ITEM_LABEL = { top: "Топ, надевай", good: "Хорошая вещь", mid: "Средняя вещь", trash: "Говно" };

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

function judge(item, profile) {
  if (!item) return { error: "Это не вещь" };
  if (!item.slot) return { error: "Такие вещи пока не оцениваю", name: item.name, base: item.itemClass };
  if (item.unidentified) return { error: "Сначала опознай вещь", name: item.name, base: item.base };

  const weights = weightsFor(item.slot, profile);
  const table = TIERS.slots[slotKey(item)] || {};

  // Одинаковые статы складываем: важно, сколько вещь даёт всего.
  const sums = new Map();
  for (const mod of item.mods) {
    const s = sums.get(mod.ref);
    if (s) { s.value += mod.value; s.count++; }
    else sums.set(mod.ref, { ...mod, count: 1 });
  }

  let points = 0;
  const stats = [...sums.values()].map((s) => {
    const weight = weights[s.ref] || 0;
    const top = best(table, s.ref, profile.level);
    // Если тиров нет (стат основы или уникальный), судим только по важности.
    const quality = top ? Math.min(1, s.value / top.value) : s.value > 0 ? 0.6 : 0;
    points += weight * Math.max(0, quality);
    const grade = gradeStat(weight, quality);
    let why;
    if (!weight) why = "билду не нужен";
    else if (!top) why = "полезен билду";
    else why = `${show(s.value)} из ${show(top.value)}`;
    return {
      text: s.count > 1 ? `${s.text} (всего ${show(s.value)})` : s.text,
      ref: s.ref, grade, label: STAT_LABEL[grade], why, weight,
      fill: top && weight ? Math.max(0, Math.round(quality * 100)) : 0,
    };
  });
  stats.sort((a, b) => GRADES.indexOf(b.grade) - GRADES.indexOf(a.grade) || b.weight - a.weight);
  for (const text of item.unknown) stats.push({ text, grade: "unknown", label: STAT_LABEL.unknown, why: "", weight: 0, fill: 0 });

  // Идеал: три самых важных префикса и три суффикса для этого слота.
  const pick = (type) => Object.keys(table)
    .filter((k) => !k.includes(" + ") && table[k].type === type)
    .map((k) => weights[k] || 0).sort((a, b) => b - a).slice(0, 3).reduce((a, b) => a + b, 0);
  const ideal = pick("prefix") + pick("suffix");
  const score = ideal ? Math.min(100, Math.round((points / ideal) * 100)) : 0;
  let grade = score >= 58 ? "top" : score >= 40 ? "good" : score >= 25 ? "mid" : "trash";

  const notes = [];
  const r = item.requires;
  const miss = [
    r.level > profile.level && `${r.level} уровень`,
    r.str > profile.str && `${r.str} силы`,
    r.dex > profile.dex && `${r.dex} ловкости`,
    r.int > profile.int && `${r.int} интеллекта`,
  ].filter(Boolean);
  if (miss.length) notes.push(`Пока не наденешь. Требуется: ${miss.join(", ")}`);
  if (item.slot === "boots" && !sums.has("#% increased Movement Speed")) {
    notes.push("Нет скорости передвижения");
    if (GRADES.indexOf(grade) > 1) grade = "mid";
  }

  const facts = [];
  const p = item.props;
  if (item.slot === "bow" && p.aps) {
    facts.push(`DPS ${Math.round(((p.phys || 0) + (p.ele || 0)) * p.aps)}`);
    notes.push("Оценка по статам. DPS сравни со своим луком");
  }
  if (p.evasion) facts.push(`Уклонение ${p.evasion}`);
  if (p.ilvl) facts.push(`Уровень вещи ${p.ilvl}`);

  const unique = item.rarity === "unique";
  if (unique) notes.push("Уникальная вещь: её особые свойства считай сам");
  return {
    name: item.name, base: item.base, rarity: item.rarity, facts, notes, stats,
    score: unique ? null : score,
    grade: unique ? "unknown" : grade,
    label: unique ? "Уникальная" : ITEM_LABEL[grade],
  };
}

module.exports = { judge, gradeStat, best };
