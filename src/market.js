"use strict";
// Рыночные цены: откуда берём, как храним и что о них можно сказать. Карточку они не задерживают: нет цены сейчас, дорисуем позже.
// Обмен (валюта, руны, сущности, камни) это сделки из официальной выгрузки игры. Уникальные это объявления с poe.ninja:
// сайт просит программы не ходить к нему с компьютеров игроков, поэтому снимок раз в час кладёт в репозиторий scripts/snapshot-uniques.js.
const fs = require("fs");
const DATA = require("./data/market.json");
const { prices, busiest, FEW } = require("./exchange");

const HOUR = 3600e3, HOURS = 3, RETRY = 5 * 60e3, TIMEOUT = 20e3, VERSION = 1;
const EXCHANGE = "https://web.poecdn.com/api/currency-exchange/poe2/";
const UNIQUES = "https://raw.githubusercontent.com/LoliCatis/poe2-item-overlay/market-data/uniques.json";
const OLD = { trade: 6 * HOUR, list: 24 * HOUR }; // старше этого цену показываем с предупреждением
const THIN = 5; // меньше стольких объявлений: цене верить рано

const ID = new Map(), key = (name) => String(name).toLowerCase().replace(/ё/g, "е").trim();
for (const [id, name] of Object.entries(DATA.goods)) { const k = key(name); ID.set(k, [...(ID.get(k) || []), id]); }
for (const [en, ru] of Object.entries(DATA.names)) if (!ID.has(key(ru)) && ID.has(key(en))) ID.set(key(ru), ID.get(key(en)));
const knows = (name) => ID.has(key(name)); // такое бывает на обмене

const plain = (x) => !!x && typeof x === "object" && !Array.isArray(x);
// Строка цены: [основа, цена в дивайнах, сколько объявлений]. Испорченную пропускаем, остальные остаются.
const goodRow = (x) => Array.isArray(x) && Number.isFinite(x[1]) && x[1] >= 0 && Number.isFinite(x[2]);
function goodUniques(u) {
  if (!plain(u) || !plain(u.items) || !Number.isFinite(u.at) || typeof u.league !== "string") return null;
  return { ...u, items: Object.fromEntries(Object.entries(u.items).map(([n, list]) => [n, Array.isArray(list) ? list.filter(goodRow) : []]).filter(([, list]) => list.length)) };
}
const goodTrade = (t) => (plain(t) && plain(t.goods) && plain(t.rates) && t.rates.exalted > 0 && t.rates.chaos > 0 && Number.isFinite(t.at) && typeof t.league === "string" ? t : null);

