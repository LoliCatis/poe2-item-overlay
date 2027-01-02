"use strict";
// Поиск замены на сайте торговли. Программа к сайту не обращается: адрес поиска и есть сам поиск (JSON, gzip, base64url),
// мы только собираем его, а открывает страницу игрок. Покупает и пишет продавцу тоже он.
// Сайт умеет складывать свойства с весами. Вес здесь это польза одного очка свойства этому персонажу, её измерил движок,
// поэтому ищем не «больше свойств», а «больше пользы». 100 очков это находка из прикидки «Что искать».
const { gzipSync } = require("zlib");
const TIERS = require("./data/tiers.json");
const { stats: STATS } = require("./data/trade.json");
const { slotKey } = require("./judge");
const { gain } = require("./exact");
const { COMFORT } = require("./build");

const SITE = "https://www.pathofexile.com/trade2/search/poe2/";
// Сайт прибавляет к здоровью ещё и силу: одна сила это две единицы здоровья. Проверено на сайте 2027-01-02, кольцо с +26 к силе.
const LIFE = "# to maximum Life", STR = "# to Strength", PER_STR = 2;
const LEAGUE = "Conquerors of Wraeclast"; // пока не загрузили цены, своей лиги программа не знает
const CATEGORY = { ring: "accessory.ring", amulet: "accessory.amulet", belt: "accessory.belt", body_armour: "armour.chest", helmet: "armour.helmet", gloves: "armour.gloves", boots: "armour.boots", quiver: "armour.quiver", bow: "weapon.bow" };
// Сайт отказывает слишком тяжёлым запросам: пользы от пятнадцатого свойства всё равно нет.
const MOST = 14, CAP = 75;
// Программа не видит, сколько нашёл сайт, поэтому условия ослабляет игрок, по одной ступени за нажатие.
// share: какую долю пути от надетой до находки вещь должна закрыть. res: держать ли стихию у предела. any: не только мгновенный выкуп.
// Проверено на сайте 2027-01-02, кольцо: первая ступень пустая, последняя больше 10 000 вещей. Сайт ставит дешёвые вперёд, поэтому начинаем со строгого.
const STEPS = [{ share: 0.4, res: true }, { share: 0.4, res: false }, { share: 0.15, res: false }, { share: 0, res: false, any: true }];
const MONEY = { exalted: "экзальты", div: "дивайны" };

const idOf = (ref, slot) => { const s = STATS[ref]; return Array.isArray(s) ? s[s[2].includes(slot) ? 0 : 1] : s || null; };
const ELEMENTS = { fire: "#% to Fire Resistance", cold: "#% to Cold Resistance", lightning: "#% to Lightning Resistance" };
const ALL_RES = "#% to all Elemental Resistances", ALL_ATTR = "# to all Attributes";
const ATTRS = { str: "# to Strength", dex: "# to Dexterity", int: "# to Intelligence" };
// Сколько свойства на вещи. Для сравнения руны не считаем, у новой будут свои. Для обязательного считаем: старые пропадут.
const ATTR_NAMES = { str: "силы", dex: "ловкости", int: "интеллекта" };
function has(item, ref, runes = false) {
  const wide = Object.values(ELEMENTS).includes(ref) ? ALL_RES : Object.values(ATTRS).includes(ref) ? ALL_ATTR : null;
  return item.mods.filter((m) => (runes || !m.rune) && (m.ref === ref || m.ref === wide)).reduce((n, m) => n + m.value, 0);
}
const RUN = "#% increased Movement Speed";
const round = (n, k) => Math.round(n * k) / k;

