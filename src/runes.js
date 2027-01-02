"use strict";
// Какие руны вставить в пустые гнёзда и что менять следом. Считает всё движок, здесь только перебор и выбор.
const { matchLine } = require("./item");
const { contest, risky } = require("./advice");
const { weighBoth, gain } = require("./exact");
const THINGS = require("./data/loot.json").things;

// Где бывают гнёзда под руны. Порядок важен: одинаковые руны кладём вместе, начиная с нагрудника.
const SOCKETED = { body_armour: "Body Armour", helmet: "Helmet", gloves: "Gloves", boots: "Boots", bow: "Weapon 1" };
const ORDER = Object.values(SOCKETED), BOW = SOCKETED.bow;
const TIERS = { usual: { name: "Обычные", en: "" }, greater: { name: "Большие", en: "Greater " }, perfect: { name: "Безупречные", en: "Perfect " }, lesser: { name: "Малые", en: "Lesser " } };
// Обычные руны. Ядра душ, идолы и особые руны редкие, их не перебираем и говорим об этом.
const ARMOUR = ["Glacial", "Desert", "Storm", "Iron", "Body", "Robust", "Adept", "Resolve", "Mind", "Vision", "Rebirth"];
const WEAPON = ["Iron", "Glacial", "Desert", "Storm", "Tempered", "Robust", "Adept", "Resolve", "Vision"];
const LOCAL = new Set(["Iron"]); // усиливает только свою вещь, остальным всё равно, в каком они доспехе
const ruName = (en) => THINGS[en]?.[0] || en;

// Сколько рун стоит за строкой: игра складывает одинаковые в одну, «+28%» это две по 14%.
const VALUES = { armour: new Map(), weapon: new Map() };
for (const [, , , by] of Object.values(THINGS).filter((t) => t[1] === "rune" && t[3])) for (const [where, lines] of Object.entries(by)) for (const line of lines) {
  const hit = matchLine(line);
  if (!hit) continue;
  const put = (m) => m.set(hit.ref, (m.get(hit.ref) || new Set()).add(hit.value));
  if (!/^(Armour|Helmet|Body Armour|Gloves|Boots)$/.test(where)) put(VALUES.weapon);
  if (!/Weapon|Wand|Bow|Spear/.test(where)) put(VALUES.armour);
}
function countIn(mod, slot) {
  const ones = [...(VALUES[slot === "bow" ? "weapon" : "armour"].get(mod.ref) || [])];
  let sums = new Set([0]);
  for (let n = 1; n <= 4 && ones.length; n++) {
    sums = new Set([...sums].flatMap((s) => ones.map((v) => s + v)));
    if ([...sums].some((s) => Math.abs(s - mod.value) < 0.6)) return n;
  }
  return null;
}
// Пустые гнёзда вещи. null: не знаем, запись старая или вставленное не узнали.
function empty(item) {
  if (!SOCKETED[item.slot]) return 0;
  if (item.sockets == null) return null;
  if (item.runes) return Math.max(0, item.sockets - item.runes.length);
  let used = 0;
  for (const m of item.mods) if (m.rune) { const n = countIn(m, item.slot); if (n == null) return null; used += n; }
  if (item.runeUnknown) return null;
  return Math.max(0, item.sockets - used);
}

// --- Запас сопротивлений ---
// Сумма без предела минус предел, сейчас и после кампании. Один на все замены: каждая тратит остаток, а не исходное.
const ELEMENTS = ["fire", "cold", "lightning"];
const reserve = (now, later) => Object.fromEntries(ELEMENTS.map((k) => {
  const at = (n) => (n ? { sum: Math.round(n.full[k]), spare: Math.round(n.full[k] - n.cap[k]) } : null);
  return [k, { now: at(now), later: at(later) }];
}));

