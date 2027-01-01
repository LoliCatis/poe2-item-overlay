"use strict";
// Вещи, на которых игрок нажал клавишу: какую надеть, какую оставить, какая не нужна.
const { judge, sameItem } = require("./judge");

const LIMIT = 200;
const TONE = { "Надень": "top", "Лучшая": "good", "Норм": "mid", "Придержи": "mid", "Реши сам": "unknown", "Не нужна": "trash" };

// Редкую вещь узнаём по имени: после перековки это она же, старая запись не нужна.
const again = (a, b) => (a.rarity === "rare" && b.rarity === "rare" ? a.slot === b.slot && a.name === b.name && a.base === b.base : sameItem(a, b));

function remember(seen, item, time = Date.now()) {
  const id = Math.max(0, ...seen.map((s) => s.id)) + 1;
  return [...seen.filter((s) => !again(s.item, item)), { id, time, item }].slice(-LIMIT);
}

function clean(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.filter((s) => s && Number.isInteger(s.id) && s.item && typeof s.item.slot === "string" && typeof s.item.name === "string"
    && Array.isArray(s.item.mods) && Array.isArray(s.item.unknown) && s.item.props && s.item.requires).slice(-LIMIT);
}

function advise(x, best, full) {
  const { r } = x, verdict = r.compare?.verdict;
  const behind = best && best !== x && best.value >= x.value ? `есть лучше: ${best.item.name}` : "";
  if (r.score == null || r.compare?.unsure) return ["Реши сам", r.compare?.unsure || "уникальную вещь по баллам не сравнить"];
  if (verdict === "worse") return ["Не нужна", "хуже надетой"];
  if (verdict === "same") return behind ? ["Не нужна", behind] : ["Норм", "примерно как надетая"];
  if (r.need) return behind ? ["Не нужна", behind] : ["Придержи", r.need.toLowerCase()];
  if (verdict === "better") return behind ? ["Норм", `лучше надетой, но ${behind}`] : ["Надень", "лучше надетой"];
  if (behind) return ["Не нужна", behind];
  if (full) return ["Надень", "этот слот пустой"];
  return r.grade === "trash" ? ["Не нужна", "слабая для твоего билда"] : ["Лучшая", "из просмотренных"];
}

// Внутри слота порядок такой: лучше надетой, под вопросом, как надетая, хуже.
const ORDER = { better: 0, same: 2, worse: 3 };

// full: известно всё надетое. Без билда пустой слот значит только «ещё не отмечено».
function rank(seen, profile, worn, full = false) {
  const slots = new Map();
  for (const { id, item } of seen) {
    if (worn.some((w) => sameItem(w, item))) continue;
    const r = judge(item, profile, worn);
    if (r.error) continue;
    const x = { id, item, r, value: (item.slot === "bow" && r.dpsValue) || r.score || 0 };
    slots.set(item.slot, [...(slots.get(item.slot) || []), x]);
  }
  return [...slots.values()].flatMap((list) => {
    list.sort((a, b) => b.value - a.value || a.id - b.id);
    const best = list.find((x) => x.r.score != null && !x.r.need);
    return list.map((x) => {
      const [advice, why] = advise(x, best, full);
      const order = advice === "Реши сам" ? 1 : ORDER[x.r.compare?.verdict] ?? 0;
      return { ...x.r, id: x.id, advice: { label: advice, why, tone: TONE[advice] }, order };
    }).sort((a, b) => a.order - b.order);
  });
}

module.exports = { remember, clean, rank };
