"use strict";
// «Хочу больше…»: игрок называет одно свойство, а мы говорим, на каком месте его взять выгоднее.
// Прибавку персонажу меряет движок, сколько даёт хорошая вещь, берём из ступеней игры, потерю считаем в пользе цели: что пришлось бы не взять на ту же вещь.
const { has } = require("./trade");
const { slotKey } = require("./judge");
const { brief, unitOf } = require("./wants");
const { idealOf, mostOf } = require("./views");

const SPEED = ["#% increased Attack Speed"], CRIT = ["#% increased Critical Hit Chance", "#% increased Critical Hit Chance for Attacks"];
// by: какой рост персонажа смотрим. blind: движок этого не меряет, называем такие места последними и без сравнения с остальными.
const WISHES = [
  { id: "arrows", name: "Лишний снаряд", by: "arrows", refs: ["Bow Attacks have #% Surpassing chance to fire an additional Projectile"] },
  { id: "rate", name: "Скорость атаки", by: "rate", refs: SPEED },
  { id: "flight", name: "Скорость и дальность стрел", by: "flight", refs: ["#% increased Projectile Speed"] },
  { id: "mana", name: "Мана без флакона", by: "manaGain", refs: ["#% increased Mana Regeneration Rate", "# to maximum Mana", "#% increased maximum Mana"], blind: ["Gain # Mana per enemy killed"] },
  { id: "loot", name: "Редкость находок", by: "loot", refs: ["#% increased Rarity of Items found in Map"] },
  { id: "crit", name: "Шанс крита", by: "crit", refs: CRIT },
];
const clean = (id) => (WISHES.some((w) => w.id === id) ? id : "");
const NEAR = 0.8; // такая доля лучшей прибавки считается почти той же: тогда решает потеря
const STEPS = [0.7, 0.5, 0.25, 0]; // какую часть прибавки просит поиск на каждой ступени
const tenth = (n) => Math.round(n * 10) / 10;

// Какое свойство этого места годится для просьбы. null: здесь такого не бывает или надетое уже не хуже.
function pickRef(wish, { item, worth = {}, level, vest = false }) {
  const key = vest && item.slot === "body_armour" ? "body_armour:dex" : slotKey(item);
  const rows = (refs, blind) => refs.map((ref) => {
    const now = tenth(has(item, ref)), can = mostOf(key, ref, level, now), e = worth[ref], per = !blind && e?.at > 0 && e[wish.by] > 0 ? e[wish.by] / e.at : 0;
    return { ref, now, can, blind: blind || !per, by: per * (can - now) };
  }).filter((x) => x.can > x.now).sort((a, b) => a.blind - b.blind || b.by - a.by || b.can - b.now - (a.can - a.now));
  return rows(wish.refs, false).find((x) => !x.blind || wish.refs.length === 1 || wish.id === "crit") || rows(wish.blind || [], true)[0] || null;
}
// Что просить у рынка на этом месте: по ступеням всё меньше, но всегда больше, чем на надетом.
function seekOf(id, at) {
  const wish = WISHES.find((w) => w.id === id), x = wish && at.item && pickRef(wish, at);
  return x ? { ref: x.ref, mins: STEPS.map((k) => Math.max(Math.floor(x.now) + 1, Math.floor(x.now + (x.can - x.now) * k))) } : null;
}
// strong: хорошая вещь сюда слабее надетой, такое место ниже остальных: ради одного свойства потеряешь больше.
// list: [{ place, slot, item, worth, strong, goal: { ref: { g, at } }, must }], now: числа персонажа, level: какой вещь годится, vest: собирают новый набор.
function wishOf(id, { list = [], level, now = null, vest = false }) {
  const wish = WISHES.find((w) => w.id === id);
  if (!wish) return null;
  const say = (rows, note = "") => ({ id, name: wish.name, rows, note });
  if (id === "mana" && now && now.mana?.seconds == null) return say([], "Маны на стрельбу хватает и без флакона");
  const all = list.filter((x) => x.item).map((x) => {
    const p = pickRef(wish, { item: x.item, worth: x.worth, level, vest });
    if (!p) return null;
    const base = { slot: x.slot, item: x.item, level, worth: x.goal, vest }, must = (x.must || []).filter(([ref]) => ref !== p.ref), best = idealOf({ ...base, must }), same = idealOf({ ...base, must: [[p.ref, p.can], ...must] });
    const cost = best && same ? Math.max(0, tenth(best.score - same.score)) : null;
    // Чего на той же вещи не останется. Называем самое ценное из вытесненного.
    const gone = cost >= 0.5 ? best.took.filter((t) => !same.took.some((y) => y.refs.join() === t.refs.join())).sort((a, b) => b.g - a.g).flatMap((t) => t.refs).map(brief).find(Boolean) : "";
    return { place: x.place, slot: x.slot, ref: p.ref, prop: brief(p.ref), now: p.now, can: p.can, unit: unitOf(p.ref), loss: gone ? `займёт место: ${gone}` : "", cost, by: p.blind ? null : tenth(p.by), blind: p.blind, strong: !!x.strong };
  }).filter(Boolean);
  const real = all.some((x) => !x.strong && !x.blind), open = (x) => !x.blind && !(real && x.strong), top = Math.max(0, ...all.filter(open).map((x) => x.by || 0)), near = (x) => open(x) && top > 0 && x.by >= top * NEAR;
  const rows = all.sort((a, b) => a.blind - b.blind || a.strong - b.strong || near(b) - near(a) || (near(a) ? (a.cost ?? 0) - (b.cost ?? 0) : 0) || (b.by ?? 0) - (a.by ?? 0) || b.can - b.now - (a.can - a.now));
  if (!rows.length) return say([], "Надетое уже даёт столько, сколько бывает на вещах твоего уровня");
  const inside = id === "rate" || id === "crit" || (id === "flight" && now?.flying);
  return say(rows, [rows.filter(near).length > 1 && "Сверху места почти с той же прибавкой, где теряешь меньше", inside && "В уроне это уже учтено", rows.some((x) => x.blind) && "Последние места расчёт не меряет, там только сами свойства"].filter(Boolean).join(". "));
}
module.exports = { WISHES, clean, wishOf, seekOf };
