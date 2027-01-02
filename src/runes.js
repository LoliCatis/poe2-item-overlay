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
// Обычные руны. Ядра душ, идолы и особые руны пробуем отдельно, см. specials.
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
// Особые правила гнёзд написаны на самой вещи. core: только ядра душ, rune: только руны.
// odd: вещь меняет силу вставленного или получает бонус за каждое занятое гнездо, или правило не распознано. Такое не считаем и ничего не обещаем.
const CORE = /Soul Core|Thesis$/, ALSO = /^This item gains bonuses from Socketed Soul Cores as though it was also (?:a )?(.+)$/;
function ruleOf(item) {
  const refs = (item?.mods || []).filter((m) => !m.rune).map((m) => m.ref), has = (re) => refs.some((r) => re.test(r));
  if (has(/effect of Socketed (Augment|Rune|Soul)|per Socket filled|^This item gains bonuses from Socketed Items as though/i) || (item?.unknown || []).some((t) => /гн[её]зд|размещ|размест|вставл|socket/i.test(t))) return "odd";
  return has(/^Only Soul Cores can be Socketed/) ? "core" : has(/^Only Runes can be Socketed/) ? "rune" : "";
}
// Сколько гнёзд вещи можно честно занять обычными рунами.
const forRunes = (item) => (["core", "odd"].includes(ruleOf(item)) ? 0 : empty(item));
// Ядра душ для вещи, куда входят только они. Вещь может брать бонус ещё и от чужого типа: «как если бы он также был и перчатками».
function coresFor(item, place) {
  const also = item.mods.map((m) => ALSO.exec(m.ref)?.[1]).filter(Boolean), kinds = new Set(["Armour", place, ...also]);
  return Object.entries(THINGS).filter(([en, t]) => CORE.test(en) && t[1] === "rune" && t[3] && !FOREVER.test(t[2]) && Object.keys(t[3]).some((k) => kinds.has(k))).map(([rune]) => ({ rune, at: place }));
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
// Ядра душ, идолы и особые руны. Те, что нельзя потом заменить, не советуем: одна ошибка останется в вещи навсегда.
const COMMON = /^(Lesser |Greater |Perfect )?(Glacial|Desert|Storm|Iron|Body|Robust|Adept|Resolve|Mind|Vision|Rebirth|Inspiration|Stone|Ward|Charging|Tempered) Rune$/;
const FOREVER = /нельзя ни извлечь, ни заменить/;
const KINDS = { Armour: null, Helmet: "Helmet", "Body Armour": "Body Armour", Gloves: "Gloves", Boots: "Boots", "Martial Weapon": BOW, Bow: BOW };
function specials(holes) {
  const open = Object.keys(holes).filter((p) => holes[p] > 0), out = new Map();
  for (const [rune, [, type, text, by]] of Object.entries(THINGS)) {
    if (type !== "rune" || !by || COMMON.test(rune) || FOREVER.test(text)) continue;
    for (const kind of Object.keys(by)) {
      if (!(kind in KINDS)) continue;
      const pick = kind === "Armour" ? (open.some((p) => p !== BOW) ? { rune } : null) : open.includes(KINDS[kind]) ? { rune, at: KINDS[kind] } : null;
      if (pick) out.set(keyOf([pick]), pick);
    }
  }
  return [...out.values()];
}
// Особые руны, уже вставленные в надетое. В тексте игры имён рун нет, узнаём их по строке. Если строка подходит нескольким рунам, берём все.
function rareIn(worn) {
  const out = new Set();
  for (const w of worn) {
    const place = SOCKETED[w.slot], mods = !place || w.runes?.length ? [] : (w.mods || []).filter((m) => m.rune); // из файла Path of Building имена известны самому движку
    if (!mods.length) continue;
    for (const { rune } of specials({ [place]: 1 })) if (linesOf(rune, place).some((l) => { const hit = matchLine(l); return hit && mods.some((m) => m.ref === hit.ref && Math.abs(m.value - hit.value) < 0.01); })) out.add(rune);
  }
  return [...out].sort();
}
function choices(holes, tier) {
  const name = (f) => `${TIERS[tier].en}${f} Rune`, ok = (n) => !!THINGS[n], places = Object.keys(holes).filter((p) => holes[p] > 0), armour = places.filter((p) => p !== BOW);
  return [...(armour.length ? ARMOUR : []).flatMap((f) => (LOCAL.has(f) ? armour.map((at) => ({ rune: name(f), at })) : [{ rune: name(f) }])), ...(places.includes(BOW) ? WEAPON.map((f) => ({ rune: name(f), at: BOW })) : [])].filter((p) => ok(p.rune));
}

// --- Чем меряем набор ---
// Живучесть (EHP) это много мелких ударов подряд, по ней не видно, переживёшь ли один большой. Поэтому рядом идут сильнейшие удары и само здоровье.
const AXES = { ehp: "Живучесть (EHP)", hits: "Пережить сильный удар", pool: "Здоровье", resist: "Сопротивления" };
const GOALS = { ehp: 2, hits: 2, pool: 0, resist: 0 }, MOST = 3;
const cleanGoals = (raw) => { const g = Object.fromEntries(Object.keys(GOALS).map((k) => [k, Number.isInteger(raw?.[k]) ? Math.max(0, Math.min(MOST, raw[k])) : GOALS[k]])); return Object.values(g).some(Boolean) ? g : { ...GOALS }; };
// Среднее геометрическое по пяти типам удара: сильный рост одного типа не прячет остальные.
const hitsGain = (e) => { const a = e.was?.hits, b = e.now?.hits; if (!a || !b) return e.life; const k = Object.keys(a).filter((x) => a[x] > 0 && b[x] > 0); return k.length ? (Math.exp(k.reduce((n, x) => n + Math.log(b[x] / a[x]), 0) / k.length) - 1) * 100 : e.life; };
const poolGain = (e) => (e.was?.life > 0 && e.now?.life > 0 ? (e.now.life / e.was.life - 1) * 100 : 0);
const missing = (n) => ELEMENTS.reduce((sum, k) => sum + Math.max(0, n.cap[k] - n.full[k]), 0);
const closed = (e) => missing(e.was) - missing(e.now);
const AXIS = { ehp: (e) => e.life, hits: hitsGain, pool: poolGain, resist: closed };
// Одно число защиты по важности, которую задал игрок.
const tough = (e, goals) => { const all = Object.keys(AXIS), sum = all.reduce((n, k) => n + goals[k], 0); return all.reduce((n, k) => n + (goals[k] ? AXIS[k](e) * goals[k] : 0), 0) / sum; };
const then = (x) => x.later || x;
// Вес этапа после кампании в главном выборе. Пока до неё далеко, этапы равны. Когда кампания почти пройдена, важнее то, что будет после.
const EVENLY = 0.5, LATE = 0.8, MAPS = 65; // 65: уровень первых карт
const lateOf = (level) => (level >= MAPS ? LATE : EVENLY);
const mix = ({ late = EVENLY } = {}) => (x, f) => (x.later ? f(x) * (1 - late) + f(x.later) * late : f(x));
const worthOf = (focus, goals) => (e) => gain({ damage: e.damage, life: tough(e, goals) }, focus);
const BEST = "Лучший выбор", TWIN = "Не хуже первого", NOW = "Лучший сейчас", END = "Лучший после кампании", RARE = "С особыми рунами, прочитай оговорки", MINE = "Твой выбор";
// Руну можно заменить другой, поэтому главный набор выбираем по обоим этапам сразу, а лучший для каждого называем отдельно.
const MODES = (focus, goals = GOALS) => {
  const both = mix(goals), w = worthOf(focus, goals), lack = (e) => missing(e.now) * 0.01; // при равной пользе выше тот, кому до предела стихий не хватает меньше
  return [
    { id: "even", name: BEST, score: (x) => both(x, w) - both(x, lack) },
    { id: "now", name: NOW, staged: true, score: (x) => w(x) - lack(x) },
    { id: "end", name: END, staged: true, score: (x) => w(then(x)) - lack(then(x)) },
    { id: "life", name: "Живучесть (EHP)", score: (x) => both(x, (e) => e.life + Math.min(e.damage, 0) * 0.3) },
    { id: "hits", name: "Пережить сильный удар", score: (x) => both(x, (e) => hitsGain(e) + Math.min(e.damage, 0) * 0.3) },
    { id: "pool", name: "Больше здоровья", score: (x) => both(x, poolGain) + both(x, w) * 0.01 },
    { id: "resist", name: "Закрыть сопротивления", score: (x) => both(x, closed) + both(x, w) * 0.01 },
    { id: "damage", name: "Больше урона", score: (x) => both(x, (e) => e.damage + Math.min(e.life, 0) * 0.3) },
  ];
};
const EQUAL = 0.25, EVEN = 1; // польза и нехватка стихий, разницу меньше которых игрок не заметит
const kinds = (s) => new Set(s.picks.map((p) => p.rune)).size;
// Первый набор и равный ему. Из равных первым идёт тот, где меньше разных рун: его проще собрать.
function leaders(sets, mode) {
  const order = (a, b) => kinds(a) - kinds(b) || keyOf(a.picks).localeCompare(keyOf(b.picks)), [top] = [...sets].sort((a, b) => mode.score(b.x) - mode.score(a.x) || order(a, b));
  if (!top) return [];
  const lack = (s) => mix()(s.x, (e) => missing(e.now)), same = (s) => Math.abs(mode.score(s.x) - mode.score(top.x)) < EQUAL && Math.abs(lack(s) - lack(top)) < EVEN;
  return sets.filter(same).sort(order).slice(0, 2);
}
const BEAM = 3, USEFUL = 0.05, WHOLE = 160, SHOWN = 7;
const felt = (x) => [x, x.later].filter(Boolean).some((e) => Math.abs(e.damage) >= USEFUL || Math.abs(e.life) >= USEFUL || Math.abs(hitsGain(e)) >= USEFUL);
const ways = (n, k) => { let r = 1; for (let i = 1; i <= k; i++) r = (r * (n + i - 1)) / i; return r; };
function multisets(list, size, from = 0) { return size ? list.slice(from).flatMap((p, i) => multisets(list, size - 1, from + i).map((rest) => [p, ...rest])) : [[]]; }
const LOWER = ["perfect", "greater", "usual", "lesser"];

// compare(a, b): разница двух ответов движка, её даёт exact.js. items: вещи, которые уже решено надеть.
// whole: если наборов немного, считаем все до одного. rare: отдельно пробуем ядра душ и особые руны.
function* fill({ holes, tier, focus, goals = GOALS, items = [], pick = "", modes = MODES(focus, goals), whole = false, rare = false, had = [], pool = null }, compare) {
  const total = Object.values(holes).reduce((n, x) => n + x, 0), ask = (sets) => ({ had, list: sets.map((runes) => ({ items, runes })) });
  const [bare] = yield ask([{}]);
  const self = { picks: [], runes: {}, raw: bare, x: compare(bare, bare) };
  if (!total || bare.bad) return { bare: self, best: [], tier, checked: 0, full: true };
  const known = new Map();
  function* count(list) {
    const fresh = [...new Map(list.map((p) => [keyOf(p), p])).entries()].filter(([k]) => !known.has(k)).map(([k, picks]) => ({ k, picks, runes: assign(picks, holes) })).filter((s) => s.runes);
    if (!fresh.length) return;
    const got = yield ask(fresh.map((s) => s.runes));
    fresh.forEach((s, i) => { if (!got[i].bad) known.set(s.k, { ...s, raw: got[i], x: compare(got[i], bare) }); });
  }
  // Уровня для больших рун ещё нет: берём размер поменьше.
  let all = [], size = tier;
  for (const t of LOWER.slice(LOWER.indexOf(tier))) { all = pool || choices(holes, (size = t)); yield* count(all.map((p) => [p])); if (known.size) break; }
  const ranked = (list, mode) => [...list].sort((a, b) => mode.score(b.x) - mode.score(a.x) || keyOf(a.picks).localeCompare(keyOf(b.picks)));
  // Поиск пучком по каждой цели. Возвращает лучший набор цели среди полных.
  function* hunt(singles, goalsNow) {
    const use = singles.map((s) => s.picks[0]), fronts = goalsNow.map((mode) => ({ mode, front: ranked(singles, mode).slice(0, BEAM) }));
    for (let n = 2; n <= total; n++) {
      const next = new Map(fronts.map((f) => [f, f.front.flatMap((s) => use.map((p) => [...s.picks, p]))]));
      yield* count([...next.values()].flat());
      for (const [f, list] of next) {
        const grown = ranked([...new Set(list.map(keyOf))].map((k) => known.get(k)).filter(Boolean), f.mode);
        if (grown.length) f.front = grown.slice(0, BEAM);
      }
    }
    return fronts;
  }
  // Руну, от которой не меняются ни урон, ни защита, дальше не пробуем.
  const singles = [...known.values()].filter((s) => felt(s.x)), want = modes.filter((m) => !m.staged || self.x.later);
  const fronts = yield* hunt(singles, want), full = whole && ways(singles.length, total) <= WHOLE;
  if (full) yield* count(multisets(singles.map((s) => s.picks[0]), total));
  const size1 = Math.max(0, ...[...known.values()].map((s) => s.picks.length)), filled = () => [...known.values()].filter((s) => s.picks.length === size1 && felt(s.x)), usual = filled();
  // Набор, который игрок уже выбрал, остаётся в списке, даже если лучшим стал другой.
  const mine = pick ? pick.split("|").map((x) => { const [at, rune] = x.split(":"); return { rune, ...(at === "*" ? {} : { at }) }; }) : [];
  const best = new Map(), put = (s, name) => { const k = keyOf(s.picks); if (best.has(k)) best.get(k).modes.push(name); else best.set(k, { ...s, key: k, modes: [name] }); };
  for (const { mode } of fronts) {
    const twins = mode.id === "even" ? leaders(usual, mode) : [], lead = [...best.values()][0], first = ranked(usual, mode)[0];
    // Если первый набор так же хорош и по этой цели, она его: иначе равный выглядел бы лучше.
    const s = twins[0] || (lead && first && mode.score(first.x) - mode.score(lead.x) < EQUAL ? lead : first);
    if (!s || mode.score(s.x) < 0.5) continue;
    put(s, mode.name);
    if (twins[1]) put(twins[1], TWIN);
  }
  let checked = usual.length;
  if (rare && want[0]) {
    const pool = specials(holes), lead = [...best.values()][0];
    yield* count(pool.map((p) => [p]));
    const good = ranked(pool.map((p) => known.get(keyOf([p]))).filter((s) => s && felt(s.x) && want[0].score(s.x) > 0.5), want[0]).slice(0, 6);
    if (good.length) {
      const [f] = yield* hunt([...good, ...ranked(singles, want[0]).slice(0, 4)], want.slice(0, 1)), top = f.front[0];
      checked = filled().length;
      if (top && top.picks.length === size1 && top.picks.some((p) => !COMMON.test(p.rune)) && (!lead || want[0].score(top.x) - want[0].score(lead.x) >= 1)) put(top, RARE);
    }
  }
  if (mine.length) yield* count([mine]);
  if (known.has(pick) && !best.has(pick)) best.set(pick, { ...known.get(pick), key: pick, modes: [MINE] });
  const more = want[0] && best.size ? ranked(usual, want[0]).filter((s) => !best.has(keyOf(s.picks)) && want[0].score(s.x) >= 0.5) : [];
  return { bare: self, best: [...best.values()], more, all, tier: size, checked, full };
}
// Что показать про набор: руны по местам и числа.
const shown = (runes) => ORDER.filter((p) => runes[p]?.length).map((place) => ({ place, runes: [...new Set(runes[place])].map((en) => ({ name: ruName(en), n: runes[place].filter((x) => x === en).length, en })) }));
const flat = (runes) => { const all = Object.values(runes).flat(); return [...new Set(all)].map((en) => ({ name: ruName(en), n: all.filter((x) => x === en).length })); };
// Строки особой руны игрок должен увидеть сам: расчёт понимает в них не всё.
const KIND_AT = (at) => Object.keys(KINDS).filter((k) => KINDS[k] === at);
const linesOf = (rune, place) => { const by = THINGS[rune]?.[3] || {}; return KIND_AT(place).concat(place === BOW ? [] : ["Armour"]).flatMap((k) => by[k] || []); };
const rareNotes = (runes) => Object.entries(runes).flatMap(([place, list]) => [...new Set(list)].filter((r) => !COMMON.test(r)).map((r) => ({ name: ruName(r), lines: linesOf(r, place), mana: linesOf(r, place).some((l) => /из маны/.test(l)) })));

// --- Польза каждого гнезда ---
const R1 = (n) => Math.round(n), NAMES = { fire: "огонь", cold: "холод", lightning: "молния" }, BLOWS = { physical: "физический удар", fire: "удар огнём", cold: "удар холодом", lightning: "удар молнией", chaos: "удар хаосом" };
// Что руна изменила на самом деле. Сопротивление сверх предела прямо называем запасом.
function facts(e) {
  const out = [], { was, now } = e, move = (name, a, b, unit = "") => { if (Number.isFinite(a) && Number.isFinite(b) && R1(a) !== R1(b)) out.push(`${name} ${R1(a)} → ${R1(b)}${unit}`); };
  move("здоровье", was.life, now.life);
  for (const k of ELEMENTS) {
    const a = Math.min(was.full[k], was.cap[k]), b = Math.min(now.full[k], now.cap[k]), spare = R1(now.full[k] - now.cap[k]);
    if (R1(was.full[k]) === R1(now.full[k])) continue;
    out.push(R1(a) === R1(b) ? `${NAMES[k]} уже ${R1(b)}%, всё ушло в запас: ${spare}` : `${NAMES[k]} ${R1(a)} → ${R1(b)}%${spare > 0 ? ` и запас ${spare}` : ""}`);
  }
  if (was.hits && now.hits) for (const k of Object.keys(BLOWS)) if (Math.abs(now.hits[k] / was.hits[k] - 1) >= 0.02) move(BLOWS[k], was.hits[k], now.hits[k]);
  move("броня", was.armour, now.armour);
  move("уклонение", was.evasion, now.evasion);
  move("шанс уклониться", was.evade, now.evade, "%");
  move("мана", was.pool, now.pool);
  move("дух", was.spirit, now.spirit);
  return out;
}
// Раскладываем набор на шаги: последней идёт руна, без которой теряем меньше всего. Потом пробуем на её месте все остальные.
function* explain({ holes, focus, goals, chosen, all }, compare) {
  const w = worthOf(focus, goals), worth = (e) => mix(goals)(e, w), known = new Map();
  function* raws(list) {
    const fresh = [...new Map(list.map((p) => [keyOf(p), p])).values()].filter((p) => !known.has(keyOf(p)));
    if (fresh.length) { const got = yield { list: fresh.map((p) => ({ items: [], runes: assign(p, holes) || {} })) }; fresh.forEach((p, i) => known.set(keyOf(p), got[i])); }
    return list.map((p) => known.get(keyOf(p)));
  }
  const without = (list, i) => list.filter((_, j) => j !== i), steps = [];
  let left = chosen.picks;
  while (left.length) {
    const cut = left.map((_, i) => without(left, i)), [top, ...rest] = yield* raws([left, ...cut]);
    const i = rest.map((r, n) => ({ n, e: compare(top, r) })).sort((a, b) => worth(a.e) - worth(b.e) || a.n - b.n)[0];
    steps.unshift({ rune: left[i.n].rune, name: ruName(left[i.n].rune), e: i.e });
    left = cut[i.n];
  }
  const last = steps.at(-1), at = chosen.picks.findIndex((p) => p.rune === last.rune), base = without(chosen.picks, at);
  const tries = all.filter((p) => p.rune !== last.rune && assign([...base, p], holes));
  const [bare, ...got] = yield* raws([base, ...tries.map((p) => [...base, p])]);
  const seen = new Set(), others = tries.map((p, i) => ({ rune: p.rune, name: ruName(p.rune), bad: got[i].bad, e: got[i].bad ? null : compare(got[i], bare) })).filter((x) => !x.bad).map((x) => ({ ...x, worth: worth(x.e) })).sort((a, b) => b.worth - a.worth).filter((x) => !seen.has(x.rune) && seen.add(x.rune));
  const say = (x) => ({ name: x.name, en: x.rune, life: x.e.life, later: x.e.later?.life ?? null, damage: x.e.damage, now: facts(x.e), then: x.e.later ? facts(x.e.later) : [] });
  return { steps: steps.map(say), others: others.slice(0, 5).map(say), idle: others.slice(5).filter((x) => !felt(x.e)).map((x) => x.name) };
}
// Чем заменить часть рун после кампании, чтобы из главного набора вышел лучший для неё.
function changeLater(lead, end, compare) {
  if (!lead || !end || lead.key === end.key || !lead.x.later) return null;
  const extra = (a, b) => { const left = b.picks.map((p) => p.rune); return a.picks.map((p) => p.rune).filter((r) => { const i = left.indexOf(r); if (i < 0) return true; left.splice(i, 1); return false; }); };
  const e = compare(end.raw, lead.raw), count = (list) => flat({ all: list });
  return { key: end.key, from: count(extra(lead, end)), to: count(extra(end, lead)), life: then(e).life, low: ELEMENTS.filter((k) => then(e).was.full[k] < then(e).was.cap[k] && then(e).now.full[k] > then(e).was.full[k]) };
}

// План для надетого: руны, потом выбранные замены, и только после них считаем, что даст следующая.
// chain: замены, которые игрок уже добавил в план. rivals: кого ещё пробовать.
function* plan({ holes, tier, focus, goals = GOALS, rare = false, had = [], min, risk, keep = [], pick = "", chain = [], rivals = [] }, compare) {
  const { bare, best, more = [], all = [], tier: size, checked, full } = yield* fill({ holes, tier, focus, goals, pick, whole: true, rare, had }, compare);
  const chosen = best.find((b) => b.key === pick) || best[0] || bare;
  const why = chosen.picks.length ? yield* explain({ holes, focus, goals, chosen, all }, compare) : null;
  // Вещь уносит с собой и гнёзда: руны, задуманные для этого места, в новую сами не перейдут.
  const without = (items) => Object.fromEntries(Object.entries(chosen.runes).filter(([place]) => !items.some((i) => i.place === place)));
  const sets = [{ items: [], runes: chosen.runes }, ...chain.map((_, i) => ({ items: chain.slice(0, i + 1), runes: without(chain.slice(0, i + 1)) }))];
  const got = yield { list: [{ items: [], runes: {} }, ...sets], final: true };
  const start = got[0], exactly = compare(got[1], start);
  const view = (b) => { const e = b.key === chosen.key ? exactly : b.x; return { key: b.key || keyOf(b.picks), modes: b.modes || [], places: shown(b.runes), e, reserve: reserve(e.now, e.later?.now), notes: rareNotes(b.runes) }; };
  const variants = best.map(view), others = more.slice(0, Math.max(0, SHOWN - best.length)).map(view);
  const key = (name) => variants.find((v) => v.modes.includes(name))?.key || "", twin = key(TWIN), ahead = key(NOW);
  const steps = got.slice(1), links = chain.map((c, i) => ({ ...c, e: compare(steps[i + 1], steps[i]), loses: !!chosen.runes[c.place] }));
  const top = steps.at(-1), next = rivals.filter((r) => !chain.some((c) => c.place === r.place || c.id === r.id));
  const tried = next.length ? yield { list: next.map((r) => ({ items: [...chain, r], runes: without([...chain, r]) })), final: true } : [];
  const list = next.map((r, i) => {
    const e = compare(tried[i], top), view = { comfort: r.comfort || [], special: r.special || [], again: r.again || 0, exact: e };
    return { id: r.id, name: r.name, slot: r.slot, place: r.place, old: r.old, owed: r.owed || [], sure: r.sure, e, loses: !!chosen.runes[r.place], worth: mix(goals)(e, (x) => gain(x, focus)), contest: contest(view, e.later ? { ...e, damage: Math.max(e.damage, e.later.damage), life: Math.max(e.life, e.later.life) } : e, { keep }), bad: tried[i].bad || e.broken.length || risky(view, { risk }) || (e.later && risky({ exact: e.later }, { risk })) };
  }).filter((r) => !r.bad && r.worth >= min && Math.min(r.e.damage, r.e.hit ?? 0) > -risk).sort((a, b) => b.worth - a.worth || a.id - b.id);
  const sum = compare(top, start);
  return { twin, ahead: ahead === variants[0]?.key ? "" : ahead, variants, others, why, swap: changeLater(chosen.key === best[0]?.key ? best[0] : null, best.find((b) => b.modes.includes(END)), compare), size, checked, full,
    picked: chosen.key || "", chain: links, sum, reserve: reserve(sum.now, sum.later?.now), next: list.slice(0, 5), tried: next.length };
}

// Новая вещь с рунами против надетой с рунами: пустые гнёзда бывают у обеих, иначе сравнение нечестное.
function* fit({ id, place, mine, theirs, tier, focus, goals = GOALS, cores = null }, compare) {
  const mode = MODES(focus, cores ? { ehp: 1, hits: 0, pool: 0, resist: 0, late: goals.late } : goals).slice(0, 1), items = [{ place, id }], ask = (n, list, pool) => fill({ holes: n ? { [place]: n } : {}, tier, focus, goals, items: list, modes: mode, pool }, compare);
  const a = yield* ask(mine, items, cores), b = yield* ask(theirs, []);
  const x = a.best[0] || a.bare, y = b.best[0] || b.bare;
  if (x.raw.bad || y.raw.bad) return null;
  const [now, was] = yield { list: [{ items, runes: x.runes }, { items: [], runes: y.runes }], final: true };
  return { place, cores: !!cores, put: Object.values(x.runes).flat(), e: compare(now, was), runes: flat(x.runes), worn: flat(y.runes) };
}
// Руна для одной надетой вещи из общего набора: набор тот же, что на вкладке «Руны», а называем часть этой вещи и что даёт именно она.
function* mount({ holes, place, tier, focus, goals = GOALS, pick = "" }, compare) {
  const { best } = yield* fill({ holes, tier, focus, goals, pick, modes: MODES(focus, goals).slice(0, 1) }, compare);
  const chosen = best.find((b) => b.key === pick) || best[0], mine = chosen?.runes[place];
  if (!mine) return { place, runes: [], rest: chosen ? shown(chosen.runes) : [] };
  const [bare, own] = yield { list: [{ items: [], runes: {} }, { items: [], runes: { [place]: mine } }], final: true };
  return { place, runes: flat({ [place]: mine }), e: compare(own, bare), rest: shown(chosen.runes).filter((x) => x.place !== place) };
}
const names = (list) => list.map((r) => (r.n > 1 ? `${r.n} × ${r.name}` : r.name)).join(", ");
const kindOf = (f, { focus, min }) => weighBoth(f.e, focus, min).kind;

module.exports = { choices, mix, worthOf, MODES, COMMON, linesOf, SOCKETED, TIERS, AXES, GOALS, MOST, cleanGoals, facts, specials, rareIn, lateOf, hitsGain, empty, ruleOf, forRunes, coresFor, countIn, reserve, assign, fill, plan, fit, mount, names, kindOf, ruName };
