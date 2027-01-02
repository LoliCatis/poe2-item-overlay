"use strict";
// Полный план улучшений: вещи сразу с их рунами, руны в надетом (и поверх занятых гнёзд), самоцвет и поддержка.
// Шаги влияют друг на друга, поэтому каждое состояние персонажа движок считает целиком, а проценты не складываются.
const { fill, choices, mix, worthOf, MODES, COMMON, SOCKETED, TIERS, GOALS, ruName, linesOf } = require("./runes");
const { weigh, gain } = require("./exact");
const { contest, thirst } = require("./advice");
const { arrange, shortOf, ATTRS } = require("./order");
const { matchLine } = require("./item");

const ITEMS = 4;       // больше вещей за один план не меняем
const PER_PLACE = 3, WIDE = 8, NEXT = 12, TOP = 5; // сколько кандидатов и рун доводим до следующего круга
const GIFT = 3; // меньшую прибавку живучести «Стеклянная пушка» не замечает
const SEEN = 0.5;       // польза, с которой шаг вообще стоит пробовать: прибавку одного урона общий счёт делит пополам
const SWAP_LEAST = 1;  // ради меньшей прибавки занятое гнездо не трогаем: прежняя руна пропадёт
const FLOOR = -35;     // ниже этой потери живучести не заходит даже «Стеклянная пушка»
const WANTED = 5;      // с такой пользой скажем и о вещи, которой не хватает характеристик
const ATTR = /силы|ловкости|интеллекта/;
const AIMS = { even: "Урон и живучесть", glass: "Стеклянная пушка" };

// Какие обычные руны уже стоят. null: узнать не вышло, тогда их не трогаем.
// Ответ помним: окно спрашивает о тех же вещах при каждой перерисовке.
const remembered = new Map();
function held(item) {
  const key = JSON.stringify([item.slot, item.runes, item.runeUnknown, (item.mods || []).filter((m) => m.rune).map((m) => [m.ref, m.value])]);
  if (!remembered.has(key)) { if (remembered.size > 200) remembered.clear(); remembered.set(key, recall(item)); }
  return remembered.get(key);
}
function recall(item) {
  const place = SOCKETED[item.slot];
  if (!place) return [];
  if (item.runes) return item.runes.every((r) => COMMON.test(r)) ? [...item.runes] : null;
  if (item.runeUnknown) return null;
  const out = [];
  for (const m of (item.mods || []).filter((x) => x.rune)) {
    let found = null;
    for (const tier of Object.keys(TIERS)) for (const { rune } of choices({ [place]: 1 }, tier)) for (const line of linesOf(rune, place)) {
      const hit = matchLine(line), n = hit && hit.ref === m.ref && hit.value ? m.value / hit.value : 0;
      if (n >= 1 && Math.abs(n - Math.round(n)) < 0.02 && n <= 4 && (!found || n < found.n)) found = { rune, n: Math.round(n) };
    }
    if (!found) return null;
    for (let i = 0; i < found.n; i++) out.push(found.rune);
  }
  return out;
}

// --- Состояние персонажа ---
// items: { место: кандидат }, put: новые руны в пустых гнёздах, over: полный список рун места, где меняли и занятые.
const START = { items: {}, put: {}, over: {}, gem: null };
function ask(s, worn, nodes = []) {
  const items = Object.entries(s.items).map(([place, x]) => ({ place, id: x.id })), runes = {}, strip = [];
  for (const [place, list] of Object.entries(s.put)) if (list.length) runes[place] = list;
  for (const [place, list] of Object.entries(s.over)) {
    // У вещи из файла руны снимает движок. У прочитанной в игре они лежат среди свойств, поэтому берём её запись без них.
    if (worn[place].bare) items.push({ place, id: worn[place].bare }); else strip.push(place);
    runes[place] = [...list, ...(s.put[place] || [])];
  }
  return { items, runes, ...(strip.length ? { strip } : {}), ...(s.gem ? { gem: s.gem.ask } : {}), ...(nodes.length ? { nodes } : {}) };
}
const wearing = (s, x) => { const { [x.place]: a, ...put } = s.put, { [x.place]: b, ...over } = s.over; return { ...s, items: { ...s.items, [x.place]: x }, put, over }; };

