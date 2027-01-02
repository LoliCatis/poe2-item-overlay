"use strict";
// Рейтинг всех десяти мест для подбора: столбцы цели, важность, что искать. Показатели и предупреждения Главной в board.js.
// Ничего не считает заново: берёт ответы движка и раскладывает их в одном виде. Чего движок не посчитал, остаётся null.
const { brief } = require("./wants");
const comma = (n, d = 1) => String(Math.round(Math.abs(n) * 10 ** d) / 10 ** d).replace(".", ",");
const PLACES = [["Weapon 1", "bow"], ["Weapon 2", "quiver"], ["Body Armour", "body_armour"], ["Helmet", "helmet"], ["Gloves", "gloves"], ["Boots", "boots"], ["Belt", "belt"], ["Amulet", "amulet"], ["Ring 1", "ring"], ["Ring 2", "ring"]];
const AXES = [["damage", "урон"], ["boss", "урон по боссу"], ["life", "живучесть"], ["hits", "сильный удар"], ["run", "бег"], ["arrows", "снаряды"], ["loot", "редкость находок"]];
const signed = (n) => (Math.round(Math.abs(n) * 10) ? `${n > 0 ? "+" : "−"}${comma(n)}%` : "0%");
const toneOf = (n) => (Math.round(n * 10) > 0 ? "up" : Math.round(n * 10) < 0 ? "down" : "even");

// Столбцы своей цели, не больше четырёх. field: число персонажа с этой вещью и без неё, move: готовый процент из расчёта.
const COLS = {
  damage: { name: "Урон", unit: "%", move: "damage" }, boss: { name: "Босс", unit: "%", move: "boss" }, life: { name: "Живучесть", unit: "%", move: "life" }, hits: { name: "Сильный удар", unit: "%", move: "hits" }, pool: { name: "Здоровье", unit: "%", move: "pool" },
  resist: { name: "До предела", unit: "%", move: "resist" }, run: { name: "Бег", unit: "%", field: (n) => n.run }, loot: { name: "Редкость", unit: "%", field: (n) => n.loot }, arrows: { name: "Снаряды", unit: "", field: (n) => n.arrows },
  rate: { name: "Атаки/с", unit: "", digits: 2, field: (n) => n.rate }, pierce: { name: "Пронзание", unit: "", field: (n) => n.pierce }, flight: { name: "Полёт стрел", unit: "%", field: (n) => n.flight },
  score: { name: "Польза", unit: "%", move: "score" }, done: { name: "По гайду", unit: "%" },
  crit: { name: "Крит", unit: "%", field: (n) => n.crit }, drain: { name: "Мана/с", unit: "", field: (n) => n.mana?.net }, mana: { name: "Стрельба", unit: "с", field: (n) => n.mana?.seconds },
};
const SHOWN = { clear: ["damage", "arrows", "pierce"], boss: ["boss", "drain", "mana"], farm: ["run", "rate", "flight"], life: ["life", "hits", "pool"], loot: ["loot", "damage", "life"], even: ["damage", "boss", "life"], guide: ["damage", "boss", "life"], glass: ["damage", "boss", "crit"] };
// Последний столбец отвечает, почему место стоит здесь: по нему и порядок. По гайду это закрытая доля его вещей, и она первая.
const byGuide = (aim, set) => set && aim.id === "guide";
const colIds = (aim, set) => { const own = (SHOWN[aim.id] || Object.entries(aim.w).filter(([k]) => COLS[k]).sort((a, b) => b[1] - a[1]).map(([k]) => k)).slice(0, 3); return byGuide(aim, set) ? ["done", ...own] : [...own, "score"]; };
const colsOf = (aim, set = false) => colIds(aim, set).map((id) => ({ id, name: set && id === "score" ? "Даст набору" : COLS[id].name, unit: COLS[id].unit }));
const dash = (text = "") => ({ text, tone: "even", blind: false });
function cellsOf(aim, set, r, was) {
  return Object.fromEntries(colIds(aim, set).map((id) => {
    const c = COLS[id], d = c.digits ?? (c.unit === "%" ? 1 : 1), say = (v) => { const n = Math.round(Math.abs(v) * 10 ** d); return { text: n ? `${v > 0 ? "+" : "−"}${comma(v, d)}${c.unit === "с" ? " с" : c.unit}` : "", tone: n ? (v > 0 ? "up" : "down") : "even", blind: false }; };
    if (!r) return [id, dash()];
    if (id === "done") return [id, dash(r.set ? `${Math.round(r.set.done * 100)}%` : "")];
    if (c.move) return [id, Number.isFinite(r[c.move]) ? say(r[c.move]) : dash()];
    const a = was && c.field(was), b = r.now && c.field(r.now);
    // Мана без конца: секунд у движка нет, так и говорим.
    if (id === "mana" && was && r.now && (a == null || b == null)) return [id, a == null && b == null ? dash("хватает") : { text: b == null ? "хватит" : `${Math.round(b)} с`, tone: b == null ? "up" : "down", blind: false }];
    return [id, Number.isFinite(a) && Number.isFinite(b) ? say(b - a) : dash()];
  }));
}
// Насколько место важно. Набор судим по закрытым целям, одну вещь по прибавке. trade: что-то заметно лучше, а что-то хуже.
const split = (r) => ["damage", "life"].some((k) => r[k] <= -3) && ["damage", "life"].some((k) => r[k] >= 3);
function levelOf(r, strong) {
  if (strong) return "low";
  if (r.set?.guide) return r.set.done < 0.6 ? "high" : r.set.done < 0.85 ? "mid" : "low";
  if (!r.set && split(r)) return "trade";
  const n = r.score ?? r.gain;
  return n >= 10 ? "high" : n >= 5 ? "mid" : "low";
}

