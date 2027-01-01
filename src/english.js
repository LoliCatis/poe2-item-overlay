"use strict";
// Переводит разобранную вещь на английский в том виде, который понимает Path of Building.
const LINES = require("./data/lines.json");
const NAMES = require("./data/names.json");
const { jewelBase } = require("./item");
const LONGEST = Object.keys(NAMES).sort((a, b) => b.length - a.length);

// Английские строки стата: прямые и с обратным знаком («increased» и «reduced»).
const EN = new Map();
for (const [text, [ref, sign]] of Object.entries(LINES.en)) {
  const e = EN.get(ref) || { plus: [], minus: [] };
  (sign ? e.minus : e.plus).push(text);
  EN.set(ref, e);
}
const QUALITY = new Set(["bow", "body_armour", "helmet", "gloves", "boots"]);
const RARITY = { normal: "Normal", magic: "Magic", rare: "Rare", unique: "Unique" };

function lines(mod) {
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
  return [...new Set([...all, ...all.filter((t) => /^\d/.test(t)).map((t) => `+${t}`)])];
}
// Русское имя основы для вещей из импорта: там оно английское.
const RU = new Map(Object.entries(NAMES).map(([ru, en]) => [en, ru]));
const russianBase = (base) => RU.get(base) || base;
const english = (name) => NAMES[name] || (/[а-я]/i.test(name) ? NAMES[LONGEST.find((n) => name.includes(n))] : name) || null;

// null: основу или свойство перевести не смогли, точный расчёт по такой вещи был бы враньём.
function toEnglish(item) {
  const jewel = item.slot === "jewel", base = jewel ? jewelBase(item.base || item.name) : english(item.base || item.name);
  if (!base || !RARITY[item.rarity]) return null;
  const named = item.rarity === "rare" || item.rarity === "unique";
  const head = [`Rarity: ${RARITY[item.rarity]}`, ...(named ? [english(item.name) || "Item"] : []), base, "--------"];
  head.push(`Item Level: ${item.props.ilvl || 1}`, "--------");
  const missed = [...item.unknown];
  if (jewel) {
    if (item.props.radius) head.push(`Radius: ${item.props.radius}`);
    else if (base.startsWith("Time-Lost")) missed.push("Радиус");
    // Эти два перестраивают само дерево, заменой вещи их не посчитать.
    if (base === "Timeless Jewel" || named && english(item.name) === "From Nothing") missed.push("меняет таланты дерева");
  }
  return { head, mods: item.mods.map((m) => lines(m).map((l) => l.replace(/\n/g, " "))), missed, ...(QUALITY.has(item.slot) ? { quality: item.props.quality || 0 } : {}) };
}

module.exports = { russianBase, toEnglish, lines: (m) => lines(m).map((l) => l.replace(/\n/g, " ")) };
