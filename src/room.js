"use strict";
// Что менять первым. Для каждого места движок собирает обычную хорошую находку на той же основе
// и смотрит, насколько с ней вырастут урон и живучесть. Чем больше прибавка, тем слабее то, что надето.
const TIERS = require("./data/tiers.json");
const { slotKey } = require("./judge");
const { toEnglish, lines } = require("./english");
const { isFlask } = require("./flasks");
const { gain } = require("./exact");

// Хорошая находка: не лучший, а следующий за ним тир, открытый уровню персонажа, со средним значением.
function roomPlan(worn, profile) {
  return worn.filter((w) => w.slot !== "jewel" && !isFlask(w.slot) && !w.place.endsWith("3")).map((w) => {
    const now = toEnglish(w), adds = { prefix: [], suffix: [] };
    if (!now) return null;
    for (const [key, group] of Object.entries(TIERS.slots[slotKey(w)] || {})) {
      const refs = key.split(" + "), open = group.tiers.filter((t) => t[0] <= profile.level), tier = open[Math.max(0, open.length - 2)];
      if (!tier) continue;
      const middle = (i) => Math.round((tier[1][i][0] + tier[1][i][1]) / 2);
      adds[group.type].push({ refs, at: middle(0), mods: refs.map((ref, i) => {
        const v = middle(i), count = (ref.match(/#/g) || []).length;
        return lines({ ref, value: v, values: Array(count).fill(v) });
      }) });
    }
    const head = [...now.head];
    head[0] = "Rarity: Rare";
    if (now.head.indexOf("--------") === 2) head.splice(1, 0, "Item"); // у обычных и волшебных имени нет
    return { place: w.place, slot: w.slot, blank: { ...now, head, mods: [], implicit: true }, adds };
  }).filter(Boolean);
}
// Три лучших префикса и три лучших суффикса по отдельной пользе каждого.
function bestFind(plan, each, focus) {
  const all = [...plan.adds.prefix.map((m) => ["prefix", m]), ...plan.adds.suffix.map((m) => ["suffix", m])].map(([type, m], i) => ({ type, m, g: each[i].error ? -1 : gain(each[i], focus) }));
  const top = (type) => all.filter((x) => x.type === type && x.g > 0).sort((a, b) => b.g - a.g).slice(0, 3).flatMap((x) => x.m.mods);
  return { ...plan.blank, mods: [...top("prefix"), ...top("suffix")] };
}
// Сколько урона и живучести даёт каждое свойство этому персонажу. Из двух колец берём то, где пользы больше.
function worthOf(room) {
  const out = {};
  for (const { slot, worth } of room) for (const [ref, e] of Object.entries(worth || {})) {
    const at = (out[slot] ||= {}), had = at[ref];
    at[ref] = had ? { ...e, damage: Math.max(had.damage, e.damage), life: Math.max(had.life, e.life) } : e;
  }
  return out;
}
module.exports = { roomPlan, bestFind, worthOf };
