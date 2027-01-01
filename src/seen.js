"use strict";
// Вещи, на которых игрок нажал клавишу: какую надеть, какую оставить, какая не нужна.
const { judge, sameItem } = require("./judge");
const { takeMod } = require("./item");

const { weigh, gain } = require("./exact");
const { STAGES, ready } = require("./build");
const { applyJewel, adviseJewel } = require("./jewel");

const LIMIT = 200;
const TONE = { "Надень": "top", "Лучшая": "good", "Норм": "mid", "Придержи": "mid", "На потом": "good", "Реши сам": "unknown", "Пока не сравнить": "unknown", "Не нужна": "trash", "Не надевай": "trash", "Вставь": "top", "Не вставляй": "trash", "Не нужен": "trash" };

// Редкую вещь узнаём по имени: после перековки это она же, старая запись не нужна.
const again = (a, b) => (a.rarity === "rare" && b.rarity === "rare" ? a.slot === b.slot && a.name === b.name && a.base === b.base : sameItem(a, b));

function remember(seen, item, time = Date.now()) {
  const id = Math.max(0, ...seen.map((s) => s.id)) + 1;
  return [...seen.filter((s) => !again(s.item, item)), { id, time, item }].slice(-LIMIT);
}

function clean(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.filter((s) => s && Number.isInteger(s.id) && s.item && typeof s.item.slot === "string" && typeof s.item.name === "string"
    && Array.isArray(s.item.mods) && Array.isArray(s.item.unknown) && s.item.props && s.item.requires).slice(-LIMIT).map((s) => (s.item.v ? s : { ...s, item: rejoin(s.item) }));
}
// Старые версии разрывали свойство в несколько строк: начало уходило в нераспознанное. Склеиваем обратно.
function rejoin(item) {
  const mods = [...item.mods], unknown = [...item.unknown];
  for (let u = 0; u < unknown.length; u++) for (let n = Math.min(3, unknown.length - u); n > 0; n--) {
    const head = unknown.slice(u, u + n);
    for (let i = 0; i < mods.length; i++) {
      const { hit, used } = takeMod([...head, ...mods.slice(i, i + 4 - n).map((m) => String(m.text))], 0);
      if (!hit || used <= n) continue;
      mods.splice(i, used - n, hit);
      unknown.splice(u, n);
      return rejoin({ ...item, mods, unknown });
    }
  }
  return { ...item, mods, unknown };
}

const signed = (n) => `${n > 0 ? "+" : "−"}${Math.abs(Math.round(n))}%`;
const say = (e) => [Math.abs(e.damage) >= 1 && `урон ${signed(e.damage)}`, Math.abs(e.life) >= 1 && `выдержишь урона ${signed(e.life)}`, e.speed && `скорость бега ${signed(e.speed)}`].filter(Boolean).join(", ");

// Ставит рядом со сравнением точные числа. Выгоднее то место, где замена даёт больше.
function applyExact(r, exact, item, focus) {
  if (item.slot === "jewel") return applyJewel(r, exact, item, focus);
  if (!r.compare || !exact) return r;
  const bad = exact.error || exact.missed.length || !exact.exact;
  const note = bad && !item.v ? "Запись старая: нажми на вещь ещё раз, и посчитаю точно" : exact.error ? "Точно посчитать не вышло" : exact.missed.length ? `Точно не посчитать, не понял свойство: ${exact.missed[0]}`
    : !exact.exact ? "Точно не посчитать: у Path of Building вещь вышла другой" : "";
  if (note) return { ...r, exactNote: note };
  const views = [r.compare, r.compare.other].filter(Boolean).map((v) => {
    const e = exact.places.find((p) => p.place === v.place);
    // Сопротивления движок знает точнее: с деревом, пределом и всем надетым.
    const resists = e?.was?.fire == null ? v.resists : ["fire", "cold", "lightning", "chaos"].map((key) => ({ key, from: e.was[key], to: e.now[key] })).filter((x) => x.from !== x.to);
    return e && { ...v, resists, other: undefined, unsure: undefined, exact: e, verdict: EXACT_VERDICT[weigh(e, focus)] };
  });
  if (!views.length || views.some((v) => !v)) return r;
  views.sort((a, b) => EXACT_ORDER.indexOf(weigh(a.exact, focus)) - EXACT_ORDER.indexOf(weigh(b.exact, focus)) || gain(b.exact, focus) - gain(a.exact, focus));
  return { ...r, trust: trust(item, exact), compare: { ...views[0], other: views[1] || null } };
}
// Насколько верить числам и почему.
function trust(item, exact) {
  if (exact.wornMissed) return `Точность средняя: на надетых вещах не понято свойств: ${exact.wornMissed}`;
  const checked = ["phys", "ele", "evasion", "armour", "es"].some((k) => item.props[k]);
  return checked ? "Точность высокая: все свойства поняты, числа вещи сошлись с игрой" : "Точность хорошая: все свойства поняты, сверить числа вещи не с чем";
}
const EXACT_VERDICT = { better: "better", same: "same", worse: "worse", trade: "same", breaks: "worse" };
const EXACT_ORDER = ["better", "trade", "same", "worse", "breaks"];

