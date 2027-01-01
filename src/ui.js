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

// Главный вывод всегда один. Есть совет по вещи, значит крупно он, а качество статов поясняет его мелко.
const STATS_WORD = { trash: "говно", mid: "средние", good: "хорошие", top: "отличные" };
function verdict(r, ...extra) {
  const a = r.advice, known = r.grade !== "unknown";
  const under = !known ? [] : a ? [el("div", `own ${r.grade}`, `Статы ${STATS_WORD[r.grade]}`, pips(r.grade))] : [pips(r.grade)];
  return el("div", `verdict ${a ? a.tone : r.grade}`, null, el("span", "medal", null, icon(r.slot)),
    el("div", "", null, el("b", "", a ? a.label : r.label), ...(a?.why ? [el("span", "why-not", a.why)] : []), ...under, ...extra));
}
// Слово справа отвечает, хорош ли стат. Под текстом видно почему: как выпал, нужен ли, что меняется.
function statList(stats) {
  return el("ul", "stats", null, ...stats.map((s) => {
    const text = el("div", "", s.text);
    if (s.weight) {
      const why = el("div", "why");
      if (s.quality) why.append(el("span", `roll ${s.quality}`, null, pips(s.quality), s.tier ? `T${s.tier}` : ""));
      why.append(el("span", "", s.use));
      const diff = s.deltaText || s.range;
      if (diff) why.append(el("span", s.delta > 0 ? "up" : s.delta < 0 ? "down" : "", diff));
      text.append(why);
    }
    return el("li", `${s.grade}${s.weight ? "" : " junk"}`, null, icon(statIcon(s.ref)), text, el("span", "mark", s.label));
  }));
}
// Короткий вид: те же статы одной строкой значков, ненужные пропущены.
function statStrip(stats) {
  return el("div", "strip", null, ...stats.filter((s) => s.weight).map((s) => {
    const i = el("span", s.grade, null, icon(statIcon(s.ref)));
    i.title = s.text;
    return i;
  }));
}
// Итог замены по расчёту Path of Building: два крупных числа.
function exactLine(e) {
  const part = (name, n) => {
    const v = Math.round(n || 0);
    return el("span", v > 0 ? "up" : v < 0 ? "down" : "", name, el("strong", "", v ? `${v > 0 ? "+" : "−"}${Math.abs(v)}%` : "так же"));
  };
  return el("div", "exact", null, part("Урон", e.damage), part("Живучесть", e.life), ...(e.speed ? [part("Бег", e.speed)] : []));
}
