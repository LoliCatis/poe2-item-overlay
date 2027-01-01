"use strict";
// Советы по дереву: куда вложить следующие очки и какие взятые таланты почти ничего не дают.
const { gain } = require("./exact");
const { matchLine, russian } = require("./item");
const NAMES = require("./data/passives.json");

const SHOW = 8, CHEAP = 4, WEAK = 0.5;
const name = (t) => NAMES[t.id] || t.name;
const text = (line) => { const m = matchLine(line); return m ? russian(m.ref, m.values) : line; };
const view = (t) => ({ id: t.id, name: name(t), points: t.points, damage: t.damage, life: t.life, odd: !!t.odd, stats: (t.text || []).map(text) });

function adviseTree(tree, focus) {
  if (!tree || tree.error) return tree;
  const each = (t) => gain(t, focus) / t.points;
  const take = tree.take.filter((t) => each(t) > 0 && !t.broken.length).sort((a, b) => each(b) - each(a) || a.id - b.id).slice(0, SHOW).map(view);
  // Снимать советуем только короткие ветки, которые ничего не держат, и только если движок понял всё, что в них есть.
  const weak = tree.taken.filter((t) => t.points <= CHEAP && !t.others.length && !t.odd && !t.other && !t.broken.length && Math.abs(t.damage) < WEAK && Math.abs(t.life) < WEAK)
    .sort((a, b) => b.points - a.points || a.id - b.id).map(view);
  const unknown = tree.taken.filter((t) => t.odd).map(name);
  return { used: tree.used, take, weak, unknown };
}
module.exports = { adviseTree };
