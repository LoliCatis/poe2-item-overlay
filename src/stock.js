"use strict";
// Что из просмотренного у игрока на самом деле есть. Отмечает он сам: сундук и торговлю программа не видит и не угадывает.
const HAVE = { yes: "Есть у меня", stash: "В сундуке", later: "На будущее", shop: "На торговле", sold: "Продано", gone: "Выброшено", reforged: "Перекована" };
// То же на карточке, где программа говорит с игроком.
const SAY = { yes: "есть у тебя", stash: "в сундуке", later: "на будущее", shop: "на торговле", sold: "продано", gone: "выброшено", reforged: "перекована" };
const OWN = new Set(["yes", "stash", "later"]), LOST = new Set(["sold", "gone", "reforged"]);
const owned = (s) => OWN.has(s.have), lost = (s) => LOST.has(s.have);
const LIMIT = 200;

// Отметить записи. by: "wear", если это сделала отметка «надето»; такую снимаем вместе с ней. Свою отметку игрока она не трогает.
function put(seen, ids, have, by = "", time = Date.now()) {
  const on = new Set(ids);
  return seen.map((s) => {
    if (!on.has(s.id) || (by && owned(s))) return s;
    const { have: a, haveAt: b, haveBy: c, ...rest } = s;
    return HAVE[have] ? { ...rest, have, haveAt: time, ...(by ? { haveBy: by } : {}) } : rest;
  });
}
// Отменили отметку «надето»: вещь могла и не быть твоей.
const release = (seen, id) => seen.map((s) => (s.id === id && s.haveBy === "wear" ? put([s], [id], "")[0] : s));

// Предел истории. Отмеченные и надетые не вытесняются никогда, первыми уходят проданные, потом самые старые без отметки.
function trim(seen, worn = () => false, limit = LIMIT) {
  const extra = seen.length - limit;
  if (extra <= 0) return seen;
  const free = seen.slice(0, -1).filter((s) => !owned(s) && !worn(s)), gone = new Set([...free.filter(lost), ...free.filter((s) => !lost(s))].slice(0, extra));
  return seen.filter((s) => !gone.has(s));
}
const clean = (s) => (s.have == null || HAVE[s.have] ? s : put([s], [s.id], "")[0]);
const count = (seen) => ({ all: seen.length, have: seen.filter((s) => s.have === "yes").length, stash: seen.filter((s) => s.have === "stash").length, later: seen.filter((s) => s.have === "later").length, lost: seen.filter(lost).length, unknown: seen.filter((s) => !s.have).length });

module.exports = { HAVE, SAY, LIMIT, owned, lost, put, release, trim, clean, count };
