"use strict";
// Новый набор: вещи, которые игрок собирает вместо нынешних, даже если уровня для них ещё нет.
// Хранится по местам: { "Helmet": 12 }, где 12 это номер просмотренной вещи. Пустое место остаётся за надетым.
const { PLACES, PAIR } = require("./wear");
const { GUIDES } = require("./build");
const { weighBoth, gain } = require("./exact");
const { comfort, bar, thirst } = require("./advice");
const { arrange, unaided } = require("./order");
// К чему ведём набор, уже после кампании. Цели общие с поиском на рынке и лежат в гайде.
const { res, chaos } = GUIDES.farmer?.set || { res: 75, chaos: 30 }, GOALS = { fire: res, cold: res, lightning: res, chaos };
const ELEMENTS = ["fire", "cold", "lightning", "chaos"], NAMES = { fire: "огонь", cold: "холод", lightning: "молния", chaos: "хаос" };
const fits = (item) => (["jewel", "life_flask", "mana_flask", "charm"].includes(item?.slot) ? [] : PLACES[item?.slot] || []);

// Только то, что ещё есть среди просмотренных и лежит на своём месте. Одна вещь дважды не надевается.
function clean(raw, seen) {
  const out = {};
  for (const [place, id] of Object.entries(raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {})) {
    const s = seen.find((x) => x.id === id);
    if (s && !["sold", "gone", "reforged"].includes(s.have) && fits(s.item).includes(place) && !Object.values(out).includes(id)) out[place] = id;
  }
  return out;
}
// Кладём вещь. Кольцо идёт на свободное место, а если заняты оба, вместо того, что положили раньше.
// bought: места, где уже надето новое. Их не занимаем, пока есть старое.
function add(set, { id, item }, bought = []) {
  const places = fits(item);
  if (!places.length || Object.values(set).includes(id)) return set;
  const keys = Object.keys(set), place = places.find((p) => !(p in set) && !bought.includes(p)) || (keys.some((p) => places.includes(p)) ? null : places[0]) || places.filter((p) => p in set).sort((a, b) => keys.indexOf(a) - keys.indexOf(b))[0], { [place]: _, ...rest } = set;
  return { ...rest, [place]: id };
}
const put = (set, place, id) => { const rest = Object.fromEntries(Object.entries(set).filter(([p, x]) => p !== place && x !== id)); return id == null ? rest : { ...rest, [place]: id }; };
// Куда примерить ещё одну вещь. Колец два места: пробуем оба, если оба заняты.
function tryOn(set, item, bought = []) {
  const places = fits(item), free = places.filter((p) => !(p in set) && !bought.includes(p));
  return PAIR[places[0]] && free.length ? free : places;
}
const level = (list) => Math.max(0, ...list.map((i) => i.requires?.level || 0));
// Генератор для движка: весь набор против надетого и, если есть вещь под курсором, набор с ней против набора без неё.
// asks: что требует каждая вещь. order: в каком порядке её надевать, считаем только для всего набора.
function* measure({ set, extra = null, places = [], asks = () => [], order = false, focus = "even" }, compare) {
  const items = Object.entries(set).map(([place, id]) => ({ place, id })), list = [{ items: [], runes: {} }, { items, runes: {} }, ...places.map((place) => ({ items: [...items.filter((i) => i.place !== place), { place, id: extra }], runes: {} }))];
  const [base, now, ...more] = yield { list, final: true };
  if (base.bad || now.bad) return { failed: true };
  const all = items.flatMap((i) => asks(i.id)), sum = unaided(all, compare(now, base));
  const picks = places.map((place, i) => {
    if (more[i].bad) return null;
    const needs = list[i + 2].items.flatMap((x) => asks(x.id)), whole = unaided(needs, compare(more[i], base)), plain = compare(more[i], now), short = whole.broken.filter((t) => !sum.broken.includes(t)), e = short.length && !plain.broken.length ? { ...plain, broken: short } : plain;
    return { place, e, whole };
  }).filter(Boolean);
  if (!order) return { sum, picks };
  const count = function* (sets) { return yield { list: sets.map((s) => ({ items: s, runes: {} })) }; };
  const { path, stuck } = yield* arrange(items, { count, asks: (i) => asks(i.id), gain: (a, b) => { return gain(compare(a, b), focus); }, compare, base });
  return { sum, picks, order: path.map((p) => ({ place: p.u.place, off: p.off })), stuck: stuck.map((x) => ({ place: x.u.place, lack: x.lack })) };
}
// Чего набору не хватает до целей. Без этапа после кампании берём нынешний.
function lacks(e) {
  const n = (e.later || e).now, full = n.full || n, { was, now } = e, dry = thirst(e), spirit = Math.round((was.spirit || 0) - (now.spirit || 0));
  return [...ELEMENTS.map((k) => [k, Math.round(k === "chaos" ? n.chaos : full[k])]).filter(([k, v]) => v < GOALS[k]).map(([k, v]) => ({ key: k, name: NAMES[k], have: v, need: GOALS[k] })), ...e.broken.map((t) => ({ key: "attr", name: t })),
    ...(spirit > 0 && !e.broken.some((t) => /духа/.test(t)) ? [{ key: "spirit", name: `духа на ${spirit} меньше` }] : []),
    ...(dry != null ? [{ key: "mana", name: `маны только на ${dry} с стрельбы` }] : [])];
}
const signed = (n) => `${n > 0 ? "+" : "−"}${Math.abs(Math.round(n))}%`;
// Ответ про вещь под курсором: подходит ли она набору. Закрытая дыра в сопротивлениях ценнее пары процентов живучести.
function verdict(picks, { focus, min }) {
  const gap = (e) => lacks(e).filter((x) => x.need).reduce((n, x) => n + x.need - x.have, 0);
  const all = picks.map((p) => {
    const was = { ...p.e, now: p.e.was, later: p.e.later && { now: p.e.later.was }, broken: [] }, closed = gap(was) - gap(p.e);
    return { ...p, closed, score: gain(p.e, focus) + closed * 0.5 - p.e.broken.length * 20 };
  }).sort((a, b) => b.score - a.score), best = all[0];
  if (!best) return null;
  const { e, closed } = best, { hard, soft } = bar(e), kind = weighBoth(e, focus, min).kind, lost = e.broken.length, yes = !lost && !hard && !(soft && closed <= 0) && best.score > min && (kind === "better" || (kind !== "worse" && closed > 0) || closed >= 15);
  const parts = [Math.round(e.damage) && `урон ${signed(e.damage)}`, Math.round(e.life) && `живучесть ${signed(e.life)}`, closed >= 1 ? `закроет ещё ${Math.round(closed)}% сопротивлений` : closed <= -1 ? `откроет дыру в ${Math.round(-closed)}% сопротивлений` : ""].filter(Boolean);
  return { place: best.place, e, yes, why: lost ? `Набору не хватит ${e.broken.join(" и ")}` : hard ? `В новом наборе ${hard}` : `В новом наборе: ${parts.join(", ") || "ничего не меняет"}` };
}
// Сравнение для карточки: было в наборе, стало с этой вещью.
const view = (v, name) => ({ place: v.place, name, exact: v.e, resists: ELEMENTS.map((key) => ({ key, from: v.e.was[key], to: v.e.now[key] })).filter((x) => x.from !== x.to), comfort: [], extra: comfort({}, v.e), special: [], lost: [], verdict: v.yes ? "better" : "worse" });
module.exports = { GOALS, clean, add, put, tryOn, level, measure, lacks, verdict, view, fits };
