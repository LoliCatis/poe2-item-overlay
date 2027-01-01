"use strict";
// Общее для обоих окон. Текст вещи приходит извне, поэтому только textContent.
const SVG = "http://www.w3.org/2000/svg";
const RANK = { trash: 1, mid: 2, good: 3, top: 4 };

function el(tag, cls, text, ...kids) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  e.append(...kids);
  return e;
}
function icon(name) {
  const svg = document.createElementNS(SVG, "svg"), p = document.createElementNS(SVG, "path");
  svg.setAttribute("viewBox", "0 0 512 512");
  svg.setAttribute("aria-hidden", "true");
  p.setAttribute("d", window.ICONS[name] || window.ICONS.other);
  svg.append(p);
  return svg;
}
function pips(grade) {
  const n = RANK[grade];
  return el("span", "pips", null, ...(n ? [1, 2, 3, 4].map((i) => el("i", i <= n ? "on" : "")) : []));
}

// Порядок важен: сверху более точные признаки.
const STAT_ICONS = [
  [/all Elemental Res|Fire and Cold|Fire and Lightning|Cold and Lightning/, "all"],
  [/Flask/, "flask"], [/Fire/, "fire"], [/Cold/, "cold"], [/Lightning/, "lightning"], [/Chaos/, "chaos"],
  [/Movement Speed/, "move"], [/Attack Speed|Cast Speed/, "speed"],
  [/Projectile|Arrow|Bow|Pierce/, "arrow"], [/Accuracy/, "accuracy"], [/Physical|Damage/, "physical"],
  [/Evasion|Deflection/, "evasion"], [/Armour/, "armour"], [/Energy Shield/, "es"],
  [/Stun/, "stun"], [/Spirit/, "spirit"], [/Life/, "life"], [/Mana/, "mana"], [/Rarity/, "rarity"],
  [/Dexterity|all Attributes/, "dex"], [/Strength/, "str"], [/Intelligence/, "int"],
];
const statIcon = (ref) => (STAT_ICONS.find(([re]) => re.test(ref || "")) || [0, "other"])[1];

function verdict(r, ...extra) {
  return el("div", `verdict ${r.grade}`, null, el("span", "medal", null, icon(r.slot)),
    el("div", "", null, el("b", "", r.label), ...(r.grade === "unknown" ? [] : [pips(r.grade)]), ...extra));
}
function statList(stats) {
  return el("ul", "stats", null, ...stats.map((s) => {
    const text = el("div", "", s.text);
    if (s.weight && s.hint) text.append(el("small", "", s.hint));
    return el("li", `${s.grade}${s.weight ? "" : " junk"}`, null, icon(statIcon(s.ref)), text, el("span", "mark", null, el("span", "", s.label), pips(s.grade)));
  }));
}