function adviseExact(x, best, focus) {
  const e = x.r.compare.exact, kind = weigh(e, focus);
  const behind = best && best !== x ? `есть лучше: ${best.item.name}` : "";
  if (kind === "breaks") return ["Не надевай", `не хватит ${e.broken.join(" и ")} для остального`];
  if (kind === "worse") return ["Не нужна", say(e)];
  if (kind === "same") return behind ? ["Не нужна", behind] : ["Норм", "примерно как надетая"];
  if (x.r.need) return behind ? ["Не нужна", behind] : ["Придержи", x.r.need.toLowerCase()];
  if (kind === "trade") return ["Реши сам", say(e)];
  return behind ? ["Норм", `лучше надетой, но ${behind}`] : ["Надень", "лучше надетой"];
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
// exactOf: точный расчёт вещи, если он уже готов.
function rank(seen, profile, worn, full = false, exactOf = () => null) {
  const slots = new Map();
  for (const { id, item } of seen) {
    if (worn.some((w) => sameItem(w, item))) continue;
    const r = applyExact(judge(item, profile, worn), exactOf(item), item, profile.focus);
    if (r.error) continue;
    const x = { id, item, r, value: (item.slot === "bow" && r.dpsValue) || r.score || 0 };
    slots.set(item.slot, [...(slots.get(item.slot) || []), x]);
  }
  return [...slots.values()].flatMap((list) => {
    list.sort((a, b) => b.value - a.value || a.id - b.id);
    const best = list.find((x) => x.r.score != null && !x.r.need);
    // Точно посчитанные сравниваем только между собой: баллы и проценты урона не складываются.
    const sure = list.filter((x) => x.r.compare?.exact);
    const bestSure = sure.filter((x) => !x.r.need && weigh(x.r.compare.exact, profile.focus) === "better").sort((a, b) => gain(b.r.compare.exact, profile.focus) - gain(a.r.compare.exact, profile.focus))[0];
    const keep = keepForLater(list, profile, worn);
    return list.map((x) => {
      let [advice, why] = x.item.slot === "jewel" ? adviseJewel(x, list, profile.focus) : x.r.compare?.exact ? adviseExact(x, bestSure, profile.focus) : advise(x, bestSure || best, full);
      if (x.id === keep && ["Не нужна", "Норм"].includes(advice)) [advice, why] = ["На потом", `пригодится: ${STAGES.farmer.name.toLowerCase()}`];
      why = why.replace("F5", profile.wearKey || "F5");
      const order = ["Реши сам", "Пока не сравнить"].includes(advice) ? 1 : ORDER[x.r.compare?.verdict] ?? 0;
      return { ...x.r, id: x.id, advice: { label: advice, why, tone: TONE[advice] }, order };
    }).sort((a, b) => a.order - b.order);
  });
}

module.exports = { remember, clean, rank };
