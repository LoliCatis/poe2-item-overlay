"use strict";
// Рыночный раздел карточки. Отвечает отдельно от оценки «для тебя»: сколько это стоит, если цена подтверждена, и кому ещё нужно.
// Цены берёт market.js, ценность без цены value.js. Своих чисел здесь нет.
const { worth, warn, baseOf } = require("./value");
const { exactly } = require("./english");
const { say } = require("./market");

const DEAR = 1, SELL = 5; // от дивайна вещь дорогая; от пяти экзальтов её уже есть смысл нести игрокам, а не торговцу
const COIN = { chaos: ["сфера хаоса", "сферы хаоса", "сфер хаоса"], exalted: ["экзальт", "экзальта", "экзальтов"], divine: ["дивайн", "дивайна", "дивайнов"] };
const near = (n) => String(n >= 10 ? Math.round(n) : Math.round(n * 10) / 10).replace(".", ",");
const coins = (n, unit) => { const t = near(n), f = COIN[unit]; if (!f) return `${t} ${unit}`; return `${t} ${/,/.test(t) ? f[1] : many(Number(t), ...f).split(/\s/).slice(1).join(" ")}`; };
// Цена продавца. Переплатой её не называем: у одной уникальной бывают разные варианты, а цена в снимке на всех одна.
function against(ask, asked) {
  if (!ask || !COIN[ask.currency]) return null;
  return { text: `просят ${coins(ask.amount, ask.currency)}${ask.currency !== "exalted" && asked != null ? `, это ${coins(asked, "exalted")}` : ""}` };
}
const clock = (at, now) => { const h = Math.floor((now - at) / 3600e3); return h < 1 ? "меньше часа назад" : h < 48 ? `${h} ч назад` : `${Math.floor(h / 24)} дн. назад`; };
const many = (n, one, few, much) => `${n.toLocaleString("ru")} ${n % 10 === 1 && n % 100 !== 11 ? one : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? few : much}`;
// Ступень по цене. Слабым данным не верим: дешёвой из-за пары объявлений вещь не называем.
function level(div, rates, shaky) {
  if (div >= DEAR) return { label: "Дорогая", tone: "top", keep: true };
  if (div * (rates?.exalted || 0) >= SELL) return { label: "Чего-то стоит", tone: "good", keep: true };
  return shaky ? { label: "Похоже, дешёвая", tone: "mid", keep: false } : { label: "Дешёвая", tone: "mid", keep: false };
}
// Насколько верить цене. Одна причина, самая важная.
const doubt = (p) => (p.old ? "цена старая, проверь" : p.loose ? "основу не узнал, поэтому назван разброс" : p.few ? (p.source === "trade" ? "сделок мало, цена примерная" : "объявлений мало, цена примерная") : "");
const sureOf = (p) => (p.old || p.loose || p.few || p.unsure ? "low" : p.source === "trade" ? "high" : "mid");

// Вещь, которую надевают.
function appraise(item, market, now = Date.now(), ask = null, asked = null) {
  const w = worth(item);
  if (!w) return null;
  const rates = market?.rates(), view = { label: w.label, tone: w.tone, keep: w.keep, warn: warn(w), why: w.why, good: w.good.map(({ text, mark }) => ({ text, mark })), builds: w.builds, craft: w.craft, price: null, rules: w.rules, ...(w.brief ? { brief: true } : {}) };
  if (item.rarity !== "unique" || item.unidentified) return { ...view, ask: against(ask, asked), note: w.keep ? "Точной цены редких вещей у меня нет, сравни похожие на рынке" : w.brief ? "Цен редких самоцветов у меня нет, сужу по сочетанию свойств" : "" };
  // Основу берём только дословно: «Runemastered» стоит в десятки раз дороже обычной.
  const en = item.name && exactly(item.name), base = baseOf(item, true), p = en && market?.uniqueOf(en, base?.en);
  if (!p) return { ...view, ask: against(ask, asked), why: "цены на неё у меня нет", note: "" };
  const inChaos = p.high < DEAR && rates?.chaos > 0 ? p.high * rates.chaos : null;
  const l = level(p.high, rates, p.few || p.old || p.loose), notes = [doubt(p)];
  if (item.corrupted) notes.push("осквернённая стоит иначе");
  if (p.unsure) notes.push("лигу цены сверить пока не с чем");
  // В коротком виде тоже: дешёвая в среднем уникальная с лучшими числами бывает дорогой.
  notes.push("с лучшими числами бывает дороже");
  return { ...view, ...l, warn: l.keep ? "Не продавай торговцу" : "", why: "", sure: sureOf(p), ask: against(ask, asked),
    chaos: inChaos == null ? "" : inChaos < 1 ? "меньше 1 хаоса" : `${near(inChaos)} хаоса`,
    price: { text: p.loose ? say(p.low, rates, p.high) : `примерно ${say(p.div, rates)}`, sub: `просят игроки, ${many(p.listed, "объявление", "объявления", "объявлений")}, ${clock(p.at, now)}` },
    note: notes.filter(Boolean).join(", "), more: "Это цена обычной такой вещи, своих чисел твоей она не учитывает", source: "poe.ninja", league: p.league };
}
// Валюта, руны, сущности, камни. Путевой камень со свойствами на обмене не продают, у него цены нет.
function appraiseLoot(thing, market, now = Date.now()) {
  const names = [thing.en, thing.name].filter(Boolean), p = names.map((n) => market?.priceOf(n)).find(Boolean), rates = market?.rates();
  if (!p || (thing.kind === "map" && !thing.plain)) return thing.kind === "map" ? null : { label: "Цены нет", tone: "unknown", keep: false, warn: "", good: [], builds: [], price: null, why: market?.state().off ? "цены из интернета выключены" : market?.state().at ? "на обмене за последние часы её не продавали" : "цены ещё не загрузились" };
  const n = thing.stack > 1 ? thing.stack : 1, l = level(p.div * n, rates, p.few || p.old), spread = p.high > p.low * 1.3;
  return { ...l, warn: "", good: [], builds: [], why: "", sure: sureOf(p),
    price: { text: n > 1 ? `${say(p.div * n, rates)} за ${n} шт.` : `примерно ${say(p.div, rates)}`, sub: `${n > 1 ? `1 шт.: ${say(p.div, rates)}, ` : ""}сделки за ${p.hours} ч: ${many(p.sold, "штука", "штуки", "штук")}, ${clock(p.at, now)}` },
    note: doubt(p), more: spread ? `Обычно отдают за ${say(p.low, rates, p.high)}` : "", source: "обмен игры", league: p.league };
}
module.exports = { coins, appraise, appraiseLoot };
