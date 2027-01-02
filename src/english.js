"use strict";
// Переводит разобранную вещь на английский в том виде, который понимает Path of Building.
const LINES = require("./data/lines.json");
const NAMES = require("./data/names.json");
const { jewelBase, JEWEL_RU, RADIAL } = require("./item");
const LONGEST = Object.keys(NAMES).sort((a, b) => b.length - a.length);

// Английские строки стата: прямые и с обратным знаком («increased» и «reduced»).
const EN = new Map();
for (const [text, [ref, sign]] of Object.entries(LINES.en)) {
  const e = EN.get(ref) || { plus: [], minus: [] };
  (sign ? e.minus : e.plus).push(text);
  EN.set(ref, e);
}
const { MARTIAL } = require("./places");
const QUALITY = new Set([...MARTIAL, "wand", "staff", "sceptre", "focus", "shield", "body_armour", "helmet", "gloves", "boots"]);
const RARITY = { normal: "Normal", magic: "Magic", rare: "Rare", unique: "Unique" };

function lines(mod) {
  const wide = RADIAL.find(([en]) => mod.ref.startsWith(en) && EN.has(mod.ref.slice(en.length)));
  if (wide) return lines({ ...mod, ref: mod.ref.slice(wide[0].length) }).map((l) => wide[0] + l);
  const values = mod.values || [mod.value];
  const turned = values.length > 0 && values[0] !== 0 && Math.sign(mod.value) !== Math.sign(values[0]);
  const e = EN.get(mod.ref) || { plus: [], minus: [] };
  const list = turned ? e.minus : [mod.ref, ...e.plus.filter((t) => t !== mod.ref.toLowerCase())];
  // «…found in Map» относится к картам, на вещи та же строка короче.
  list.sort((a, b) => / in map$/i.test(a) - / in map$/i.test(b));
  // «+100% Surpassing chance…»: часть свойств PoB узнаёт только со знаком, поэтому даём и такой вариант.
  const all = list.map((t) => {
    let i = 0;
    return t.replace(/([+-]?)#/g, (_, sign) => `${!sign && i === 0 && /^#%? to /.test(t) && values[0] > 0 ? "+" : sign}${values[i++] ?? 0}`);
  });
  // Где у числа стоит плюс, словарь не помнит, а PoB без него строку не узнаёт: пробуем и с ним, и без него у каждого числа.
  const signs = (t) => [...t.matchAll(/(?<![\w.+-])\d/g)].slice(0, 4).map((m) => `${t.slice(0, m.index)}+${t.slice(m.index)}`);
  return [...new Set([...all, ...all.flatMap(signs), ...all.map((t) => t.replace(/^\+/, ""))])];
}
// Русское имя основы для вещей из импорта: там оно английское.
const RU = new Map(Object.entries(NAMES).map(([ru, en]) => [en, ru]));
const russianBase = (base) => RU.get(base) || base;
// Имя редкой вещи игра переводит по частям, и словаря для них нет. Вместо английского имени зовём вещь по основе.
const BASES_EN = [...RU.keys()].sort((a, b) => b.length - a.length);
function russianName(w) {
  // Флаконы и обереги читает flasks.js по английскому имени, их не трогаем.
  if (!/^[\x20-\x7e]+$/.test(w.name) || /_flask$|^charm$/.test(w.slot)) return w.name;
  const jewel = w.slot === "jewel" && jewelBase(w.base || w.name), base = jewel || (RU.has(w.base) ? w.base : BASES_EN.find((b) => w.name.includes(b)));
  return (jewel && JEWEL_RU[jewel]) || RU.get(base) || w.name;
}
const english = (name) => NAMES[name] || (/[а-я]/i.test(name) ? NAMES[LONGEST.find((n) => name.includes(n))] : name) || null;

// null: основу или свойство перевести не смогли, точный расчёт по такой вещи был бы враньём.
function toEnglish(item) {
  const jewel = item.slot === "jewel", base = jewel ? jewelBase(item.base || item.name) : english(item.base || item.name);
  if (!base || !RARITY[item.rarity]) return null;
  const named = item.rarity === "rare" || item.rarity === "unique";
  const head = [`Rarity: ${RARITY[item.rarity]}`, ...(named ? [english(item.name) || "Item"] : []), base, "--------"];
  head.push(`Item Level: ${item.props.ilvl || 1}`, "--------");
  // Английскую строку, которой нет в нашем словаре, отдаём движку как есть: он может её знать, а если нет, сам об этом скажет.
  const raw = item.unknown.filter((t) => /^[\x20-\x7e]+$/.test(t)), missed = item.unknown.filter((t) => !raw.includes(t));
  if (jewel) {
    if (item.props.radius) head.push(`Radius: ${item.props.radius}`);
    else if (base.startsWith("Time-Lost")) missed.push("Радиус");
    // Эти два перестраивают само дерево, заменой вещи их не посчитать.
    if (base === "Timeless Jewel" || named && english(item.name) === "From Nothing") missed.push("меняет таланты дерева");
  }
  return { head, mods: item.mods.map((m) => { const l = lines(m).map((x) => x.replace(/\n/g, " ")); return l.length ? l : [m.text]; }).concat(raw.map((t) => [t])), missed, ...(QUALITY.has(item.slot) ? { quality: item.props.quality || 0 } : {}) };
}

// Имя уникальной вещи только дословно: похожее имя это другая вещь и другая цена.
const exactly = (name) => NAMES[name] || (/[а-яё]/i.test(name) ? null : name);
module.exports = { exactly, russianBase, russianName, toEnglish, lines: (m) => lines(m).map((l) => l.replace(/\n/g, " ")) };