// --- Перебор ---
// Набор рун: список { rune, at }. at есть только у тех, кому место важно.
const keyOf = (picks) => picks.map((p) => `${p.at || "*"}:${p.rune}`).sort().join("|");
// Раскладываем набор по гнёздам. null: не помещается.
function assign(picks, holes) {
  const left = { ...holes }, out = {};
  const put = (place, rune) => { left[place]--; (out[place] ||= []).push(rune); };
  for (const p of picks.filter((x) => x.at)) { if (!(left[p.at] > 0)) return null; put(p.at, p.rune); }
  for (const p of picks.filter((x) => !x.at).sort((a, b) => a.rune.localeCompare(b.rune))) {
    // Одинаковые вместе: сначала вещь, где гнёзд осталось больше.
    const place = ORDER.filter((x) => x !== BOW && left[x] > 0).sort((a, b) => left[b] - left[a])[0];
    if (!place) return null;
    put(place, p.rune);
  }
  return out;
}
function choices(holes, tier) {
  const name = (f) => `${TIERS[tier].en}${f} Rune`, ok = (n) => !!THINGS[n], places = Object.keys(holes).filter((p) => holes[p] > 0), armour = places.filter((p) => p !== BOW);
  return [...(armour.length ? ARMOUR : []).flatMap((f) => (LOCAL.has(f) ? armour.map((at) => ({ rune: name(f), at })) : [{ rune: name(f) }])), ...(places.includes(BOW) ? WEAPON.map((f) => ({ rune: name(f), at: BOW })) : [])].filter((p) => ok(p.rune));
}
// Кампания почти пройдена, а руну не вынуть: наборы сравниваем по этапу после неё. Числа «сейчас» идут рядом.
const then = (x) => x.later || x;
// Среднее по этапам годится для вещей: их, в отличие от рун, можно сменить.
const both = (x, f) => (x.later ? (f(x) + f(x.later)) / 2 : f(x));
const missing = (n) => ELEMENTS.reduce((sum, k) => sum + Math.max(0, n.cap[k] - n.full[k]), 0);
const closed = (e) => missing(e.was) - missing(e.now);
const BEST = "Лучший выбор", TWIN = "Не хуже первого", NOW = "Сильнее сейчас";
const MODES = (focus) => [
  // При равной пользе выше тот, кому до предела стихий не хватает меньше: 0,01 польза не перебивает.
  { id: "even", name: BEST, score: (x) => gain(then(x), focus) - missing(then(x).now) * 0.01 },
  { id: "resist", name: "Закрыть сопротивления", score: (x) => closed(then(x)) * 0.5 + gain(then(x), focus) * 0.3 },
  { id: "life", name: "Больше живучести", score: (x) => then(x).life + Math.min(then(x).damage, 0) * 0.3 },
  { id: "damage", name: "Больше урона", score: (x) => then(x).damage + Math.min(then(x).life, 0) * 0.3 },
  { id: "now", name: NOW, now: true, score: (x) => gain(x, focus) },
];
const EQUAL = 0.25, EVEN = 1; // польза и нехватка стихий, разницу меньше которых игрок не заметит
const kinds = (s) => new Set(s.picks.map((p) => p.rune)).size;
// Первый набор и равный ему. Из равных первым идёт тот, где меньше разных рун: его проще собрать.
function leaders(sets, focus) {
  const [top] = [...sets].sort((a, b) => MODES(focus)[0].score(b.x) - MODES(focus)[0].score(a.x));
  if (!top) return [];
  const lack = (s) => missing(then(s.x).now), same = (s) => Math.abs(gain(then(s.x), focus) - gain(then(top.x), focus)) < EQUAL && Math.abs(lack(s) - lack(top)) < EVEN;
  return sets.filter(same).sort((a, b) => kinds(a) - kinds(b) || keyOf(a.picks).localeCompare(keyOf(b.picks))).slice(0, 2);
}
const BEAM = 3, USEFUL = 0.05;
const felt = (x) => [x, x.later].filter(Boolean).some((e) => Math.abs(e.damage) >= USEFUL || Math.abs(e.life) >= USEFUL);