// worn: надетое с гнёздами { place, slot, name, empty, runes, bare }. list: кандидаты. gem: замена поддержки без потерь. nodes: следующие таланты.
function* full({ worn: wornList, list = [], gem = null, nodes = [], tier, focus = "even", goals = GOALS, aim = "even", keep = [], min = 1, had = [] }, compare) {
  const worn = Object.fromEntries(wornList.map((w) => [w.place, w])), glass = aim === "glass", both = mix(goals), solid = worthOf(focus, goals);
  const score = (e) => both(e, (x) => (glass ? x.damage + x.life * 0.05 : solid(x)));
  const mode = glass ? { id: "glass", name: AIMS.glass, score } : MODES(focus, goals)[0];
  const known = new Map();
  let base = null;
  function* count(states, extra = {}) {
    const sets = states.map((s) => ask(s, worn)), keys = sets.map((x) => JSON.stringify(x)), fresh = [...new Set(keys)].filter((k) => !known.has(k));
    if (fresh.length) { const got = yield { had, list: fresh.map((k) => JSON.parse(k)), ...extra }; fresh.forEach((k, i) => known.set(k, got[i])); }
    return keys.map((k) => known.get(k));
  }
  // «Стеклянной пушке» живучесть не нужна, но даром она её берёт: урон не падает, а прибавка заметна.
  const gift = (e) => glass && e.damage > -0.5 && falls(e) >= GIFT;
  const view = (x, e) => ({ comfort: x.comfort || [], special: x.special || [], again: x.again || 0, exact: e });
  const falls = (e) => both(e, (x) => x.life);
  // Можно ли принять шаг: e это разница с состоянием до него, all это разница со всем нынешним.
  // s: кого надели. Вещь не поможет надеть саму себя, и запрет по мане тот же, что на карточке.
  const asksOf = (s) => Object.values(s.items).flatMap((i) => i.asks || []), sound = (s, all) => !all.broken.length && !shortOf(asksOf(s), all).length && thirst(all) == null;
  const allowed = (e, all, x, s) => {
    if (e.broken.length || !sound(s, all) || e.now.spirit < e.was.spirit) return false;
    if (x && (contest(view(x, e), { ...e, damage: 100 }, { keep }, true) && keep.length)) return false;
    if (glass) return (e.damage >= min || gift(e)) && falls(all) >= FLOOR;
    if (x && contest(view(x, e), e, { keep })) return false;
    return weigh(e, focus, min) === "better" && (!e.later || weigh({ ...e.later, broken: [] }, focus, min) !== "worse");
  };
  // Всем хороша, мешает только нехватка силы, ловкости или интеллекта.
  const poorOnly = (r) => { const e = compare(r.raw, raw), all = compare(r.raw, base), lack = [...all.broken, ...shortOf(r.x.asks, all)]; return lack.length > 0 && lack.every((t) => ATTR.test(t)) && allowed({ ...e, broken: [], ...(e.later ? { later: { ...e.later, broken: [] } } : {}) }, { ...all, broken: [] }, r.x, { items: {} }); };
  const ranked = (rows) => rows.filter((r) => !r.raw.bad).sort((a, b) => b.gain - a.gain || a.order - b.order);

  // 1. Руны в пустые гнёзда надетого: вещь сравниваем уже с ними, иначе она закрывала бы дыру, которую закроют руны.
  const holesOf = (s) => Object.fromEntries([...wornList.filter((w) => !s.items[w.place]), ...Object.values(s.items)].filter((w) => w.empty > 0 && SOCKETED[w.slot]).map((w) => [w.place, w.empty]));
  function* inserted(s) {
    const clean = { ...s, put: {}, over: {} }, holes = holesOf(clean);
    if (!Object.keys(holes).length) return { s: clean, use: [] };
    const r = yield* fill({ holes, tier, focus, goals, items: ask(clean, worn).items, modes: [mode], whole: true, had }, compare), best = r.best[0];
    return { s: best ? { ...clean, put: best.runes } : clean, tier: r.tier };
  }
  [base] = yield* count([START]);
  if (base.bad) return { aim, steps: [], sum: null };
  let { s: state } = yield* inserted(START), raw = (yield* count([state]))[0];
  if (!raw.bad && !sound(state, compare(raw, base))) { state = START; raw = base; }

  // 2. Вещи по одной, каждая поверх уже выбранных. Первый круг без рун, лучших пробуем и с рунами.
  const alone = (x) => gain(x.e, glass ? "damage" : focus), places = new Map();
  for (const x of [...list].sort((a, b) => alone(b) - alone(a) || a.id - b.id)) { const here = places.get(x.place) || []; if (here.length < PER_PLACE) places.set(x.place, [...here, x]); }
  if (glass) for (const x of [...list].filter((x) => gift(x.e)).sort((a, b) => b.e.life - a.e.life || a.id - b.id)) { const here = places.get(x.place) || []; if (!here.includes(x) && here.length < PER_PLACE * 2) places.set(x.place, [...here, x]); }
  let pool = [...places.values()].flat();
  const wanting = new Set(); // хороши, но не хватает характеристик
  const runes = choices({ "Body Armour": 1, Helmet: 1, "Weapon 1": 1 }, tier);
  for (let n = 0; n < ITEMS && pool.length; n++) {
    const now = raw, open = pool.filter((x) => !state.items[x.place] && !Object.values(state.items).some((y) => y.id === x.id));
    const plain = open.map((x) => wearing(state, x)), got = yield* count(plain);
    const rows = open.map((x, i) => ({ x, order: x.id, s: plain[i], raw: got[i], gain: got[i].bad ? -1e9 : score(compare(got[i], now)) })), first = ranked(rows);
    const rich = first.slice(0, WIDE).filter((r) => r.x.empty > 0).flatMap((r) => runes.filter((p) => !p.at || p.at === r.x.place).filter((p) => (r.x.place === "Weapon 1") === (p.at === "Weapon 1")).map((p) => ({ x: r.x, order: r.order, s: { ...r.s, put: { ...r.s.put, [r.x.place]: Array(r.x.empty).fill(p.rune) } } })));
    const more = yield* count(rich.map((r) => r.s));
    const all = ranked([...rows, ...rich.map((r, i) => ({ ...r, raw: more[i], gain: more[i].bad ? -1e9 : score(compare(more[i], now)) }))]);
    const best = all.find((r) => r.gain >= (glass ? min : SEEN) && allowed(compare(r.raw, now), compare(r.raw, base), r.x, r.s)) || (glass && all.find((r) => !r.raw.bad && gift(compare(r.raw, now)) && allowed(compare(r.raw, now), compare(r.raw, base), r.x, r.s)));
    for (const r of all) if (r.gain >= WANTED && poorOnly(r)) wanting.add(r.x);
    if (!best) break;
    state = best.s; raw = best.raw;
    pool = [...new Set(all.map((r) => r.x))].slice(0, NEXT);
  }
  // 3. Комплект решён: руны во все пустые гнёзда подбираем заново, потом пробуем занятые.
  if (Object.keys(state.items).length) { const r = yield* inserted(state), [x] = yield* count([r.s]); if (!x.bad && score(compare(x, raw)) > -0.5 && sound(r.s, compare(x, base))) { state = r.s; raw = x; } }
  const swaps = () => wornList.filter((w) => !state.items[w.place] && w.runes?.length).flatMap((w) => { const on = state.over[w.place] || w.runes; return [...new Set(on)].map((old) => ({ place: w.place, kind: "over", at: on.indexOf(old), on })); });
  const ours = () => Object.entries(state.put).flatMap(([place, on]) => [...new Set(on)].map((old) => ({ place, kind: "put", at: on.indexOf(old), on })));
  const turn = (s, h, rune) => ({ ...s, [h.kind]: { ...s[h.kind], [h.place]: h.on.map((r, i) => (i === h.at ? rune : r)) } });
  const fits = (h) => runes.filter((p) => (h.place === "Weapon 1") === (p.at === "Weapon 1")).map((p) => p.rune).filter((r, i, a) => a.indexOf(r) === i && r !== h.on[h.at]);
  for (let n = 0; n < 6; n++) {
    const spots = swaps(), tries = spots.flatMap((h) => fits(h).map((rune) => ({ h, rune, s: turn(state, h, rune) })));
    if (!tries.length) break;
    const got = yield* count(tries.map((t) => t.s)), rows = tries.map((t, i) => ({ ...t, order: i, raw: got[i], gain: got[i].bad ? -1e9 : score(compare(got[i], raw)) })), one = ranked(rows);
    // Занятое гнездо иногда окупается, только если заодно поменять и новую руну рядом.
    const near = ours(), pairs = near.length ? spots.flatMap((h) => one.filter((r) => r.h === h).slice(0, TOP).flatMap((r) => near.flatMap((m) => [...new Set(one.slice(0, 40).map((x) => x.rune))].slice(0, TOP).concat(fits(m).filter((x) => /Body|Glacial|Desert|Storm/.test(x))).filter((x, i, a) => a.indexOf(x) === i && fits(m).includes(x)).map((rune) => ({ h, rune: r.rune, s: turn(r.s, m, rune), order: 1e3 }))))) : [];
    const two = n < 2 ? yield* count(pairs.map((p) => p.s)) : [];
    const best = ranked([...rows, ...(n < 2 ? pairs.map((p, i) => ({ ...p, raw: two[i], gain: two[i].bad ? -1e9 : score(compare(two[i], raw)) - 0.3 })) : [])])[0];
    if (!best || best.gain < SWAP_LEAST || !allowedRunes(compare(best.raw, raw), compare(best.raw, base), best.s)) break;
    state = best.s; raw = best.raw;
  }
  function allowedRunes(e, all, s) { return !e.broken.length && sound(s, all) && !(e.now.spirit < e.was.spirit) && (!glass || falls(all) >= FLOOR); }
  if (gem) { const s = { ...state, gem }, [x] = yield* count([s]), e = !x.bad && compare(x, raw); if (e && score(e) >= SEEN && allowed(e, compare(x, base), null, s)) { state = s; raw = x; } }

  // 4. Вещь, без которой итог не хуже, в плане лишняя.
  for (const place of Object.keys(state.items)) {
    const { [place]: x, ...items } = state.items, { [place]: a, ...put } = state.put, w = worn[place];
    const back = { ...state, items, put: w?.empty > 0 && a ? { ...put, [place]: Array(w.empty).fill(a[0]) } : put }, [r] = yield* count([back]);
    if (!r.bad && score(compare(raw, r)) < SEEN && !gift(compare(raw, r)) && sound(back, compare(r, base))) { state = back; raw = r; }
  }
  // 5. Порядок: сначала то, что сейчас даёт больше всего, но только если это уже можно надеть. Последний шаг приводит ровно к посчитанному итогу.
  const units = [...new Set([...Object.keys(state.items), ...Object.keys(state.put).filter((p) => state.put[p].length), ...Object.keys(state.over)])].map((place) => ({ place }));
  if (state.gem) units.push({ gem: true });
  const add = (s, u) => (u.gem ? { ...s, gem: state.gem } : { ...s, items: state.items[u.place] ? { ...s.items, [u.place]: state.items[u.place] } : s.items, put: state.put[u.place] ? { ...s.put, [u.place]: state.put[u.place] } : s.put, over: state.over[u.place] ? { ...s.over, [u.place]: state.over[u.place] } : s.over });
  const whole = (us) => us.reduce(add, START);
  if (units.length && (yield* count([state]))[0].bad) return { aim, steps: [], sum: null };
  const dress = yield* arrange(units, { count: (sets) => count(sets.map(whole)), asks: (u) => state.items[u.place]?.asks, gain: (a, b) => score(compare(a, b)), compare, base });
  const path = [{ s: START }]; for (const p of dress.path) path.push({ ...p, s: add(path.at(-1).s, p.u) });
  const end = path.at(-1).s, stuck = dress.stuck.filter((x) => state.items[x.u.place]).map((x) => ({ ...state.items[x.u.place], lack: x.lack }));
  // О вещи, которой не хватило характеристик, судим по итогу плана: он мог их уже дать или занять место лучшей.
  for (const x of wanting) if (!Object.values(end.items).some((y) => y.id === x.id) && !end.items[x.place] && !stuck.some((y) => y.place === x.place)) {
    const [r] = yield* count([wearing(end, x)]);
    if (!r.bad) { const all = compare(r, base), lack = [...all.broken, ...shortOf((x.asks || []).filter((a) => !all.broken.some((b) => b.endsWith(ATTRS[a.key]))), all)]; if (lack.length && lack.every((t) => ATTR.test(t))) stuck.push({ ...x, lack, gain: score(compare(r, raw)) }); }
  }
  const exactly = yield { had, final: true, list: [...path.map((p) => ask(p.s, worn)), ...nodes.map((_, i) => ask(end, worn, nodes.slice(0, i + 1)))] };
  const named = (l) => [...new Set(l)].map((en) => ({ en, name: ruName(en), n: l.filter((x) => x === en).length }));
  const steps = path.slice(1).map(({ u, off }, i) => {
    const e = exactly[i + 1].bad || exactly[i].bad ? null : compare(exactly[i + 1], exactly[i]);
    if (u.gem) return { kind: "gem", name: state.gem.name, old: state.gem.instead, off, e };
    const x = state.items[u.place], put = state.put[u.place] || [], over = state.over[u.place], was = over ? [...worn[u.place].runes] : [], on = over ? [...over] : [];
    // Что именно вставить поверх чего.
    for (const r of [...on]) { const k = was.indexOf(r); if (k >= 0) { was.splice(k, 1); on.splice(on.indexOf(r), 1); } }
    return { kind: x ? "wear" : "runes", place: u.place, slot: x?.slot || worn[u.place].slot, ...(x ? { id: x.id, name: x.name, old: x.old, special: x.special || [], lost: e ? contest(view(x, e), e, { keep }, true) : "" } : { name: worn[u.place].name }), put: named(put), over: on.map((to, k) => ({ from: ruName(was[k]), to: ruName(to), en: to })), off, e };
  });
  const last = path.length - 1, tail = exactly.slice(path.length);
  return { aim, steps, stuck: stuck.map(({ id, name, slot, place, lack }) => ({ id, name, slot, place, lack })), sum: last ? compare(exactly[last], exactly[0]) : null, later: nodes.map((id, i) => ({ id, e: tail[i].bad ? null : compare(tail[i], i ? tail[i - 1] : exactly[last]) })), checked: known.size };
}
// «Стеклянную пушку» сравниваем с обычным планом: её настоящая цена это живучесть, которую он дал бы на тех же вещах.
function* plans(q, compare) {
  const even = q.aim === "glass" ? yield* full({ ...q, aim: "even", nodes: [] }, compare) : null, r = yield* full(q, compare), less = (a, b) => ((1 + a / 100) / (1 + b / 100) - 1) * 100;
  const a = r.sum || { damage: 0, life: 0 }, b = even && (even.sum || { damage: 0, life: 0 });
  return { ...r, ...(even ? { price: { damage: less(a.damage, b.damage), life: less(a.life, b.life), ...(a.later || b.later ? { later: less(a.later?.life || 0, b.later?.life || 0) } : {}) } } : {}) };
}
module.exports = { full, plans, held, AIMS, FLOOR };
