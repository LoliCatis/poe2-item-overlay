"use strict";
// Самоцветы. Весов из гайда для них нет, поэтому и вещь, и каждое свойство судим только по расчёту движка.
const TIERS = require("./data/tiers.json");
const NAMES = require("./data/passives.json");
const { gain, weigh } = require("./exact");
const { jewelBase } = require("./item");
const { points } = require("./words");

const BETTER = ["better", "trade", "same", "worse", "breaks"];
const near = (s) => `рядом с талантом «${NAMES[s.near?.id] || s.near?.name || "?"}»`;
const TINY = 0.1; // меньше движок почти наверняка просто округляет

// Свойство в процентах урона и живучести. Границы подобраны вручную: одно свойство обычно даёт 1–3%.
const partGrade = (g) => (g >= 2 ? "top" : g >= 1 ? "good" : g >= 0.3 ? "mid" : "trash");
const totalGrade = (g) => (g >= 6 ? "top" : g >= 3 ? "good" : g >= 1 ? "mid" : "trash");
const LABEL = { top: "Отлично", good: "Хорошо", mid: "Так себе", trash: "Говно" };
const tenth = (n) => `${n > 0 ? "+" : "−"}${String(Math.abs(Math.round(n * 10) / 10)).replace(".", ",")}%`;
const say = (e) => [Math.abs(e.damage) >= TINY && `урон ${tenth(e.damage)}`, Math.abs(e.life) >= TINY && `выдержишь ${tenth(e.life)}`].filter(Boolean).join(", ");

// parts: самоцвет без каждого из свойств против целого. Сколько потерял без свойства, столько оно и даёт.
function partStats(item, parts, focus) {
  const table = TIERS.slots[`jewel:${jewelBase(item.base || item.name)}`] || {};
  return item.mods.map((m, i) => {
    const p = parts?.[i], group = table[m.ref];
    if (!p || p.error) return { text: m.text, ref: m.ref, grade: "unknown", label: parts ? "Не посчитал" : "Считаю…", weight: 0 };
    const e = { damage: -(p.damage || 0), life: -(p.life || 0) }, g = gain(e, focus), grade = partGrade(g);
    const top = group && Math.max(...group.tiers.map((t) => t[1][0][1])), roll = top ? m.value / top : 0;
    return { text: m.text, ref: m.ref, grade, tier: null, delta: null, deltaText: "",
      label: Math.abs(g) < TINY ? "Не влияет" : LABEL[grade], weight: g >= 1 ? 6 : g >= TINY ? 3 : 0, gain: g,
      use: say(e), quality: top ? (roll >= 0.8 ? "top" : roll >= 0.55 ? "good" : roll >= 0.35 ? "mid" : "trash") : null, range: top ? `${String(m.value).replace(".", ",")} из ${String(top).replace(".", ",")}` : "" };
  }).sort((a, b) => (b.gain ?? -99) - (a.gain ?? -99));
}

// Дополняет оценку самоцвета расчётом: в какое гнездо, что изменится и что даёт каждое свойство.
function applyJewel(r, exact, item, focus) {
  const unknown = item.unknown.map((text) => ({ text, grade: "unknown", label: "Не распознал", weight: 0 }));
  if (!exact) return { ...r, stats: [...partStats(item, [], focus), ...unknown] };
  const note = exact.error ? "Точно посчитать не вышло" : exact.missed.length ? `Точно не посчитать, не понял свойство: ${exact.missed[0]}` : "";
  const stats = [...partStats(item, note ? [] : exact.parts, focus), ...unknown];
  if (note) return { ...r, stats, exactNote: note };
  const total = exact.parts && stats.reduce((n, s) => n + (s.gain || 0), 0);
  const graded = exact.parts ? { grade: totalGrade(total), label: LABEL[totalGrade(total)] } : {};
  const all = exact.places.filter((p) => p.socket).map((p) => {
    const e = { ...p, socket: undefined }, s = p.socket, free = !s.points && !s.has;
    const resists = ["fire", "cold", "lightning", "chaos"].map((key) => ({ key, from: e.was[key], to: e.now[key] })).filter((x) => x.from !== x.to);
    const kind = weigh(e, focus);
    return { place: p.place, kind, points: s.points, free, name: s.has || "", resists, exact: e, text: "", verdict: { better: "better", worse: "worse", breaks: "worse" }[kind] || "same",
      where: s.points ? `Гнездо ${near(s)}, до него ${points(s.points)} вместе с гнездом` : `${free ? "Пустое гнездо" : `Вместо «${s.has}»`} ${near(s)}` };
  }).sort((a, b) => BETTER.indexOf(a.kind) - BETTER.indexOf(b.kind) || Math.round((gain(b.exact, focus) - gain(a.exact, focus)) * 10) || a.points - b.points || b.free - a.free || a.place.localeCompare(b.place));
  const open = all.filter((v) => !v.points), best = open[0] || all.slice().sort((a, b) => gain(b.exact, focus) / b.points - gain(a.exact, focus) / a.points)[0];
  if (!best) return { ...r, ...graded, stats, noSocket: true };
  // Обычному самоцвету всё равно, где лежать.
  const same = open.filter((v) => v.free && Math.abs(gain(v.exact, focus) - gain(best.exact, focus)) < TINY);
  if (best.free && same.length > 1) best.where = `Любое пустое гнездо, например ${best.where.slice("Пустое гнездо ".length)}`;
  return { ...r, ...graded, stats, trust: exact.wornMissed ? `Точность средняя: на надетых вещах не понято свойств: ${exact.wornMissed}` : "Точность хорошая: все свойства поняты", compare: { ...best, other: null } };
}

function adviseJewel(x, list, focus) {
  const { r } = x, v = r.compare;
  if (r.noSocket) return ["Придержи", "рядом с твоим деревом нет гнёзд"];
  if (!v?.exact) return ["Пока не сравнить", r.exactNote ? r.exactNote[0].toLowerCase() + r.exactNote.slice(1) : "самоцветы считает Path of Building, нужен импортированный персонаж"];
  const e = v.exact, g = gain(e, focus), total = (y) => gain(y.r.compare.exact, focus);
  if (v.points) return v.kind === "better" ? ["Придержи", `сначала открой гнездо: ${points(v.points)}`] : ["Не нужен", "билду почти ничего не даёт"];
  if (v.kind === "breaks") return ["Не вставляй", `не хватит ${e.broken.join(" и ")} для остального`];
  if (v.kind === "trade") return ["Реши сам", say(e)];
  if (v.kind === "worse") return ["Не нужен", v.free ? say(e) : "хуже вставленного"];
  if (v.free && g < TINY) return ["Не нужен", "на урон и живучесть не влияет"];
  // Два самоцвета не спорят, пока им хватает разных гнёзд.
  const rival = list.filter((y) => y !== x && y.r.compare?.place === v.place && total(y) > g + TINY).sort((a, b) => total(b) - total(a))[0];
  if (rival) return ["Норм", `в это гнездо лучше: ${rival.item.name}`];
  if (v.kind === "same") return v.free ? ["Вставь", "гнездо пустое, немного поможет"] : ["Норм", "примерно как вставленный"];
  return ["Вставь", v.free ? "в пустое гнездо" : `вместо «${v.name}»`];
}
module.exports = { applyJewel, adviseJewel, partStats };
