"use strict";
// Вещи, на которых игрок нажал клавишу: какую надеть, какую оставить, какая не нужна.
const { judge, sameItem } = require("./judge");

const { STAGES, ready } = require("./build");

const LIMIT = 200;
const TONE = { "Надень": "top", "Лучшая": "good", "Норм": "mid", "Придержи": "mid", "На потом": "good", "Реши сам": "unknown", "Пока не сравнить": "unknown", "Не нужна": "trash" };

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
  if (r.compare?.unsure) return ["Пока не сравнить", r.compare.unsure];
  if (r.score == null) return ["Реши сам", "уникальную вещь по баллам не сравнить"];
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

// Вещь, которая сейчас не нужна, но для билда после кампании лучше надетой и лучше остальных находок.
// Судим по тирам высокого уровня, иначе «на потом» попало бы почти всё.
const LATER_LEVEL = 80;
function keepForLater(list, profile, worn) {
  if (profile.stage === "farmer" || !ready("farmer")) return null;
  const later = { ...profile, stage: "farmer", level: Math.max(profile.level, LATER_LEVEL) };
  for (const key of ["fire", "cold", "lightning"]) later[key] += STAGES.farmer.penalty - STAGES.leveling.penalty;
  const value = (x) => (x.item.slot === "bow" && x.r.dpsValue) || x.later.score || 0;
  return list.map((x) => ({ ...x, later: judge(x.item, later, worn) }))
    .filter((x) => ["good", "top"].includes(x.later.grade) && !x.later.compare?.unsure && !["worse", "same"].includes(x.later.compare?.verdict))
    .sort((a, b) => value(b) - value(a) || a.id - b.id)[0]?.id ?? null;
}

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
    const keep = keepForLater(list, profile, worn);
    return list.map((x) => {
      let [advice, why] = advise(x, best, full);
      if (x.id === keep && ["Не нужна", "Норм"].includes(advice)) [advice, why] = ["На потом", `пригодится: ${STAGES.farmer.name.toLowerCase()}`];
      why = why.replace("F5", profile.wearKey || "F5");
      const order = ["Реши сам", "Пока не сравнить"].includes(advice) ? 1 : ORDER[x.r.compare?.verdict] ?? 0;
      return { ...x.r, id: x.id, advice: { label: advice, why, tone: TONE[advice] }, order };
    }).sort((a, b) => a.order - b.order);
  });
}

module.exports = { remember, clean, rank };