// compare(a, b): разница двух ответов движка, её даёт exact.js. items: вещи, которые уже решено надеть.
function* fill({ holes, tier, focus, items = [], pick = "", modes = MODES(focus) }, compare) {
  const total = Object.values(holes).reduce((n, x) => n + x, 0), ask = (sets) => ({ list: sets.map((runes) => ({ items, runes })) });
  const [bare] = yield ask([{}]);
  const self = { picks: [], runes: {}, raw: bare, x: compare(bare, bare) };
  if (!total || bare.bad) return { bare: self, best: [] };
  const known = new Map(), all = choices(holes, tier);
  function* count(list) {
    const fresh = [...new Map(list.map((p) => [keyOf(p), p])).entries()].filter(([k]) => !known.has(k)).map(([k, picks]) => ({ k, picks, runes: assign(picks, holes) })).filter((s) => s.runes);
    if (!fresh.length) return;
    const got = yield ask(fresh.map((s) => s.runes));
    fresh.forEach((s, i) => { if (!got[i].bad) known.set(s.k, { ...s, raw: got[i], x: compare(got[i], bare) }); });
  }
  yield* count(all.map((p) => [p]));
  // Руну, от которой не меняются ни урон, ни живучесть, дальше не пробуем.
  const use = [...known.values()].filter((s) => felt(s.x)).map((s) => s.picks[0]);
  const fronts = modes.filter((m) => !m.now || self.x.later).map((mode) => ({ mode, front: [...known.values()].filter((s) => felt(s.x)).sort((a, b) => mode.score(b.x) - mode.score(a.x)).slice(0, BEAM) }));
  for (let size = 2; size <= total; size++) {
    const next = new Map(fronts.map((f) => [f, f.front.flatMap((s) => use.map((p) => [...s.picks, p]))]));
    yield* count([...next.values()].flat());
    for (const [f, list] of next) {
      const grown = [...new Set(list.map(keyOf))].map((k) => known.get(k)).filter(Boolean).sort((a, b) => f.mode.score(b.x) - f.mode.score(a.x) || keyOf(a.picks).localeCompare(keyOf(b.picks)));
      if (grown.length) f.front = grown.slice(0, BEAM);
    }
  }
  // Набор, который игрок уже выбрал, остаётся в списке, даже если лучшим стал другой.
  const mine = pick ? pick.split("|").map((x) => { const [at, rune] = x.split(":"); return { rune, ...(at === "*" ? {} : { at }) }; }) : [];
  if (mine.length) yield* count([mine]);
  const best = new Map();
  for (const { mode, front } of fronts) {
    // Ради набора, который сейчас сильнее меньше чем на процент, отдельной карточки не заводим.
    const twins = mode.id === "even" ? leaders([...known.values()].filter((x) => x.picks.length === front[0]?.picks.length), focus) : [], lead = [...best.values()][0];
    // Если первый набор так же хорош и по этой цели, она его: иначе равный выглядел бы лучше.
    const s = twins[0] || (lead && front[0] && !mode.now && mode.score(front[0].x) - mode.score(lead.x) < EQUAL ? lead : front[0]);
    if (!s || (mode.id === "even" ? gain(then(s.x), focus) : mode.score(s.x)) < 0.5 || (mode.now && lead && mode.score(s.x) - mode.score(lead.x) < 1)) continue;
    const k = keyOf(s.picks);
    if (best.has(k)) best.get(k).modes.push(mode.name); else best.set(k, { ...s, key: k, modes: [mode.name] });
    if (twins[1]) best.set(keyOf(twins[1].picks), { ...twins[1], key: keyOf(twins[1].picks), modes: [TWIN] });
  }
  if (known.has(pick) && !best.has(pick)) best.set(pick, { ...known.get(pick), key: pick, modes: ["Твой выбор"] });
  return { bare: self, best: [...best.values()] };
}
// Что показать про набор: руны по местам и числа.
const shown = (runes) => ORDER.filter((p) => runes[p]?.length).map((place) => ({ place, runes: [...new Set(runes[place])].map((en) => ({ name: ruName(en), n: runes[place].filter((x) => x === en).length })) }));
const flat = (runes) => { const all = Object.values(runes).flat(); return [...new Set(all)].map((en) => ({ name: ruName(en), n: all.filter((x) => x === en).length })); };

