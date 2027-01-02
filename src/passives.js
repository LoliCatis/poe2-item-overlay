"use strict";
// Русские названия и свойства талантов из данных игры, собирает scripts/build-tree.py.
const NAMES = require("./data/passives.json");
const SMALL = require("./data/smallpassives.json");
const LINES = require("./data/treelines.json");

function one(line) {
  const found = [...line.matchAll(/[+-]?\d+(?:\.\d+)?/g)], count = Math.min(found.length, 5);
  for (let mask = 0; mask < 1 << count; mask++) {
    let key = "", at = 0;
    const values = [];
    found.forEach((m, i) => {
      key += line.slice(at, m.index) + (mask & (1 << i) ? m[0] : "#");
      if (!(mask & (1 << i))) values.push(m[0].replace(".", ","));
      at = m.index + m[0].length;
    });
    const ru = LINES[(key + line.slice(at)).replace(/\s+/g, " ").trim().toLowerCase()];
    if (ru) return ru.replace(/([+-]?)\{(\d)\}/g, (_, sign, i) => (sign ? sign + values[i].replace(/^[+-]/, "") : values[i]));
  }
  return null;
}
// Длинное свойство приходит несколькими строками, по частям его не узнать.
function stats(lines) {
  const out = [];
  for (let i = 0; i < lines.length;) {
    let size = Math.min(4, lines.length - i), text = null;
    while (size && !(text = one(lines.slice(i, i + size).join(" ")))) size--;
    out.push(text || lines[i]);
    i += size || 1;
  }
  return out;
}
module.exports = { passive: (t) => NAMES[t?.id] || SMALL[t?.name] || t?.name || "?", stats };
