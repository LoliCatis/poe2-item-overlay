"use strict";
// «Отчего умер»: чем убило, выбирает игрок по итогу смерти в игре. Отвечаем, насколько слабо у него именно это место и что поменять, сначала из его вещей.
// Причину сами не угадываем и пережить удар не обещаем: сколько бьёт враг, программа не знает.
const { owned } = require("./stock");
const { bar } = require("./advice");
const { baseOf, BASES } = require("./flasks");

const RES = { fire: ["Огонь", "огню"], cold: ["Холод", "холоду"], lightning: ["Молния", "молнии"], chaos: ["Хаос", "хаосу"] };
// hit: какой удар смотреть. slow: убивает не разом, число удара тут ни при чём. life: против этого запас это само здоровье. charm: оберег, который срабатывает именно на это. tip: правило игры, одинаковое для всех.
const CAUSES = {
  physical: { name: "Физический удар", hit: "physical", charm: null, tip: "Сопротивления от него не спасают. Помогают здоровье, броня и уклонение." },
  fire: { name: "Огонь", hit: "fire", charm: "Ruby Charm" }, cold: { name: "Холод", hit: "cold", charm: "Sapphire Charm" },
  lightning: { name: "Молния", hit: "lightning", charm: "Topaz Charm" }, chaos: { name: "Хаос", hit: "chaos", charm: "Amethyst Charm" },
  bleed: { name: "Кровотечение", hit: "physical", slow: true, life: true, charm: "Staunching Charm", tip: "На бегу кровь уходит быстрее: не двигайся без нужды, пока не пройдёт." },
  poison: { name: "Яд", hit: "chaos", slow: true, charm: "Antidote Charm", tip: "Яд бьёт хаосом, его держит сопротивление хаосу." },
  burn: { name: "Поджог", hit: "fire", slow: true, charm: "Dousing Charm", tip: "Поджог бьёт огнём, его держит сопротивление огню." },
  frozen: { name: "Заморозили", hit: "cold", charm: "Thawing Charm", tip: "Пока ты во льду, добить может любой удар." },
  stun: { name: "Оглушили", hit: null, life: true, charm: "Stone Charm", tip: "Чем больше здоровья, тем труднее тебя оглушить." },
  unknown: { name: "Не понял", hit: null, charm: null },
};
const BLOW = { physical: "физический удар", fire: "удар огнём", cold: "удар холодом", lightning: "удар молнией", chaos: "удар хаосом" };
const FROM = { physical: "физического урона", fire: "огня", cold: "холода", lightning: "молнии", chaos: "хаоса" };
const number = (n) => Math.round(n).toLocaleString("ru"), pct = (n) => `${n > 0 ? "+" : "−"}${Math.abs(Math.round(n))}%`;
const LEAST = 3, COSTLY = 15, WORSE = 5, KEEP = 20, LAST = 10; // наименьшая прибавка к запасу, наибольшая потеря урона и общей живучести в процентах; сколько смертей помним и по скольким судим

