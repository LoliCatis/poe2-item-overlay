"use strict";
// Надетые вещи, которые игрок отметил сам, без Path of Building.
const { judge, givesOf, sameItem } = require("./judge");
const { placesFor, settle, isWeapon } = require("./places");
const PLACES = { ...require("./exact").PLACES, ...require("./flasks").PLACES };

const PAIR = { "Ring 1": "Ring 2", "Ring 2": "Ring 1" };
const fits = (item, place) => (item.slot === "jewel" ? /^Jewel \d+$/.test(place || "") : !!PLACES[item.slot]?.includes(place));
const print = (item) => (item ? JSON.stringify([item.name, item.mods.map((m) => [m.ref, m.value])]) : null);
const at = (worn, place) => worn.find((w) => w.place === place);

// Отметка главнее билда, пока в билде на этом месте лежит та же вещь, что и в момент отметки.
// Импортировал персонажа заново, значит билд новее.
// Сверяем по имени и общим свойствам: новая версия программы может прочитать ту же вещь подробнее.
function untouched(over, item) {
  if (over === null || !item) return over === null && !item;
  let name, mods;
  try { [name, mods] = JSON.parse(over); } catch { return false; }
  if (name !== item.name || !Array.isArray(mods)) return false;
  const now = item.mods.map((m) => [m.ref, m.value]), has = (list, [ref, v]) => list.some((m) => m[0] === ref && Math.abs(m[1] - v) < 0.01);
  const both = mods.filter((m) => has(now, m)).length;
  return both >= Math.min(mods.length, now.length) * 0.6 && !mods.some(([ref, v]) => now.some((m) => m[0] === ref) && !has(now, [ref, v]));
}
function active(marks, build) {
  const list = Object.entries(marks).filter(([place, m]) => untouched(m.over, at(build, place)));
  // Билд уже знает эту вещь, пусть и на другом месте: отметка своё отслужила, иначе кольцо было бы на обеих руках.
  const taken = new Set(list.map(([place]) => place));
  return list.filter(([place, m]) => !build.some((w) => (w.place === place || !taken.has(w.place)) && sameItem(w, m.item)));
}

function mergeWorn(build, marks) {
  const mine = active(marks, build);
  const taken = new Set(mine.map(([place]) => place));
  return settle([...build.filter((w) => !taken.has(w.place)), ...mine.map(([place, m]) => ({ ...m.item, place }))], build);
}

// Куда надеть: свободное место, а если заняты оба кольца, то вместо того, которое советовала карточка.
function placeFor(item, worn, profile) {
  const places = isWeapon(item.slot) ? placesFor(item.slot, worn) : PLACES[item.slot] || [];
  return places.find((p) => !at(worn, p)) || (places.length && judge(item, profile, worn).compare?.place) || null;
}

// want: место, которое назвали игрок или карточка.
function mark(marks, item, build, profile, want = null, time = Date.now()) {
  const worn = mergeWorn(build, marks);
  // Кольцо только что посчитали снятым, а игрок тут же отметил и его: надеты оба, значит снял он другое.
  const hit = active(marks, build).find(([p, m]) => PAIR[p] && m.back?.old && time - m.time < 60e3 && sameItem(m.back.old, item));
  if (hit && at(worn, PAIR[hit[0]])) {
    const moved = mark(unmark(marks, hit[0]).marks, hit[1].item, build, profile, PAIR[hit[0]], time);
    if (moved) return { ...moved, both: hit[1].item };
  }
  const place = worn.some((w) => sameItem(w, item)) ? null : fits(item, want) ? want : placeFor(item, worn, profile);
  if (!place) return null;
  const old = at(worn, place) || null;
  // Помним, что было, чтобы отметку можно было отменить. Глубже одного шага не храним.
  const { back, ...prev } = marks[place] || {};
  return { place, old, marks: { ...marks, [place]: { item, time, over: print(at(build, place)), back: { mark: prev.item ? prev : null, old } } } };
}
// Та же надетая вещь, только изменилась: меняем запись, а что было до неё и когда надели, остаётся.
// time: время файла билда. Вещь из него надета давно, свежей покупкой её не считаем.
function renew(marks, place, item, build, time = 0) {
  const had = active(marks, build).find(([p]) => p === place)?.[1], old = at(build, place) || null;
  return { ...marks, [place]: had ? { ...had, item } : { item, time, over: print(old), back: { mark: null, old } } };
}
function unmark(marks, place) {
  const { [place]: gone, ...rest } = marks;
  if (!gone) return null;
  return { item: gone.item, old: gone.back?.old || null, marks: gone.back?.mark ? { ...rest, [place]: gone.back.mark } : rest };
}

// Насколько смена вещи меняет сопротивления и характеристики персонажа.
function swap(numbers, old, item) {
  const minus = old ? givesOf(old) : {}, plus = item ? givesOf(item) : {};
  return Object.fromEntries(Object.entries(numbers).map(([k, v]) => [k, Math.round(v - (minus[k] || 0) + (plus[k] || 0))]));
}

function cleanMarks(raw) {
  const ok = new Set(Object.values(PLACES).flat());
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw).filter(([place, m]) => (ok.has(place) || /^Jewel \d+$/.test(place)) && m?.item && fits(m.item, place)
    && typeof m.item.name === "string" && Array.isArray(m.item.mods) && Array.isArray(m.item.unknown) && m.item.props && m.item.requires
    && (m.over === null || typeof m.over === "string")));
}

// Лучшие суммы сопротивлений с последнего импорта, без штрафа этапа. Помнит их последняя действующая отметка,
// поэтому новый импорт и отмена сами возвращают счёт назад.
const STATS = ["fire", "cold", "lightning"];
function peakOf(marks, build) {
  const last = active(marks, build).map(([, m]) => m).filter((m) => STATS.every((k) => Number.isFinite(m.peak?.[k]))).sort((a, b) => b.time - a.time)[0];
  return last ? last.peak : null;
}
const higher = (a, b) => (a && b ? Object.fromEntries(STATS.map((k) => [k, Math.max(a[k], b[k])])) : a || b);

// Что запомнить вместе с отметкой r: пик и вещи, которые до этого лежали на её месте, с пиком на тот момент.
// Вернул одну из них, значит новая вещь была примеркой, и её сопротивления в счёт не идут.
function levelled(marks, build, r, item, now) {
  const last = active(marks, build).find(([p]) => p === r.place)?.[1], past = last?.past || (last?.back?.old ? [{ item: last.back.old, peak: last.peak }] : []);
  const at = past.findIndex((x) => sameItem(x.item, item));
  if (at >= 0) return { peak: past[at].peak, past: past.slice(0, at) };
  const peak = higher(peakOf(marks, build), now);
  return { peak, past: r.old ? [...past, { item: r.old, peak }].slice(-4) : [] };
}

module.exports = { renew, levelled, peakOf, higher, PLACES, PAIR, mergeWorn, mark, unmark, swap, cleanMarks, active };
