"use strict";
const { coins } = require("./appraise");
// Что из просмотренного у игрока на самом деле есть. Отмечает он сам: сундук и торговлю программа не видит и не угадывает.
const HAVE = { yes: "Есть у меня", stash: "В сундуке", later: "На будущее", shop: "На торговле", sold: "Продано", gone: "Выброшено", reforged: "Перекована" };
// То же на карточке, где программа говорит с игроком.
const SAY = { yes: "есть у тебя", stash: "в сундуке", later: "на будущее", shop: "на торговле", sold: "продано", gone: "выброшено", reforged: "перекована" };
const OWN = new Set(["yes", "stash", "later"]), LOST = new Set(["sold", "gone", "reforged"]);
const owned = (s) => OWN.has(s.have), lost = (s) => LOST.has(s.have);
const LIMIT = 200, SHOP = 60, GOODS = 120, STALLS = 80; // вещи с торговли живут в своём пределе, чтобы страница с сайта не вытеснила просмотренное в игре
// Вещи торговцев в игре (stall) тоже отдельно: за один обход их бывает больше сотни.
// SHOP: сколько берём с одной страницы. GOODS: сколько помним со всех, набор собирают с нескольких страниц.

// Отметить записи. by: "wear", если это сделала отметка «надето»; такую снимаем вместе с ней. Свою отметку игрока она не трогает.
function put(seen, ids, have, by = "", time = Date.now()) {
  const on = new Set(ids);
  return seen.map((s) => {
    if (!on.has(s.id) || (by && owned(s))) return s;
    const { have: a, haveAt: b, haveBy: c, stall: d, ...rest } = s;
    return HAVE[have] ? { ...rest, have, haveAt: time, ...(by ? { haveBy: by } : {}) } : rest;
  });
}
// Отменили отметку «надето»: вещь могла и не быть твоей.
const release = (seen, id) => seen.map((s) => (s.id === id && s.haveBy === "wear" ? put([s], [id], "")[0] : s));

// Предел истории. Отмеченные и надетые не вытесняются никогда, первыми уходят проданные, потом самые старые без отметки.
function trim(all, worn = () => false, limit = LIMIT, goods = GOODS) {
  const shop = all.filter((s) => s.have === "shop"), old = (list, most) => list.filter((s, i) => i < list.length - most && !worn(s)), stale = new Set([...old(shop.filter((s) => !s.stall), goods), ...old(shop.filter((s) => s.stall), STALLS)]), seen = all.filter((s) => s.have !== "shop"), extra = seen.length - limit;
  if (extra <= 0) return stale.size ? all.filter((s) => !stale.has(s)) : all;
  const free = seen.slice(0, -1).filter((s) => !owned(s) && !worn(s)), gone = new Set([...free.filter(lost), ...free.filter((s) => !lost(s))].slice(0, extra));
  return all.filter((s) => !gone.has(s) && !stale.has(s));
}
const clean = (s) => (s.have == null || HAVE[s.have] ? s : put([s], [s.id], "")[0]);
const count = (seen) => ({ all: seen.length, have: seen.filter((s) => s.have === "yes").length, stash: seen.filter((s) => s.have === "stash").length, later: seen.filter((s) => s.have === "later").length, lost: seen.filter(lost).length, unknown: seen.filter((s) => !s.have).length });

// Цена словами: коротко, для строк совета.
const askText = (a) => coins(a.amount, a.currency);
// Где лежит чужая вещь и сколько за неё просят.
const where = (x) => `${x.stall ? "у торговца" : "на торговле"}${x.ask ? ` за ${askText(x.ask).replace("сфера", "сферу")}` : ""}`;
module.exports = { askText, where, HAVE, SAY, LIMIT, SHOP, GOODS, STALLS, owned, lost, put, release, trim, clean, count };