// place: строка из exact.room() с пользой каждого свойства. item: что сейчас на этом месте. now: персонаж. drop: сколько стихий снимет игра после кампании.
function searchFor({ slot, worth = {} }, item, { now, focus, keep = [], drop = 0, budget = 0, money = "exalted", rates = null, step = 0 }) {
  if (!CATEGORY[slot] || !item) return null;
  const table = TIERS.slots[slotKey(item)] || {};
  const good = Object.entries(worth).map(([ref, e]) => ({ ref, id: idOf(ref, slot), g: gain(e, focus), at: e.at, type: table[ref]?.type }))
    // «Ко всем стихиям» и «ко всем характеристикам» сайт уже сложил в каждую по отдельности: взять их ещё раз значит посчитать дважды.
    .filter((x) => x.id && x.at > 0 && x.g >= 0.1 && x.ref !== ALL_RES && x.ref !== ALL_ATTR).sort((a, b) => b.g - a.g).slice(0, MOST);
  if (!good.length) return null;
  const top = (type) => good.filter((x) => x.type === type).slice(0, 2), find = [...top("prefix"), ...top("suffix")].reduce((n, x) => n + x.g, 0);
  if (!(find > 0)) return null;
  // Польза силы у движка уже включает здоровье от неё. Раз сайт считает это здоровье сам, у силы оставляем только остальное.
  const k = 100 / find, point = (ref) => { const x = good.find((v) => v.ref === ref); return x ? k * x.g / x.at : 0; };
  const weigh = (ref) => point(ref) - (ref === STR ? Math.min(point(STR), PER_STR * point(LIFE)) : 0), count = (ref) => has(item, ref) + (ref === LIFE ? PER_STR * has(item, STR) : 0);
  const weights = good.map((x) => ({ id: x.id, value: { weight: round(weigh(x.ref), 1000) } })).filter((x) => x.value.weight > 0);
  const worn = good.reduce((n, x) => n + weigh(x.ref) * count(x.ref), 0);
  const how = STEPS[step] || STEPS[0], min = Math.round(worn + Math.max(how.share ? 5 : 1, (100 - worn) * how.share));

  const must = [], notes = [], need = (ref, v) => must.push({ id: idOf(ref, slot), value: { min: Math.floor(v) } });
  // Руны здесь считаем: они уйдут вместе с вещью.
  // Дух держит включённые умения: вещь беднее духом выключит одно из них.
  const spirit = has(item, "# to Spirit", true);
  if (spirit > 0) { need("# to Spirit", spirit); notes.push(`дух не меньше ${spirit}`); }
  // Сверх предела стихия пользы не даёт, и вес у неё ноль. Но снимешь вещь, и окажешься ниже предела: столько новая должна вернуть.
  if (how.res) for (const [el, ref] of Object.entries(ELEMENTS)) {
    const cap = now.caps?.[el] ?? CAP, own = has(item, ref, true), spare = now[el] - drop - cap;
    if (now[el] >= cap && own > 0 && own - Math.max(0, spare) >= 1) { const v = Math.floor(own - Math.max(0, spare)); need(ref, v); notes.push(`${{ fire: "огонь", cold: "холод", lightning: "молния" }[el]} не меньше ${v}%`); }
  }
  // Скорость бега урон и живучесть не видят, веса у неё нет. Без условия поиск предлагал бы сапоги, в которых ты ползёшь.
  const run = has(item, RUN);
  if (run > 0) { need(RUN, run); notes.push(`скорость бега не меньше ${run}%`); }
  // Что игрок просил не терять. Держим только на первой ступени: вместе с остальным условие очень строгое.
  if (how.res) for (const { id, name, refs } of COMFORT) if (id !== "run" && keep.includes(id)) for (const ref of refs) { const v = has(item, ref); if (v > 0 && idOf(ref, slot)) { need(ref, v); notes.push(`${name.toLowerCase()} не меньше ${round(v, 10)}`); } }
  const lends = Object.entries(ATTRS).map(([a, ref]) => [a, has(item, ref, true)]).filter(([, v]) => v > 0);
  // Без этой вещи ловкости может не хватить остальным: столько новая обязана вернуть.
  for (const [a, own] of lends) { const lack = Math.ceil((now.needs?.[a] || 0) - (now[a] - own)); if (lack > 0 && lack <= own) { need(ATTRS[a], lack); notes.push(`${ATTR_NAMES[a]} не меньше ${lack}`); } }
  // Силу, ловкость и интеллект не ограничиваем: на кольце таких требований нет вовсе, и условие «не больше» может отсечь все вещи. Их видно на самой вещи.
  const req = now.level > 0 && now.level < 80 ? { lvl: { max: Math.floor(now.level) } } : null;
  const filters = { type_filters: { filters: { category: { option: CATEGORY[slot] }, rarity: { option: "nonunique" } } }, ...(req ? { req_filters: { filters: req } } : {}) };
  // Без валюты сайт сам сравнивает любые цены, считая их в экзальтах.
  const inEx = money === "div" ? (rates?.exalted ? budget * rates.exalted : null) : budget;
  if (budget > 0) filters.trade_filters = { filters: { price: inEx ? { max: round(inEx, 10) } : { max: budget, option: "divine" } } };
  const query = { status: { option: how.any ? "any" : "securable" }, stats: [{ type: "weight", value: { min }, filters: weights }, ...(must.length ? [{ type: "and", filters: must }] : [])], filters };
  return { query, min, worn: Math.round(worn), must: notes, lends: lends.map(([a, v]) => `${ATTR_NAMES[a]} ${v}`) };
}

