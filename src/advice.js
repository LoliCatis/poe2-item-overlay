"use strict";
// Насколько верить расчёту и какими словами об этом говорить. Твёрдо советуем, только когда движок понял всё.
const { COMFORT } = require("./build");
const { toEnglish } = require("./english");

const WORDS = {
  high: { better: "Надень", worse: "Хуже надетой" },
  medium: { better: "Вероятно лучше", worse: "Вероятно хуже" },
  low: { better: "Предварительно интересно", worse: "Похоже, хуже" },
};
const TONE = {
  "Надень": "top", "Вероятно лучше": "good", "Предварительно интересно": "mid", "Норм": "mid", "Придержи": "mid", "На потом": "good", "Спорная замена": "mid", "Недостаточно данных": "unknown",
  "Не нужна": "trash", "Не надевай": "trash", "Хуже надетой": "trash", "Вероятно хуже": "trash", "Похоже, хуже": "trash",
  "Рискованно": "trash",
  "Вставь": "top", "Вероятно поможет": "good", "Не вставляй": "trash", "Не нужен": "trash",
};
// Движок называет непонятое по-английски, а игроку показываем строку с самой вещи.
function own(item, missed) {
  const lines = toEnglish(item)?.mods || [];
  return missed.map((line) => item.mods[lines.findIndex((list) => list.includes(line))]?.text || line);
}
const quickLevel = () => ({ level: "low", text: "быстрая оценка по статам, урон не посчитан" });

// Высокая: понято всё. Средняя: не понято одно свойство этой вещи или что-то из надетого. Низкая: расчёт есть, но опираться на него рано.
function levelOf(item, exact) {
  if (!exact) return quickLevel();
  if (exact.error) return { level: "low", text: "урон посчитать не вышло, оценка по статам" };
  const old = item.v ? "" : ". Запись старая: нажми на вещь ещё раз";
  const missed = exact.missed.length && `движок не понял: «${own(item, exact.missed).join("», «")}»`;
  if (!exact.exact) return { level: "low", text: `у Path of Building вещь вышла не такой, как в игре${old}` };
  if (missed) return { level: exact.missed.length > 1 || item.rarity === "unique" ? "low" : "medium", text: missed + old };
  if (exact.wornMissed) return { level: "medium", text: `на надетых вещах движок не понял свойств: ${exact.wornMissed}` };
  const checked = ["phys", "ele", "evasion", "armour", "es"].some((k) => item.props[k]);
  return { level: "high", text: checked ? "все свойства поняты, числа вещи сошлись с игрой" : "все свойства поняты" };
}

const SMALL_GAIN = 5; // ради меньшей прибавки терять заметное свойство спорно
const show = (n) => String(Math.round(Math.abs(n) * 10) / 10).replace(".", ",");
// Что меняется кроме урона и живучести: было, стало и на сколько упало.
function comfort(view, e) {
  return COMFORT.map(({ id, name, field, unit = "" }) => {
    const own = view.comfort?.find((x) => x.id === id), was = field && e?.was?.[field], now = field && e?.now?.[field];
    const real = was != null && now != null && was !== false;
    const [from, to] = real ? [was, now] : own ? [own.from, own.to] : [0, 0];
    if (Math.abs(from - to) < 0.005) return null;
    return { id, name, unit: id === "run" || (!real && field) ? "%" : unit, from, to, drop: id === "run" ? from - to : from > 0 ? (1 - to / from) * 100 : 0 };
  }).filter(Boolean);
}
// Заметные потери, которых не видно в уроне и живучести.
const losses = (view, e) => [...comfort(view, e).filter((x) => x.drop > 0.5 && (["speed", "run", "arrows"].includes(x.id) ? x.drop >= 1 : x.drop >= 50)).map((x) => x.name.toLowerCase()), ...(view.special?.length ? ["особое свойство"] : [])];
// Замена лучше по числам, но за неё просят то, что в них не видно. Возвращает причину или пустую строку.
function contest(view, e, profile) {
  const lost = comfort(view, e).filter((x) => x.drop > 0.5), name = (x) => x.name.toLowerCase();
  const pinned = lost.filter((x) => profile.keep?.includes(x.id));
  if (pinned.length) return `упадёт ${pinned.map(name).join(", ")}, а ты просил не терять`;
  const up = Math.max(e.damage || 0, e.life || 0);
  if (up >= SMALL_GAIN) return "";
  const gone = losses(view, e);
  return gone.length ? `прибавка всего ${show(up)}%, а потеряешь: ${gone.join(", ")}` : "";
}
// Сопротивления стихиям до и после: что провалится и закрывает ли вещь самое слабое место.
const ELEMENTS = { fire: "огонь", cold: "холод", lightning: "молния" }, WEAK = 45, SAFE = 60;
function holes(e) {
  if (e?.was?.fire == null) return { falls: [], weak: "" };
  const keys = Object.keys(ELEMENTS), low = keys.reduce((a, b) => (e.was[b] < e.was[a] ? b : a));
  return {
    falls: keys.filter((k) => e.now[k] <= e.was[k] - 8 && e.now[k] < SAFE).map((k) => `${ELEMENTS[k]} ${e.now[k]}%`),
    weak: e.was[low] < WEAK && e.now[low] < e.was[low] + 5 ? `Слабое место не закрывает: ${ELEMENTS[low]} ${e.was[low]}%` : "",
  };
}
module.exports = { holes, WORDS, TONE, levelOf, quickLevel, contest, comfort, losses };
