"use strict";
// Что менять первым. Для каждого места движок собирает воображаемую вещь на той же основе: такой у игрока нет, это ориентир,
// и смотрит, насколько с ней вырастут урон и живучесть. Чем больше прибавка, тем слабее то, что надето.
const TIERS = require("./data/tiers.json");
const { slotKey } = require("./judge");
const { russian } = require("./item");
const { toEnglish, lines } = require("./english");
const { isFlask } = require("./flasks");
const { gain } = require("./exact");
const { has } = require("./trade");

// Хорошая находка: не лучший, а следующий за ним тир, открытый уровню персонажа, со средним значением.
// set: цели нового набора. Тогда нагрудник берём на основе чистого уклонения, как и поиск, а бег и дух не слабее, чем просит гайд.
// Третье число: уклонение самой основы, из данных Path of Building.
const VESTS = [[45, "Patchwork Vest", 320], [48, "Hunting Coat", 339], [51, "Riding Coat", 359], [54, "Layered Vest", 379], [59, "Runner Vest", 412], [62, "Lizardscale Coat", 432], [70, "Slipstrike Vest", 519]];
const ASKED = { boots: ["#% increased Movement Speed", "run"], amulet: ["# to Spirit", "spirit"] };
function roomPlan(worn, profile, set = null) {
  return worn.filter((w) => w.slot !== "jewel" && !isFlask(w.slot) && !w.place.endsWith("3")).map((w) => {
    const vest = set && w.slot === "body_armour" && [...VESTS].reverse().find(([l]) => l <= profile.level), now = toEnglish(w), adds = { prefix: [], suffix: [] };
    if (!now) return null;
    for (const [key, group] of Object.entries(TIERS.slots[vest ? "body_armour:dex" : slotKey(w)] || {})) {
      const refs = key.split(" + "), open = group.tiers.filter((t) => t[0] <= profile.level), tier = open[Math.max(0, open.length - 2)];
      if (!tier) continue;
      const least = set && ASKED[w.slot]?.[0] === key && open.some((t) => t[1][0][1] >= set[ASKED[w.slot][1]]) ? set[ASKED[w.slot][1]] : 0;
      const middle = (i) => Math.max(least, Math.round((tier[1][i][0] + tier[1][i][1]) / 2));
      const say = (ref, v) => russian(ref, Array((ref.match(/#/g) || []).length).fill(v));
      adds[group.type].push({ refs, groups: group.groups || [], at: middle(0), says: refs.map((ref, i) => say(ref, middle(i))).join(" и ").replace(/от (\S+) до \1(?= )/g, "около $1"), mods: refs.map((ref, i) => {
        const v = middle(i), count = (ref.match(/#/g) || []).length;
        return lines({ ref, value: v, values: Array(count).fill(v) });
      }) });
    }
    const head = [...now.head];
    head[0] = "Rarity: Rare";
    if (vest) head[now.head.indexOf("--------") - 1] = vest[1];
    if (now.head.indexOf("--------") === 2) head.splice(1, 0, "Item"); // у обычных и волшебных имени нет
    return { place: w.place, slot: w.slot, gives: Object.fromEntries(RES.map((ref) => [ref, has(w, ref, true)])), blank: { ...now, head, mods: [], implicit: true }, adds };
  }).filter(Boolean);
}
// Два лучших префикса и два лучших суффикса по отдельной пользе каждого. Шесть нужных свойств сразу почти не выпадают,
// и обещать такую прибавку значит обмануть. want: какие свойства искать.
const GOOD = 2;
// Новый набор: старая вещь уносит свои стихии, но добирает их весь набор, а не одна эта вещь. Поэтому примеряем так, будто их уже закрыли.
const RES = ["#% to Fire Resistance", "#% to Cold Resistance", "#% to Lightning Resistance"];
const filled = (plan, found) => RES.map((ref) => [ref, Math.round((plan.gives?.[ref] || 0) - found.reduce((n, x) => n + (x.m.refs.includes(ref) || x.m.refs.includes("#% to all Elemental Resistances") ? x.m.at : 0), 0))]).filter(([, v]) => v > 0).map(([ref, v]) => lines({ ref, value: v, values: [v] }));
// points: цена свойства по целям нового набора, та же, что в поиске. Чего в ней нет, судим по пользе от движка.
function bestFind(plan, each, focus, points = null) {
  const all = [...plan.adds.prefix.map((m) => ["prefix", m]), ...plan.adds.suffix.map((m) => ["suffix", m])].map(([type, m], i) => ({ type, m, g: each[i].error ? -1 : points && plan.slot in ASKED && m.refs.length === 1 && m.refs[0] === ASKED[plan.slot][0] ? 1e6 : (m.refs.length === 1 && points?.[m.refs[0]]?.g) || gain(each[i], focus) }));
  // Двух свойств одной группы на вещи не бывает: такой пример никто бы не нашёл.
  const top = (type) => all.filter((x) => x.type === type && x.g > 0).sort((a, b) => b.g - a.g).reduce((got, x) => (got.length < GOOD && !got.some((y) => y.m.groups?.some((g) => x.m.groups?.includes(g))) ? [...got, x] : got), []);
  const found = [...top("prefix"), ...top("suffix")];
  return { ...plan.blank, mods: [...found.flatMap((x) => x.m.mods), ...(points ? filled(plan, found) : [])], want: found.sort((a, b) => b.g - a.g).map((x) => x.m.says), refs: found.map((x) => x.m.refs[0]), made: found.map((x) => ({ ref: x.m.refs[0], at: x.m.at })) };
}
// Сколько урона и живучести даёт каждое свойство этому персонажу. Из двух колец берём то, где пользы больше.
function worthOf(room) {
  const out = {};
  for (const { slot, worth } of room) for (const [ref, e] of Object.entries(worth || {})) {
    const at = (out[slot] ||= {}), had = at[ref];
    at[ref] = had ? { ...e, ...Object.fromEntries(Object.entries(had).filter(([k, v]) => Number.isFinite(v) && Number.isFinite(e[k])).map(([k, v]) => [k, Math.max(v, e[k])])) } : e;
  }
  return out;
}
module.exports = { VESTS, roomPlan, bestFind, worthOf };