function encode(query) {
  const z = gzipSync(JSON.stringify(query), { level: 9 });
  z[8] = 0; z[9] = 10; // такую же шапку ставит сам сайт
  return z.toString("base64url");
}
const linkOf = (query, league) => `${SITE}${encodeURIComponent(league || LEAGUE)}/${encode(query)}`;
// Цена, которую сайт дописывает к скопированной вещи: «Note: ~b/o 5 exalted». Это просьба продавца, а не сделка.
// На прилавке игрока цена бывает и словами: «4x Сфера хаоса».
const STALL = { "сфера хаоса": "chaos", "chaos orb": "chaos", "сфера возвышения": "exalted", "exalted orb": "exalted", "божественная сфера": "divine", "divine orb": "divine" };
const STALL_LINE = new RegExp(`^(?:[^:\\n]{1,20}:\\s*)?(\\d+)\\s*[xх×]?\\s*(${Object.keys(STALL).join("|")})\\s*$`, "im");
function stallAsk(text) {
  const m = STALL_LINE.exec(String(text));
  return m && +m[1] > 0 ? { amount: +m[1], currency: STALL[m[2].toLowerCase()], firm: true } : null;
}
// Сама строка цены для журнала. Имени продавца и чужого текста в ней нет.
const priceLine = (text) => (/~(?:b\/o|price)\s+[\d.,/]+\s+[a-z-]+/i.exec(String(text)) || STALL_LINE.exec(String(text)) || [""])[0].trim();
function askOf(text) {
  const m = String(text).match(/~(b\/o|price)\s+(\d+(?:[.,]\d+)?)(?:\/(\d+(?:[.,]\d+)?))?\s+([a-z][a-z-]*)/i), n = (s) => parseFloat(s.replace(",", "."));
  const amount = m && n(m[2]) / (m[3] ? n(m[3]) : 1);
  return m && amount > 0 && Number.isFinite(amount) ? { amount: round(amount, 1000), currency: m[4].toLowerCase(), firm: m[1].toLowerCase() === "price" } : stallAsk(text);
}
// В экзальтах, чтобы сравнивать. Курса нет или валюта редкая: честно не знаем.
const ORBS = { regal: "Regal Orb", vaal: "Vaal Orb", alch: "Orb of Alchemy", annul: "Orb of Annulment", aug: "Orb of Augmentation", transmute: "Orb of Transmutation", chance: "Orb of Chance", mirror: "Mirror of Kalandra" };
function inExalted(ask, rates, priceOf = () => null) {
  if (!ask) return null;
  if (ask.currency === "exalted") return ask.amount;
  if (!(rates?.exalted > 0)) return null;
  if (ask.currency === "divine") return ask.amount * rates.exalted;
  if (ask.currency === "chaos") return rates.chaos > 0 ? ask.amount * rates.exalted / rates.chaos : null;
  const p = ORBS[ask.currency] && priceOf(ORBS[ask.currency]);
  return p?.div > 0 ? ask.amount * p.div * rates.exalted : null;
}
// Из одного копирования может прийти и несколько вещей, если игрок собрал их текст вместе.
const itemsIn = (text) => String(text || "").replace(/^\uFEFF/, "").split(/^(?=\s*(?:Item Class|Класс предмета):\s)/m).filter((t) => /^\s*(?:Item Class|Класс предмета):\s/.test(t));
module.exports = { searchFor, linkOf, askOf, priceLine, inExalted, itemsIn, MONEY, SITE, CATEGORY, STEPS };
