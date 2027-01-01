"use strict";
// Надетые вещи, которые игрок отметил сам, без Path of Building.
const { judge, resistsOf, sameItem } = require("./judge");

const PLACES = {
  bow: ["Weapon 1"], quiver: ["Weapon 2"], helmet: ["Helmet"], body_armour: ["Body Armour"], gloves: ["Gloves"],
  boots: ["Boots"], amulet: ["Amulet"], belt: ["Belt"], ring: ["Ring 1", "Ring 2"],
};
const print = (item) => (item ? JSON.stringify([item.name, item.mods.map((m) => [m.ref, m.value])]) : null);
const at = (worn, place) => worn.find((w) => w.place === place);

// Отметка главнее билда, пока в билде на этом месте лежит та же вещь, что и в момент отметки.
// Импортировал персонажа заново, значит билд новее.
const active = (marks, build) => Object.entries(marks).filter(([place, m]) => m.over === print(at(build, place)));

function mergeWorn(build, marks) {
  const mine = active(marks, build);
  const taken = new Set(mine.map(([place]) => place));
  return [...build.filter((w) => !taken.has(w.place)), ...mine.map(([place, m]) => ({ ...m.item, place }))];
}

// Куда надеть: свободное место, а если заняты оба кольца, то вместо того, которое советовала карточка.
function placeFor(item, worn, profile) {
  const places = PLACES[item.slot] || [];
  return places.find((p) => !at(worn, p)) || (places.length && judge(item, profile, worn).compare?.place) || null;
}

function mark(marks, item, build, profile) {
  const worn = mergeWorn(build, marks);
  const place = worn.some((w) => sameItem(w, item)) ? null : placeFor(item, worn, profile);
  if (!place) return null;
  const old = at(worn, place) || null;
  // Помним, что было, чтобы отметку можно было отменить. Глубже одного шага не храним.
  const { back, ...prev } = marks[place] || {};
  return { place, old, marks: { ...marks, [place]: { item, over: print(at(build, place)), back: { mark: prev.item ? prev : null, old } } } };
}
function unmark(marks, place) {
  const { [place]: gone, ...rest } = marks;
  if (!gone) return null;
  return { item: gone.item, old: gone.back?.old || null, marks: gone.back?.mark ? { ...rest, [place]: gone.back.mark } : rest };
}

// Насколько смена вещи меняет сопротивления персонажа.
function swap(resists, old, item) {
  const minus = old ? resistsOf(old) : {}, plus = item ? resistsOf(item) : {};
  return Object.fromEntries(Object.entries(resists).map(([k, v]) => [k, Math.round(v - (minus[k] || 0) + (plus[k] || 0))]));
}

function cleanMarks(raw) {
  const ok = new Set(Object.values(PLACES).flat());
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw).filter(([place, m]) => ok.has(place) && m?.item && PLACES[m.item.slot]?.includes(place)
    && typeof m.item.name === "string" && Array.isArray(m.item.mods) && Array.isArray(m.item.unknown) && m.item.props && m.item.requires
    && (m.over === null || typeof m.over === "string")));
}

module.exports = { mergeWorn, mark, unmark, swap, cleanMarks, active };