function createMarket({ file, version = "", get = globalThis.fetch, now = Date.now, changed = () => {}, log = () => {} }) {
  let trade = null, uniques = null, busy = null, failedAt = 0, off = false, listedAt = 0;
  try {
    const raw = JSON.parse(fs.readFileSync(file, "utf8"));
    if (raw.v === VERSION) { trade = goodTrade(raw.trade); uniques = goodUniques(raw.uniques); listedAt = Number(raw.listedAt) || 0; }
  } catch { /* ещё не загружали */ }

  async function load(url) {
    const r = await get(url, { headers: { "User-Agent": `PoE2-Item-Overlay/${version}` }, signal: AbortSignal.timeout(TIMEOUT) });
    if (!r.ok) throw new Error(`${r.status} ${new URL(url).host}`);
    return r.json();
  }
  const closed = () => Math.floor(now() / HOUR) * HOUR; // начало текущего часа: всё раньше него уже закрыто
  async function loadTrade() {
    const end = closed(), digests = [];
    for (let k = 1; k <= HOURS; k++) digests.push(await load(EXCHANGE + (end - k * HOUR) / 1000));
    const league = busiest(digests), got = prices(digests, league);
    if (!got) throw new Error("в выгрузке обмена нет курса валют");
    trade = { at: end, hours: HOURS, league, ...got };
  }
  async function loadUniques() {
    const got = goodUniques(await load(UNIQUES));
    if (!got) throw new Error("снимок цен уникальных не разобрать");
    uniques = got; listedAt = now();
  }
  const stale = () => !off && now() - failedAt >= RETRY && (!trade || trade.at < closed() || now() - listedAt >= HOUR);
  // Зовём когда угодно: лишний раз в сеть не пойдёт.
  function refresh() {
    if (busy || !stale()) return busy || Promise.resolve(false);
    const jobs = [[!trade || trade.at < closed(), loadTrade], [now() - listedAt >= HOUR, loadUniques]].filter(([need]) => need);
    busy = Promise.allSettled(jobs.map(([, run]) => run())).then((all) => {
      const bad = all.filter((x) => x.status === "rejected");
      failedAt = bad.length ? now() : 0;
      if (bad.length) log({ market: bad.map((x) => String(x.reason?.message || x.reason)) });
      if (bad.length === all.length) return false;
      try { fs.writeFileSync(`${file}.new`, JSON.stringify({ v: VERSION, trade, uniques, listedAt })); fs.renameSync(`${file}.new`, file); } catch (e) { log({ market: String(e.message) }); }
      return true;
    }).finally(() => { busy = null; }).then((ok) => { if (ok) changed(); return ok; });
    return busy;
  }

  // Цена товара обмена по английскому или русскому имени.
  function priceOf(name) {
    const ids = (trade && ID.get(key(name))) || [], list = ids.map((id) => trade.goods[id]).filter(Boolean);
    const p = list.sort((a, b) => b.sold - a.sold)[0];
    return p ? { ...p, hours: trade.hours, at: trade.at, league: trade.league, few: p.sold < FEW, old: now() - trade.at > OLD.trade, source: "trade" } : null;
  }
  // Уникальная вещь. Имя одно, а основ бывает несколько, и цена у них отличается в десятки раз. Основу не узнали: называем обе границы.
  function uniqueOf(name, base) {
    // Другая лига это другие цены: их не показываем вовсе.
    if (!uniques || (trade && uniques.league !== trade.league)) return null;
    const list = uniques.items[name];
    if (!list?.length) return null;
    const exact = list.filter((x) => x[0] === base), pick = exact.length ? exact : list;
    const sorted = [...pick].sort((a, b) => a[1] - b[1]), n = pick.reduce((s, x) => s + x[2], 0);
    return { div: sorted[0][1], low: sorted[0][1], high: sorted.at(-1)[1], listed: n, at: uniques.at, league: uniques.league, few: n < THIN, old: now() - uniques.at > OLD.list, loose: !exact.length && list.length > 1, unsure: !trade, source: "list" };
  }
  return {
    refresh, priceOf, uniqueOf,
    rates: () => trade?.rates || uniques?.rates || null,
    state: () => ({ league: trade?.league || uniques?.league || "", at: trade?.at || 0, busy: !!busy, off, failed: !!failedAt }),
    setOff: (x) => { off = x; },
  };
}

// --- Слова ---
const num = (n) => (n >= 100 ? Math.round(n) : n >= 10 ? Math.round(n * 2) / 2 : Math.round(n * 10) / 10);
const show = (n) => String(num(n)).replace(".", ",");
function word(n, one, few, many) {
  const x = num(n);
  if (!Number.isInteger(x)) return few;
  return x % 10 === 1 && x % 100 !== 11 ? one : x % 10 > 1 && x % 10 < 5 && (x % 100 < 10 || x % 100 > 20) ? few : many;
}
const MONEY = { div: ["дивайн", "дивайна", "дивайнов"], exalted: ["экзальт", "экзальта", "экзальтов"] };
// Дешевле дивайна считаем в экзальтах: их чаще всего и просят.
function say(div, rates, upTo) {
  const unit = div >= 1 || !rates ? "div" : "exalted", k = unit === "div" ? 1 : rates.exalted, a = div * k, b = upTo && upTo * k;
  if (b && show(a) !== show(b)) return `${show(a)}–${show(b)} ${word(b, ...MONEY[unit])}`;
  return a < 0.05 ? "меньше 0,1 экзальта" : `${show(a)} ${word(a, ...MONEY[unit])}`;
}

// Одна общая цена для всей программы. Подключает её main.js, остальным хватает priceOf.
let shared = null;
const use = (m) => { shared = m; };
module.exports = { createMarket, say, knows, use, priceOf: (name) => shared?.priceOf(name) || null, rates: () => shared?.rates() || null, UNIQUES, EXCHANGE };