const weakest = (hits) => Object.keys(BLOW).sort((a, b) => hits[a] - hits[b])[0];
// Что слабо. me: удары, которые переживёшь сейчас, сопротивления без предела и сами пределы.
function weakness(c, me) {
  if (!me.hits) return [];
  const low = weakest(me.hits), out = [];
  if (!c.hit) return [`${c.charm ? "" : "Причину не знаю. "}Слабее всего у тебя ${BLOW[low]}: больше ${number(me.hits[low])} за раз не переживёшь.`];
  const hit = me.hits[c.hit], under = Object.keys(BLOW).filter((k) => me.hits[k] < hit).map((k) => BLOW[k]);
  if (c.slow) { if (c.life) out.push(`Здоровья у тебя ${number(me.life)}.`); }
  else out.push(`Больше ${number(hit)} за раз не переживёшь${low === c.hit || hit <= me.hits[low] * 1.05 ? ", это твоё самое слабое место" : under.length > 2 ? ", это одно из твоих крепких мест" : `. Слабее у тебя только ${under.join(" и ")}`}.`);
  if (RES[c.hit]) { const cap = me.caps?.[c.hit] ?? 75, r = me.resists[c.hit]; out.push(r < cap ? `Сопротивление ${RES[c.hit][1]} ${Math.round(r)}% из ${cap}%, не хватает ${Math.round(cap - r)}%.` : `Сопротивление ${RES[c.hit][1]} уже на пределе, дальше поможет здоровье.`); }
  return out;
}
// Вещи, с которыми этот удар станет не так страшен. Сначала свои, потом просмотренные без отметки, потом чужие.
const RANK = (s) => (owned(s) ? 0 : s.have === "shop" ? 2 : 1);
function swaps(key, life, ranked) {
  const list = ranked.flatMap((s) => {
    const e = s.compare?.exact;
    if (!e?.was?.hits || !e.now?.hits || e.broken?.length || s.need || bar(e).hard || !s.compare.place) return [];
    const gain = (life ? e.now.life / e.was.life - 1 : e.now.hits[key] / e.was.hits[key] - 1) * 100, damage = e.damage || 0, { soft } = bar(e);
    return gain >= LEAST && damage > -COSTLY && (e.life || 0) > -WORSE ? [{ id: s.id, name: s.name, slot: s.slot, place: s.compare.place, rank: RANK(s), price: s.price || null, stall: !!s.stall, gain, damage, text: `${life ? "здоровье" : `запас против ${FROM[key]}`} ${pct(gain)}${Math.abs(damage) >= 1 ? `, урон ${pct(damage)}` : ""}${soft ? `, но ${soft}` : ""}` }] : [];
  });
  // Своя вещь идёт первой, даже если чужая чуть лучше: её можно надеть прямо сейчас. С одного места берём одну.
  const places = new Set();
  return list.sort((a, b) => a.rank - b.rank || (b.gain + Math.min(b.damage, 0)) - (a.gain + Math.min(a.damage, 0))).filter((x) => !places.has(x.place) && places.add(x.place)).slice(0, 3);
}
// Оберег именно от этого: надет, лежит у игрока или его надо найти.
function charmFor(name, worn, seen, charms) {
  if (!name || charms === 0) return null;
  const ru = BASES[name].ru, on = worn.find((w) => w.slot === "charm" && baseOf(w) === name);
  if (on) return { state: "worn", text: `Оберег от этого уже надет: «${on.name}».` };
  const mine = seen.filter((s) => s.item.slot === "charm" && baseOf(s.item) === name && !["sold", "gone", "reforged"].includes(s.have)).sort((a, b) => RANK(a) - RANK(b))[0];
  return mine ? { state: "have", id: mine.id, name: mine.item.name, slot: "charm", text: RANK(mine) ? "Ты уже видел такой оберег" : "У тебя есть оберег от этого" } : { state: "find", text: `Поищи «${ru}»: он срабатывает именно на это.` };
}
// deaths: прошлые смерти этого персонажа, [{ cause, at }].
function explain(cause, { me, ranked, worn, seen, charms, deaths = [] }) {
  const c = CAUSES[cause];
  if (!c) return null;
  const key = c.hit || (me.hits && weakest(me.hits)), list = key ? swaps(key, !!c.life, ranked) : [], charm = charmFor(c.charm, worn, seen, charms);
  const recent = deaths.slice(-LAST), same = recent.filter((d) => d.cause === cause).length;
  const find = list.length ? "" : !me.hits ? "" : c.life ? "Среди твоих вещей замены нет. Ищи здоровье." : RES[key] && me.resists[key] < (me.caps?.[key] ?? 75) ? `Среди твоих вещей замены нет. Ищи сопротивление ${RES[key][1]} и здоровье.` : `Среди твоих вещей замены нет. Ищи здоровье${key === "physical" ? ", броню или уклонение" : ""}.`;
  return { cause, name: c.name, weak: weakness(c, me), tip: c.tip || "", charm, list, find, waiting: !me.hits, often: cause !== "unknown" && same > 1 ? `${same} из последних ${recent.length} смертей от этого.` : "" };
}
const clean = (raw) => (Array.isArray(raw) ? raw.filter((d) => d && Object.hasOwn(CAUSES, d.cause) && Number.isFinite(d.at)).map(({ cause, at }) => ({ cause, at })).slice(-KEEP) : []);
module.exports = { CAUSES, explain, clean, KEEP };
