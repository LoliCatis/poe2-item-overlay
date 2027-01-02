"use strict";
// Рейтинг всех десяти мест для подбора: столбцы цели, важность, что искать. Показатели и предупреждения Главной в board.js.
// Ничего не считает заново: берёт ответы движка и раскладывает их в одном виде. Чего движок не посчитал, остаётся null.
const { brief } = require("./wants");
const { leadOf, onBoss } = require("./aims");
const { TWO, isWeapon } = require("./places");
const comma = (n, d = 1) => String(Math.round(Math.abs(n) * 10 ** d) / 10 ** d).replace(".", ",");
// Вид оружия берём из надетого. В пустых руках вида нет.
const PLACES = [["Weapon 1", "weapon"], ["Weapon 2", "offhand"], ["Body Armour", "body_armour"], ["Helmet", "helmet"], ["Gloves", "gloves"], ["Boots", "boots"], ["Belt", "belt"], ["Amulet", "amulet"], ["Ring 1", "ring"], ["Ring 2", "ring"]];
const AXES = [["damage", "урон"], ["boss", "урон по боссу"], ["life", "живучесть"], ["hits", "сильный удар"], ["run", "бег"], ["arrows", "снаряды"], ["loot", "редкость находок"]];
const signed = (n) => (Math.round(Math.abs(n) * 10) ? `${n > 0 ? "+" : "−"}${comma(n)}%` : "0%");
const toneOf = (n) => (Math.round(n * 10) > 0 ? "up" : Math.round(n * 10) < 0 ? "down" : "even");