// План для надетого: руны, потом выбранные замены, и только после них считаем, что даст следующая.
// chain: замены, которые игрок уже добавил в план. rivals: кого ещё пробовать.
function* plan({ holes, tier, focus, min, risk, keep = [], pick = "", chain = [], rivals = [] }, compare) {
  const { bare, best } = yield* fill({ holes, tier, focus, pick }, compare);
  const variants = best.map((b) => ({ key: b.key, modes: b.modes, places: shown(b.runes), runes: b.runes }));
  const chosen = best.find((b) => b.key === pick) || best[0] || bare;
  // Вещь уносит с собой и гнёзда: руны, задуманные для этого места, в новую сами не перейдут.
  const without = (items) => Object.fromEntries(Object.entries(chosen.runes).filter(([place]) => !items.some((i) => i.place === place)));
  const sets = [...best.map((b) => ({ items: [], runes: b.runes })), { items: [], runes: chosen.runes }, ...chain.map((_, i) => ({ items: chain.slice(0, i + 1), runes: without(chain.slice(0, i + 1)) }))];
  const got = yield { list: [{ items: [], runes: {} }, ...sets], final: true };
  const start = got[0];
  variants.forEach((v, i) => { v.e = compare(got[i + 1], start); v.reserve = reserve(v.e.now, v.e.later?.now); });
  const twin = variants.find((v) => v.modes[0] === TWIN)?.key || "", ahead = variants.find((v) => v.modes.includes(NOW))?.key || "";
  const steps = got.slice(best.length + 1), links = chain.map((c, i) => ({ ...c, e: compare(steps[i + 1], steps[i]), loses: !!chosen.runes[c.place] }));
  const top = steps.at(-1), next = rivals.filter((r) => !chain.some((c) => c.place === r.place || c.id === r.id));
  const tried = next.length ? yield { list: next.map((r) => ({ items: [...chain, r], runes: without([...chain, r]) })), final: true } : [];
  const list = next.map((r, i) => {
    const e = compare(tried[i], top), view = { comfort: r.comfort || [], special: r.special || [], again: r.again || 0, exact: e };
    return { id: r.id, name: r.name, slot: r.slot, place: r.place, old: r.old, owed: r.owed || [], sure: r.sure, e, loses: !!chosen.runes[r.place], worth: both(e, (x) => gain(x, focus)), contest: contest(view, e.later ? { ...e, damage: Math.max(e.damage, e.later.damage), life: Math.max(e.life, e.later.life) } : e, { keep }), bad: tried[i].bad || e.broken.length || risky(view, { risk }) || (e.later && risky({ exact: e.later }, { risk })) };
  }).filter((r) => !r.bad && r.worth >= min && Math.min(r.e.damage, r.e.hit ?? 0) > -risk).sort((a, b) => b.worth - a.worth || a.id - b.id);
  const sum = compare(top, start);
  return { twin, ahead: ahead === variants[0]?.key ? "" : ahead, variants: variants.map(({ runes, ...v }) => v), picked: chosen.key || "", chain: links, sum, reserve: reserve(sum.now, sum.later?.now), next: list.slice(0, 5), tried: next.length };
}

// Новая вещь с рунами против надетой с рунами: пустые гнёзда бывают у обеих, иначе сравнение нечестное.
function* fit({ id, place, mine, theirs, tier, focus }, compare) {
  const mode = MODES(focus).slice(0, 1), items = [{ place, id }], ask = (n, list) => fill({ holes: n ? { [place]: n } : {}, tier, focus, items: list, modes: mode }, compare);
  const a = yield* ask(mine, items), b = yield* ask(theirs, []);
  const x = a.best[0] || a.bare, y = b.best[0] || b.bare;
  if (x.raw.bad || y.raw.bad) return null;
  const [now, was] = yield { list: [{ items, runes: x.runes }, { items: [], runes: y.runes }], final: true };
  return { place, e: compare(now, was), runes: flat(x.runes), worn: flat(y.runes) };
}
// Руна для одной надетой вещи из общего набора: набор тот же, что на вкладке «Руны», а называем часть этой вещи и что даёт именно она.
function* mount({ holes, place, tier, focus, pick = "" }, compare) {
  const { best } = yield* fill({ holes, tier, focus, pick, modes: MODES(focus).slice(0, 1) }, compare);
  const chosen = best.find((b) => b.key === pick) || best[0], mine = chosen?.runes[place];
  if (!mine) return { place, runes: [], rest: chosen ? shown(chosen.runes) : [] };
  const [bare, own] = yield { list: [{ items: [], runes: {} }, { items: [], runes: { [place]: mine } }], final: true };
  return { place, runes: flat({ [place]: mine }), e: compare(own, bare), rest: shown(chosen.runes).filter((x) => x.place !== place) };
}
const names = (list) => list.map((r) => (r.n > 1 ? `${r.n} × ${r.name}` : r.name)).join(", ");
const kindOf = (f, { focus, min }) => weighBoth(f.e, focus, min).kind;

module.exports = { SOCKETED, TIERS, empty, countIn, reserve, assign, fill, plan, fit, mount, names, kindOf, ruName };