// room: места, которые посчитал движок ({ place, slot, gain, score, damage, … , want, about, shop, set, req }), worn: надетое. was: числа персонажа сейчас.
// set: { done } доля целей набора, которую уже даёт надетое. Порядок тогда по нему, а проценты остаются за замену одной вещи.
// locks: что игрок закрепил на местах. Без закреплённого вещь из истории лучшей для места не называем.
function slotsOf({ room = [], worn = [], seen = [], aim, ready = false, blind = [], was = null, set = false, locked = () => true }) {
  const rows = PLACES.map(([place, slot]) => {
    const w = worn.find((x) => x.place === place), r = room.find((x) => x.place === place), best = bestOf(seen.filter((s) => locked(place, s.id)), place);
    const base = { place, slot: w?.slot || slot, worn: w ? { id: w.id ?? null, name: w.name } : null, best, state: r?.set ? "set" : "now", cells: cellsOf(aim, set, r, was), req: r?.req || { must: [], want: [], keep: [] }, goal: aim.name };
    if (!r) return { ...base, score: null, gain: null, level: w ? "low" : "high", strong: false, main: { text: w ? (ready ? "не посчитано" : "считаю…") : "пусто", tone: w ? "even" : "up" }, seek: [], why: [w ? (ready ? "Движок не понял надетую вещь, сравнить не с чем" : "") : "Место свободно, подойдёт любая вещь"].filter(Boolean), shop: null, waiting: !!w && !ready };
    const gain = Object.fromEntries(AXES.map(([k]) => [k, Number.isFinite(r[k]) ? r[k] : null])), strong = !r.set && !(r.gain >= 0.05) && !split(r);
    const lead = AXES.filter(([k]) => aim.w[k] > 0 && Number.isFinite(r[k])).sort((a, b) => Math.abs(r[b[0]]) * aim.w[b[0]] - Math.abs(r[a[0]]) * aim.w[a[0]])[0] || AXES[0];
    const main = r.set ? { text: `${Math.round(r.set.done * 100)}% ${r.set.guide ? "гайда" : "целей набора"}`, tone: r.set.done < 0.9 ? "up" : "even" } : strong ? { text: "надетое крепкое", tone: "even" } : { text: `${lead[1]} ${signed(r[lead[0]] || 0)}`, tone: toneOf(r.gain) };
    const lost = AXES.filter(([k]) => r[k] <= -1).map(([k, n]) => `${n} ${signed(r[k])}`);
    return { ...base, score: r.score, gain, main, strong, level: levelOf(r, strong), seek: [...new Set((r.refs || []).map(brief).filter(Boolean))].slice(0, 3), shop: r.shop || null, waiting: false,
      why: [r.want?.length && `Ищи: ${r.want.join("; ")}`, r.set && `Надетое закрывает ${Math.round(r.set.done * 100)}% того, что набору нужно от этого места. Проценты за замену только этой вещи, как будто её стихии добрал остальной набор`, strong && "Наш пример средней находки слабее надетого. Вещь лучше на рынке может быть, поиск её покажет", !strong && lost.length && `Взамен: ${lost.join(", ")}`, ...(r.about || []), blind.length && ["bow", "quiver"].includes(slot) && `В урон не входит: ${blind.join(", ")}`].filter(Boolean) };
  });
  // Пустое место первым: туда подойдёт любая вещь. Непосчитанные в конце.
  const rank = (x) => (!x.worn ? 1e9 : x.score ?? -1e9);
  return rows.sort((a, b) => rank(b) - rank(a)).map((x, i) => ({ n: i + 1, ...x }));
}
const FILL = "Проценты считаем так, будто стихии старой вещи добрал остальной набор";
const rankOf = (set, aim) => (!set ? { kind: "one", text: "По одной вещи: выше то место, где замена даёт больше" } : byGuide(aim, set) ? { kind: "set", text: `По вещам ${set}: выше то место, где надетое дальше от гайда. ${FILL}` } : { kind: "set", text: `По набору ${set}: выше то место, где хорошая находка даст цели больше. ${FILL}` });
const OWN = ["yes", "stash", "later"];
function bestOf(seen, place) {
  const here = seen.filter((s) => s.advice?.go && s.compare?.exact && s.compare.place === place).sort((a, b) => OWN.includes(b.have) - OWN.includes(a.have) || (b.gain ?? 0) - (a.gain ?? 0))[0];
  return here ? { id: here.id, name: here.name, have: here.have || "", e: here.compare.exact } : null;
}

module.exports = { PLACES, colsOf, rankOf, slotsOf };