// Столбцы своей цели, не больше четырёх. field: число персонажа с этой вещью и без неё, move: готовый процент из расчёта.
const COLS = {
  damage: { name: "Урон", unit: "%", move: "damage" }, boss: { name: "Босс", unit: "%", move: "boss" }, life: { name: "Живучесть", unit: "%", move: "life" }, hits: { name: "Сильный удар", unit: "%", move: "hits" }, pool: { name: "Здоровье", unit: "%", move: "pool" },
  resist: { name: "До предела", unit: "%", move: "resist" }, run: { name: "Бег", unit: "%", field: (n) => n.run }, loot: { name: "Редкость", unit: "%", field: (n) => n.loot }, arrows: { name: "Снаряды", unit: "", field: (n) => n.arrows },
  rate: { name: "Атаки/с", unit: "", digits: 2, field: (n) => n.rate }, pierce: { name: "Пронзание", unit: "", field: (n) => n.pierce }, flight: { name: "Полёт", unit: "%", field: (n) => n.flight },
  score: { name: "Польза", unit: "", digits: 0, move: "score" }, done: { name: "По гайду", unit: "%" },
  crit: { name: "Крит", unit: "%", field: (n) => n.crit }, drain: { name: "Мана/с", unit: "", field: (n, boss) => ((boss && n.manaBoss) || n.mana)?.net }, mana: { name: "Маны на", unit: "с", field: (n, boss) => ((boss && n.manaBoss) || n.mana)?.seconds },
};
// Кандидаты по порядку важности для цели: в таблицу идут первые три, где хоть одному месту есть что показать. Пустых столбцов не бывает.
const SHOWN = { clear: ["damage", "rate", "arrows", "pierce", "flight", "run", "life"], boss: ["boss", "drain", "mana", "crit", "hits"], farm: ["run", "rate", "flight", "damage", "life"], life: ["life", "hits", "pool", "damage"], loot: ["loot", "damage", "life"], even: ["damage", "boss", "life"], guide: ["damage", "boss", "life"], glass: ["damage", "boss", "crit", "rate"] };
// Последний столбец отвечает, почему место стоит здесь: по нему и порядок. По гайду это закрытая доля его вещей, и она первая.
const byGuide = (aim, set) => set && aim.id === "guide";
function colIds(aim, set, room = [], was = null) {
  const all = SHOWN[aim.id] || Object.entries({ ...aim.w, ...aim.lead }).filter(([k]) => COLS[k]).sort((a, b) => b[1] - a[1]).map(([k]) => k), rows = room.filter((r) => !isStrong(r));
  const full = rows.length ? all.filter((id) => rows.some((r) => cellOf(id, r, was, aim).tone !== "even")) : all, own = (full.length ? full : all).slice(0, 3);
  return byGuide(aim, set) ? ["done", ...own] : [...own, "score"];
}
const colsOf = (aim, set = false, room = [], was = null) => colIds(aim, set, room, was).map((id) => ({ id, name: COLS[id].name, unit: COLS[id].unit }));
const dash = (text = "") => ({ text, tone: "even", blind: false });
function cellOf(id, r, was, aim) {
  const c = COLS[id], d = c.digits ?? 1, say = (v) => { const n = Math.round(Math.abs(v) * 10 ** d); return { text: n ? `${v > 0 ? "+" : "−"}${comma(v, d)}${c.unit === "с" ? " с" : c.unit}` : "", tone: n ? (v > 0 ? "up" : "down") : "even", blind: false }; };
  if (!r) return dash();
  if (id === "done") return dash(r.set ? `${Math.round(r.set.done * 100)}%` : "");
  if (c.move) return Number.isFinite(r[c.move]) ? say(r[c.move]) : dash();
  const boss = onBoss(aim?.w), a = was && c.field(was, boss), b = r.now && c.field(r.now, boss);
  // Мана без конца: секунд у движка нет, так и говорим.
  if (id === "mana" && was && r.now && (a == null || b == null)) return a == null && b == null ? dash("хватает") : { text: b == null ? "хватит" : `${Math.round(b)} с`, tone: b == null ? "up" : "down", blind: false };
  return Number.isFinite(a) && Number.isFinite(b) ? say(b - a) : dash();
}
// Насколько место важно. Набор судим по закрытым целям, одну вещь по прибавке. trade: что-то заметно лучше, а что-то хуже.
const isStrong = (r) => !r.set && !(r.gain >= 0.05) && !split(r);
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
  const ids = colIds(aim, set, room, was);
  // Вторая рука под двуручным оружием не пустует: она занята. К луку нужен колчан.
  const held = worn.find((x) => x.place === "Weapon 1")?.slot, off = worn.find((x) => x.place === "Weapon 2");
  const rows = PLACES.filter(([place]) => place !== "Weapon 2" || off || held === "bow" || !TWO.includes(held)).map(([place, slot]) => {
    const w = worn.find((x) => x.place === place), r = room.find((x) => x.place === place), best = bestOf(seen.filter((s) => locked(place, s.id)), place);
    const base = { place, slot: w?.slot || (place === "Weapon 2" && held === "bow" ? "quiver" : slot), worn: w ? { id: w.id ?? null, name: w.name } : null, best, state: r?.set ? "set" : "now", cells: Object.fromEntries(ids.map((id) => [id, cellOf(id, r, was, aim)])), req: r?.req || { must: [], want: [], keep: [] }, goal: aim.name };
    if (!r) return { ...base, score: null, gain: null, level: w ? "low" : "high", strong: false, main: { text: w ? (ready ? "не посчитано" : "считаю…") : "Надень сюда любую вещь, даже простую", tone: w ? "even" : "up" }, seek: [], why: [w ? (ready ? "Движок не понял надетую вещь, сравнить не с чем" : "") : "Место свободно, подойдёт любая вещь"].filter(Boolean), shop: null, waiting: !!w && !ready };
    const gain = Object.fromEntries(AXES.map(([k]) => [k, Number.isFinite(r[k]) ? r[k] : null])), strong = isStrong(r);
    const lead = AXES.filter(([k]) => aim.w[k] > 0 && Number.isFinite(r[k])).sort((a, b) => Math.abs(r[b[0]]) * aim.w[b[0]] - Math.abs(r[a[0]]) * aim.w[a[0]])[0] || AXES[0];
    const main = r.set ? { text: `${Math.round(r.set.done * 100)}% ${r.set.guide ? "гайда" : "целей набора"}`, tone: r.set.done < 0.9 ? "up" : "even" } : strong ? { text: "надетое крепкое", tone: "even" } : { text: `${lead[1]} ${signed(r[lead[0]] || 0)}`, tone: toneOf(r.gain) };
    const lost = AXES.filter(([k]) => r[k] <= -1).map(([k, n]) => `${n} ${signed(r[k])}`);
    return { ...base, score: r.score, gain, main, strong, level: levelOf(r, strong), seek: [...new Set((r.refs || []).map(brief).filter(Boolean))].slice(0, 3), shop: r.shop || null, waiting: false,
      why: [r.want?.length && `Ищи: ${r.want.join("; ")}`, r.set && `Надетое закрывает ${Math.round(r.set.done * 100)}% того, что набору нужно от этого места. Проценты это прогноз по примеру, а не проверенная вещь: он верен, только если стихии старой вещи доберёт остальной набор`, strong && "Наш пример средней находки слабее надетого. Вещь лучше на рынке может быть, поиск её покажет", !strong && lost.length && `Взамен: ${lost.join(", ")}`, ...(r.about || []), blind.length && isWeapon(base.slot) && `В урон не входит: ${blind.join(", ")}`].filter(Boolean) };
  });
  // Пустое место первым: туда подойдёт любая вещь. Непосчитанные в конце.
  const rank = (x) => (!x.worn ? 1e9 : x.score ?? -1e9);
  // Польза показана целым числом. Где она одинаковая, выше то, что игрок просил ползунком, хотя в урон это уже вошло.
  const lead = (x) => { const r = aim.lead && room.find((y) => y.place === x.place); return r?.now && was ? leadOf({ was, now: r.now }, aim) : 0; };
  return rows.sort((a, b) => (aim.lead ? Math.round(rank(b)) - Math.round(rank(a)) || lead(b) - lead(a) : 0) || rank(b) - rank(a)).map((x, i) => ({ n: i + 1, ...x }));
}
const SCORE = "Польза в баллах цели, не в процентах", FILL = "Это прогноз: остальной набор должен ещё добрать стихии";
const rankOf = (set, aim) => (!set ? { kind: "one", text: `Выше то место, где замена одной вещи даёт больше. ${SCORE}` } : byGuide(aim, set) ? { kind: "set", text: `Выше то место, где надетое дальше от ${set}. ${FILL}` } : { kind: "set", text: `Набор ${set}. ${SCORE}. ${FILL}` });
// Охват толпы в урон не входит, и честного веса у него нет: показываем, что есть сейчас. flying: скорость снарядов уже прибавляет урон (колчан или поддержка), второй раз её не считаем.
function reachOf(n) {
  if (!n || n.arrows == null) return "";
  const has = [`снарядов ${comma(n.arrows)}`, n.pierce != null && `пронзают целей: ${comma(n.pierce)}`, n.flight != null && `скорость снарядов ${n.flight < 0 ? "−" : "+"}${comma(n.flight)}%${n.flying ? ", она уже внутри урона" : ""}`].filter(Boolean);
  return `Сейчас ${has.join(", ")}. Скорость атаки внутри урона`;
}
const OWN = ["yes", "stash", "later"];
function bestOf(seen, place) {
  const here = seen.filter((s) => s.advice?.go && s.compare?.exact && s.compare.place === place).sort((a, b) => OWN.includes(b.have) - OWN.includes(a.have) || (b.gain ?? 0) - (a.gain ?? 0))[0];
  return here ? { id: here.id, name: here.name, have: here.have || "", e: here.compare.exact } : null;
}

module.exports = { PLACES, isStrong, reachOf, colsOf, rankOf, slotsOf };
