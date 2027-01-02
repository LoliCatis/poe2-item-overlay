"use strict";
// Поиск замены на сайте торговли. Программа к сайту не обращается: адрес поиска и есть сам поиск (JSON, gzip, base64url),
// мы только собираем его, а открывает страницу игрок. Покупает и пишет продавцу тоже он.
// Сайт умеет складывать свойства с весами. Вес здесь это польза одного очка свойства этому персонажу, её измерил движок,
// поэтому ищем не «больше свойств», а «больше пользы». 100 очков это находка из прикидки «Что искать».
const { gzipSync } = require("zlib");
const TIERS = require("./data/tiers.json");
const { stats: STATS } = require("./data/trade.json");
const { slotKey, bowDps } = require("./judge");
const { gain, resolve, leadRefs } = require("./aims");
const { COMFORT } = require("./build");
const { russian } = require("./item");

const SITE = "https://www.pathofexile.com/trade2/search/poe2/";
// Сайт прибавляет к здоровью ещё и силу: одна сила это две единицы здоровья. Проверено на сайте 2027-01-02, кольцо с +26 к силе.
const LIFE = "# to maximum Life", STR = "# to Strength", PER_STR = 2;
const LEAGUE = "Conquerors of Wraeclast"; // пока не загрузили цены, своей лиги программа не знает
const CATEGORY = { ring: "accessory.ring", amulet: "accessory.amulet", belt: "accessory.belt", body_armour: "armour.chest", helmet: "armour.helmet", gloves: "armour.gloves", boots: "armour.boots", quiver: "armour.quiver", shield: "armour.shield", focus: "armour.focus", bow: "weapon.bow",
  sword1: "weapon.onesword", sword2: "weapon.twosword", axe1: "weapon.oneaxe", axe2: "weapon.twoaxe", mace1: "weapon.onemace", mace2: "weapon.twomace", spear: "weapon.spear", flail: "weapon.flail", dagger: "weapon.dagger", claw: "weapon.claw",
  quarterstaff: "weapon.warstaff", talisman: "weapon.talisman", crossbow: "weapon.crossbow", wand: "weapon.wand", sceptre: "weapon.sceptre", staff: "weapon.staff" };
// Сайт отказывает слишком тяжёлым запросам: пользы от пятнадцатого свойства всё равно нет.
const MOST = 14, CAP = 75;
// Программа не видит, сколько нашёл сайт, поэтому условия ослабляет игрок, по одной ступени за нажатие.
// share: какую долю пути от надетой до находки вещь должна закрыть. res: держать ли стихию у предела. any: не только мгновенный выкуп.
// Проверено на сайте 2027-01-02, кольцо: первая ступень пустая, последняя больше 10 000 вещей. Сайт ставит дешёвые вперёд, поэтому начинаем со строгого.
// evade, dps, run: то же для уклонения нагрудника, урона лука и бега. any: не только мгновенный выкуп, но и продавцы в сети. Кто не в сети, у того не купить.
const STEPS = [{ share: 0.4, res: true, evade: 1.8, dps: 1.3 }, { share: 0.3, res: false, evade: 1.45, dps: 1.15 }, { share: 0.15, res: false, evade: 1.15, dps: 1, soft: true }, { share: 0, res: false, any: true, soft: true }];
// Основа чистого уклонения даёт около 6,6 за каждый уровень требования: 379 на 54-м, 451 на 67-м (Path of Building, Data/Bases/body.lua).
// Для нового набора порог суммы мягче: там её держат ещё бег, дух, обереги и уклонение, а образцы гайда проходят первый же поиск.
// У нагрудника ещё мягче: в гайде на нём нет здоровья, главное там уклонение.
const QUICK = 14; // скорость атаки на колчане в гайде, строгая ступень просит её целиком
const QUIVER = [["# to Level of all Projectile Skills", 1], ["#% increased Attack Speed", 10], ["#% increased Damage with Bow Skills", 25], ["Adds # to # Lightning damage to Attacks", 15], ["Adds # to # Cold damage to Attacks", 12], ["Adds # to # Fire damage to Attacks", 12], ["Adds # to # Physical Damage to Attacks", 8]];
const SET_SHARE = [0.25, 0.15, 0.05, 0], BOW_MIN = 20;
const EVADE = 6.6, EVADE_PART = 50;
const CHARMS = { base: "implicit.stat_1416292992", more: "explicit.stat_2582079000" };
const FULL = new Set(["ring", "amulet", "belt", "body_armour", "helmet", "gloves", "boots"]);
const MONEY = { exalted: "экзальты", div: "дивайны" };

const say = (ref, v) => russian(ref, Array((ref.match(/#/g) || []).length).fill(Math.floor(v)));
const idOf = (ref, slot) => { const s = STATS[ref]; return Array.isArray(s) ? s[s[2].includes(slot) ? 0 : 1] : s || null; };
const ELEMENTS = { fire: "#% to Fire Resistance", cold: "#% to Cold Resistance", lightning: "#% to Lightning Resistance" };
const MANA = "# to maximum Mana", MANA_LIFE = 0.5;
const REGEN = "#% increased Mana Regeneration Rate", FLIGHT = "#% increased Projectile Speed", SPEED = "#% increased Attack Speed";
const CHAOS = "#% to Chaos Resistance", ALL_RES = "#% to all Elemental Resistances", ALL_ATTR = "# to all Attributes";
const ATTRS = { str: "# to Strength", dex: "# to Dexterity", int: "# to Intelligence" };
// Сколько свойства на вещи. Для сравнения руны не считаем, у новой будут свои. Для обязательного считаем: старые пропадут.
const ATTR_NAMES = { str: "силы", dex: "ловкости", int: "интеллекта" };
function has(item, ref, runes = false) {
  const wide = Object.values(ELEMENTS).includes(ref) ? ALL_RES : Object.values(ATTRS).includes(ref) ? ALL_ATTR : null;
  return item.mods.filter((m) => (runes || !m.rune) && (m.ref === ref || m.ref === wide)).reduce((n, m) => n + m.value, 0);
}
const RUN = "#% increased Movement Speed";
const round = (n, k) => Math.round(n * k) / k;

// Игрок меняет всё сразу: старые вещи уйдут вместе со своими сопротивлениями, поэтому нужду считаем без них. Уже купленное остаётся.
// Одинаковая нужда даёт 1 каждой стихии, закрытая 0: следующая вещь добирает то, чего не дали прошлые.
// got: вещи нового набора с местами. Они встают вместо надетых, поэтому надетое на их местах вычитаем, а их строки прибавляем.
function fullGoals(set, worn, now, { drop = 0, since = 0, got = [] } = {}) {
  const over = (w) => got.some((g) => g.place === w.place), old = worn.filter((w) => FULL.has(w.slot) && (!(w.markedAt >= since) || over(w)));
  // Оружие старого набора тоже уйдут, и их ловкость с ними. Сколько её просит сам лук, оставляем: новый попросит не меньше.
  const off = [...old, ...worn.filter((w) => !FULL.has(w.slot) && CATEGORY[w.slot] && (!(w.markedAt >= since) || over(w)))], on = got.filter((g) => CATEGORY[g.slot]);
  const bare = (key, ref) => now[key] - off.reduce((n, w) => n + has(w, ref, true), 0) + on.reduce((n, g) => n + has(g, ref, true), 0);
  const need = Object.fromEntries(Object.entries(ELEMENTS).map(([el, ref]) => [el, Math.max(0, (now.caps?.[el] ?? set.res) - (bare(el, ref) - drop))]));
  const mean = Object.values(need).reduce((n, v) => n + v, 0) / 3;
  // Ловкость нужна камням гайда и тому, что остаётся на персонаже: прежде всего луку.
  const wants = Object.fromEntries(Object.keys(ATTRS).map((a) => [a, Math.max(set.attrs[a], ...[...worn.filter((w) => !old.includes(w) && !over(w)), ...got].map((w) => w.requires?.[a] || 0))]));
  return { set, need: { ...need, chaos: Math.max(0, set.chaos - bare("chaos", CHAOS)) }, part: Object.fromEntries(Object.entries(need).map(([el, v]) => [el, mean > 0 ? v / mean : 0])), left: old.filter((w) => !over(w)).length,
    attrs: Object.fromEntries(Object.entries(ATTRS).map(([a, ref]) => [a, Math.max(0, wants[a] - bare(a, ref))])) };
}
// Цена одного процента стихии для нового набора: средняя из трёх измеренных. Движок мерил при нынешних вещах, где одна стихия провалена, а другая уже у предела.
// Границы: не дешевле двух единиц здоровья и не дороже четырёх.
function fullWorth(worth, full, focus) {
  const per = (ref) => (worth[ref]?.at > 0 ? Math.max(0, gain(worth[ref], focus)) / worth[ref].at : 0), life = per(LIFE);
  const mid = Object.values(ELEMENTS).reduce((n, ref) => n + per(ref), 0) / 3, each = life > 0 ? Math.min(4 * life, Math.max(2 * life, mid)) : mid;
  const out = {};
  for (const [ref, e] of Object.entries(worth)) if (!/Armour|Energy Shield/.test(ref) || /^#% increased Armour and Evasion$/.test(ref)) out[ref] = { at: e.at, g: gain(e, focus) };
  for (const [el, ref] of Object.entries(ELEMENTS)) if (out[ref]) out[ref].g = each * full.part[el] * out[ref].at;
  // Движок меряет урон и живучесть, а запас маны и нехватку характеристик в них не видно. Цена в здоровье, это наша оценка.
  // Это нижняя граница. Если цели мана важна и движок намерил больше, берём измеренное. Складывать нельзя: мана посчиталась бы дважды.
  const least = (ref, each, at) => { if (each >= per(ref)) out[ref] = { at, g: each * at, rough: true }; };
  least(MANA, MANA_LIFE * life, 50);
  least(REGEN, 1.5 * life, 30);
  for (const [a, ref] of Object.entries(ATTRS)) if (full.attrs[a] > 0) { const at = out[ref]?.at || 20; out[ref] = { at, g: Math.max(out[ref]?.g || 0, 2 * life * at) }; }
  if (out[CHAOS]) out[CHAOS].g = (full.need.chaos > 0 ? Math.max(per(CHAOS), each) : per(CHAOS)) * out[CHAOS].at;
  return out;
}

const priceOf = (budget, money, rates) => { const inEx = money === "div" ? (rates?.exalted ? budget * rates.exalted : null) : budget; return budget > 0 ? (inEx ? { max: round(inEx, 10) } : { max: budget, option: "divine" }) : null; };
// place: строка из exact.room() с пользой каждого свойства. item: что сейчас на этом месте. now: персонаж. drop: сколько стихий снимет игра после кампании.
// Чего надетому не хватает до цели, по свойствам: вместе это ровно та «Польза», по которой стоит место. ref null: всё прочее полезное на надетом, оно уже засчитано.
function partsOf(good, top, weigh, count, find) {
  const goal = new Set([...top("prefix"), ...top("suffix")].map((x) => x.ref)), have = (x) => weigh(x.ref) * count(x.ref) * find / 100;
  return [...good.filter((x) => goal.has(x.ref)).map((x) => ({ ref: x.ref, v: x.g - have(x) })), { ref: null, v: -good.filter((x) => !goal.has(x.ref)).reduce((n, x) => n + have(x), 0) }];
}
function searchFor({ slot, worth = {} }, item, { now, focus, keep = [], drop = 0, budget = 0, money = "exalted", rates = null, step = 0, upto = now.level, full = null, rule = null, locks = {}, wish: more = null }) {
  if (!CATEGORY[slot] || !item) return null;
  const fresh = !!full; // собирает новый набор
  if (!FULL.has(slot)) full = null; // на луке и колчане сопротивлений нет, там счёт прежний, только старых свойств не требуем
  const pure = full && slot === "body_armour", table = TIERS.slots[pure ? "body_armour:dex" : slotKey(item)] || {};
  // rule: требования гайда при покупке по одной вещи.
  const asked = full?.set || rule, use = full ? fullWorth(worth, full, focus) : Object.fromEntries(Object.entries(worth).map(([ref, e]) => [ref, { at: e.at, g: gain(e, focus) }]));
  // Гайд берёт на колчане и скорость снарядов: она видна в бою, а не в уроне.
  // Это наша оценка вместо расчёта, а не прибавка к нему: берём большее из двух.
  if (fresh && slot === "quiver" && use[SPEED]?.at > 0) { const g = 0.15 * 30 * use[SPEED].g / use[SPEED].at, e = use[FLIGHT]; if (!(e?.at > 0) || g > e.g / e.at * 30) use[FLIGHT] = { at: 30, g, rough: true }; }
  const good = Object.entries(use).filter(([ref]) => (ref !== REGEN || table[REGEN] || !full) && (!pure || !/Evasion/.test(ref))).map(([ref, e]) => ({ ref, id: idOf(ref, slot), g: e.g, at: e.at, rough: !!e.rough, type: table[ref]?.type }))
    // «Ко всем стихиям» и «ко всем характеристикам» сайт уже сложил в каждую по отдельности: взять их ещё раз значит посчитать дважды.
    .filter((x) => x.id && x.at > 0 && x.g >= 0.1 && x.ref !== ALL_RES && x.ref !== ALL_ATTR).sort((a, b) => b.g - a.g).slice(0, MOST);
  if (!good.length) return null;
  const top = (type) => good.filter((x) => x.type === type).slice(0, 2), find = [...top("prefix"), ...top("suffix")].reduce((n, x) => n + x.g, 0);
  if (!(find > 0)) return null;
  // Польза силы у движка уже включает здоровье от неё. Раз сайт считает это здоровье сам, у силы оставляем только остальное.
  const k = 100 / find, point = (ref) => { const x = good.find((v) => v.ref === ref); return x ? k * x.g / x.at : 0; };
  const weigh = (ref) => point(ref) - (ref === STR ? Math.min(point(STR), PER_STR * point(LIFE)) : 0), count = (ref) => has(item, ref) + (ref === LIFE ? PER_STR * has(item, STR) : 0);
  const weights = good.map((x) => ({ id: x.id, value: { weight: round(weigh(x.ref), 1000) } })).filter((x) => x.value.weight > 0);
  const worn = good.reduce((n, x) => n + weigh(x.ref) * count(x.ref), 0);
  const how = STEPS[step] || STEPS[0], level = Math.min(now.level, 68), low = Math.round(worn + Math.max(how.share ? 5 : 1, (100 - worn) * (full ? SET_SHARE[STEPS.indexOf(how)] * (pure ? 0.6 : 1) : fresh && slot === "quiver" ? how.share / 4 : how.share)));

  // Своё условие и булавка про одно свойство: держим большее из двух, и на каждой ступени.
  const atLeast = (ref, v) => Math.max(v, Number(locks[ref]) || 0);
  const must = [], notes = [], asks = [], need = (ref, v) => { const min = Math.floor(atLeast(ref, v)); must.push({ id: idOf(ref, slot), value: { min } }); asks.push({ ref, min }); return min; };
  // Руны здесь считаем: они уйдут вместе с вещью.
  // Дух держит включённые умения: вещь беднее духом выключит одно из них.
  const spirit = asked && slot === "amulet" ? (full ? asked.spirit : Math.max(asked.spirit, has(item, "# to Spirit", true))) : has(item, "# to Spirit", true);
  if (spirit > 0) notes.push(`дух не меньше ${need("# to Spirit", spirit)}`);
  // Сверх предела стихия пользы не даёт, и вес у неё ноль. Но снимешь вещь, и окажешься ниже предела: столько новая должна вернуть.
  if (!full) for (const [el, ref] of Object.entries(ELEMENTS)) {
    if (!how.res && !locks[ref]) continue; // закреплённое со ступенями не слабеет
    const cap = now.caps?.[el] ?? CAP, own = has(item, ref, true), spare = now[el] - drop - cap;
    if (now[el] >= cap && own > 0 && own - Math.max(0, spare) >= 1) { const v = need(ref, own - Math.max(0, spare)); notes.push(`${{ fire: "огонь", cold: "холод", lightning: "молния" }[el]} не меньше ${v}%`); }
  }
  // Скорость бега урон и живучесть не видят, веса у неё нет. Без условия поиск предлагал бы сапоги, в которых ты ползёшь.
  const run = asked && slot === "boots" ? Math.max(asked.run - (how.soft && !locks[RUN] ? 5 : 0), full ? 0 : has(item, RUN)) : has(item, RUN);
  if (run > 0) notes.push(`скорость бега не меньше ${need(RUN, run)}%`);
  // Что игрок просил не терять. Держим только на первой ступени: вместе с остальным условие очень строгое.
  // Больше, чем бывает у свойства, значит дала сама основа: сто процентов пробивания у колчана. На сайте это другая строка, и обязательное условие убрало бы все прочие колчаны.
  const most = (ref) => Math.max(0, ...(TIERS.slots[slotKey(item)]?.[ref]?.tiers || []).map((t) => t[1][0][1]));
  if (!fresh) for (const { id, name, refs } of COMFORT) if (id !== "run" && keep.includes(id)) for (const ref of refs) if (how.res || locks[ref]) { const v = has(item, ref); if (v > 0 && v <= most(ref) && idOf(ref, slot)) notes.push(`${name.toLowerCase()} не меньше ${need(ref, v)}`); }
  const lends = Object.entries(ATTRS).map(([a, ref]) => [a, has(item, ref, true)]).filter(([, v]) => v > 0);
  // Без этой вещи ловкости может не хватить остальным: столько новая обязана вернуть.
  // При замене всего набора те, другие, тоже уйдут.
  if (!fresh) for (const [a, own] of lends) { const lack = Math.ceil((now.needs?.[a] || 0) - (now[a] - own)); if (lack > 0 && lack <= own) notes.push(`${ATTR_NAMES[a]} не меньше ${need(ATTRS[a], lack)}`); }
  // Силу, ловкость и интеллект не ограничиваем: на кольце таких требований нет вовсе, и условие «не больше» может отсечь все вещи. Их видно на самой вещи.
  // Уровень выше своего игрок разрешает сам, числом. Ноль: любой.
  const req = upto > 0 && upto < 100 ? { lvl: { max: Math.floor(upto) } } : null;
  const filters = { type_filters: { filters: { category: { option: CATEGORY[slot] }, rarity: { option: "nonunique" } } }, ...(req ? { req_filters: { filters: req } } : {}) };
  // Без валюты сайт сам сравнивает любые цены, считая их в экзальтах.
  const price = priceOf(budget, money, rates);
  if (price) filters.trade_filters = { filters: { price } };
  const gear = {};
  // Уклонение самой вещи сайт считает целиком, вместе с процентами: так в поиск попадает чистое уклонение, а не броня с уклонением.
  const evade = pure ? Math.round((EVADE * level) * (locks.ev ? STEPS[0].evade : how.evade || 0) / 10) * 10 : 0;
  if (evade) { gear.ev = { min: evade }; asks.push({ ref: "ev", min: evade }); notes.push(`уклонение не меньше ${evade}`); }
  const dps = item.props ? bowDps(item) : 0;
  if (dps && (how.dps || locks.dps)) { gear.dps = { min: Math.round(dps * (locks.dps ? STEPS[0].dps : how.dps)) }; asks.push({ ref: "dps", min: gear.dps.min }); notes.push(`урон в секунду не меньше ${gear.dps.min}`); }
  // Сумма по отдельным строкам лука об уроне говорит плохо: чистый физический лук набирает мало. Судит урон в секунду.
  const min = gear.dps ? Math.min(low, BOW_MIN) : low;
  if (Object.keys(gear).length) filters.equipment_filters = { filters: gear };
  // Ячейка оберега на поясе бывает своя (от 1 до 3) и добавленная свойством. Две выходят либо так, либо так.
  const groups = asked && slot === "belt" && (!how.any || locks.charms) ? [{ type: "count", value: { min: 1 }, filters: [{ id: CHARMS.base, value: { min: asked.charms } }, { id: CHARMS.more, value: { min: 1 } }] }] : [];
  if (groups.length) { asks.push({ ref: "charms", min: asked.charms }); notes.push(`ячеек под обереги не меньше ${asked.charms}`); }
  // Та же сумма для вещи со страницы: выбираем по тем же целям, по каким искали.
  const sum = (x) => good.reduce((n, v) => n + weigh(v.ref) * (has(x, v.ref) + (v.ref === LIFE ? PER_STR * has(x, STR) : 0)), 0) + (pure ? EVADE_PART * (x.props?.evasion || 0) / (EVADE * level * STEPS[0].evade) : 0);
  // Колчан нового набора: сначала уровень снарядов и скорость атаки, мягче любые два сильных свойства. Основа любая, пробивание не требуем.
  if (fresh && slot === "quiver" && !how.soft) {
    if (how.res) { notes.push(`+${need(...QUIVER[0])} к уровню умений снарядов`, `скорость атаки не меньше ${need(SPEED, QUICK)}%`); }
    else { groups.push({ type: "count", value: { min: 2 }, filters: QUIVER.map(([ref, v]) => ({ id: idOf(ref, slot), value: { min: v } })) }); notes.push("хотя бы два сильных свойства"); }
  }
  // Что игрок закрепил сам: держим на любой ступени и у любой цели.
  const held = Object.entries(locks).filter(([ref]) => idOf(ref, slot));
  for (const [ref, v] of held) if (!asks.some((a) => a.ref === ref)) { need(ref, v); notes.push(`закреплено: ${say(ref, v)}`); }
  // «Хочу больше…»: свойство обязательно на каждой ступени, меняется только сколько. Страница подходит, если его хотя бы больше, чем на надетом.
  const ask = more && idOf(more.ref, slot) ? { ref: more.ref, min: more.mins[Math.min(step, more.mins.length - 1)] } : null;
  if (ask) {
    const same = must.find((m) => m.id === idOf(ask.ref, slot)), row = asks.find((a) => a.ref === ask.ref);
    if (!same) need(ask.ref, ask.min); else if (same.value.min < ask.min) { same.value.min = ask.min; row.min = ask.min; }
    notes.push(`хочу больше: ${say(ask.ref, ask.min)}`);
  }
  // Чего движок не мерит, а цели нужно (пробивание, полёт снарядов): просим хотя бы одно, веса ему не выдумываем.
  // То же для ползунков, которые уже внутри урона: игрок просил именно это свойство.
  const blind = resolve(focus).blind || [], wish = [...leadRefs(focus).map((ref) => [ref, { "#% increased Attack Speed": "скорость атаки", "#% increased Projectile Speed": "скорость снарядов" }[ref] || "шанс крита"]), ...COMFORT.filter((c) => blind.includes(c.id)).flatMap((c) => c.refs.map((ref) => [ref, c.name.toLowerCase()]))].filter(([ref]) => table[ref] && idOf(ref, slot) && !must.some((m) => m.id === idOf(ref, slot))).map(([ref, name]) => ({ ref, name }));
  if (how.res && wish.length) { groups.push({ type: "count", value: { min: 1 }, filters: wish.map((x) => ({ id: idOf(x.ref, slot), value: { min: 1 } })) }); notes.push(`${[...new Set(wish.map((x) => x.name))].join(" или ")}`); }
  // Условия гайда проверяем и при выборе: страницу игрок мог открыть не нашей кнопкой. Бег берём по мягкой ступени.
  // Колчану нового набора нужны хотя бы два сильных свойства, как на средней ступени. Закреплённые числа самой вещи тоже держим.
  const strong = (x) => QUIVER.filter(([ref, v]) => has(x, ref) >= atLeast(ref, v)).length >= 2;
  const fits = (x) => (!fresh || slot !== "quiver" || strong(x)) && (!locks.ev || !evade || (x.props?.evasion || 0) >= evade) && (!locks.dps || !gear.dps || bowDps(x) >= gear.dps.min) && (!ask || has(x, ask.ref) >= more.mins.at(-1)) && held.every(([ref, v]) => has(x, ref) >= Math.floor(v)) && (!asked || ((slot !== "boots" || has(x, RUN) >= asked.run - 5) && (slot !== "amulet" || has(x, "# to Spirit", true) >= asked.spirit) && (slot !== "belt" || has(x, "Has # Charm Slot") + has(x, "# Charm Slot") >= asked.charms)));
  const query = { status: { option: how.any ? "available" : "securable" }, stats: [{ type: "weight", value: { min }, filters: weights }, ...(must.length ? [{ type: "and", filters: must }] : []), ...groups], filters };
  // unit: сколько процентов пользы в одном очке суммы. С ним вещи на разных местах можно сравнивать.
  return { query, min, full: !!full, fresh, sum, fits, unit: find / 100, worn: Math.round(worn), parts: partsOf(good, top, weigh, count, find), worth: Object.fromEntries([...(pure ? Object.entries(use).filter(([ref, e]) => /^(# to|#% increased) Evasion Rating$/.test(ref) && e.at > 0 && e.g > 0).map(([ref, e]) => ({ ref, ...e })) : []), ...good].map((x) => [x.ref, { g: x.g, at: x.at }])), must: notes, rough: good.filter((x) => x.rough && table[x.ref]).map((x) => x.ref), asks, wish: ask?.ref || null, lack: full?.attrs || null, lends: lends.map(([a, v]) => `${ATTR_NAMES[a]} ${v}`) };
}

// Флакон и обереги гайда: основа и, если важно, одно свойство.
const smallQuery = ({ type, ref, min }, price) => ({ status: { option: "securable" }, type, stats: [{ type: "and", filters: ref ? [{ id: ref, value: { min } }] : [] }], filters: { type_filters: { filters: { rarity: { option: "nonunique" } } }, ...(price ? { trade_filters: { filters: { price } } } : {}) } });

function encode(query) {
  const z = gzipSync(JSON.stringify(query), { level: 9 });
  z[8] = 0; z[9] = 10; // такую же шапку ставит сам сайт
  return z.toString("base64url");
}
const linkOf = (query, league) => `${SITE}${encodeURIComponent(league || LEAGUE)}/${encode(query)}`;
// Цена, которую сайт дописывает к скопированной вещи: «Note: ~b/o 5 exalted». Это просьба продавца, а не сделка.
// На прилавке игрока цена бывает и словами: «4x Сфера хаоса».
const STALL = { "сфера хаоса": "chaos", "chaos orb": "chaos", "сфера возвышения": "exalted", "exalted orb": "exalted", "божественная сфера": "divine", "divine orb": "divine" };
const STALL_LINE = new RegExp(`^(?:[^:\\n]{1,20}:\\s*)?(\\d+)\\s*[xх×]?\\s*(${Object.keys(STALL).join("|")})\\s*$`, "im");
function stallAsk(text) {
  const m = STALL_LINE.exec(String(text));
  return m && +m[1] > 0 ? { amount: +m[1], currency: STALL[m[2].toLowerCase()], firm: true } : shopAsk(text);
}
// Цена у торговцев игры: дань ритуала или золото, «Цена: 1 000 дани». В другую валюту не переводим, такого курса нигде нет.
const SHOP_LINE = /^(?:[^:\n\d]{1,20}:\s*)?(\d[\d \u00a0\u202f.,]*?)[ \u00a0\u202f]*[xх×]?[ \u00a0\u202f]*(дан[ьи]|(?:ritual )?tribute|золот[оа]|gold)[ \t]*\r?$/im;
function shopAsk(text) {
  const head = /^(дань|tribute|золото|gold):\s*(\d[\d \u00a0\u202f.,]*)\r?$/im.exec(String(text)), m = head ? [head[0], head[2], head[1]] : SHOP_LINE.exec(String(text)), amount = m && Number(m[1].replace(/\D/g, ""));
  return amount > 0 ? { amount, currency: /дан|tribute/i.test(m[2]) ? "tribute" : "gold", firm: true, shop: true } : null;
}
// Сама строка цены для журнала. Имени продавца и чужого текста в ней нет.
const priceLine = (text) => (/~(?:b\/o|price)\s+[\d.,/]+\s+[a-z-]+/i.exec(String(text)) || STALL_LINE.exec(String(text)) || SHOP_LINE.exec(String(text)) || [""])[0].trim();
function askOf(text) {
  const m = String(text).match(/~(b\/o|price)\s+(\d+(?:[.,]\d+)?)(?:\/(\d+(?:[.,]\d+)?))?\s+([a-z][a-z-]*)/i), n = (s) => parseFloat(s.replace(",", "."));
  const amount = m && n(m[2]) / (m[3] ? n(m[3]) : 1);
  return m && amount > 0 && Number.isFinite(amount) ? { amount: round(amount, 1000), currency: m[4].toLowerCase(), firm: m[1].toLowerCase() === "price" } : stallAsk(text);
}
// В экзальтах, чтобы сравнивать. Курса нет или валюта редкая: честно не знаем.
const ORBS = { regal: "Regal Orb", vaal: "Vaal Orb", alch: "Orb of Alchemy", annul: "Orb of Annulment", aug: "Orb of Augmentation", transmute: "Orb of Transmutation", chance: "Orb of Chance", mirror: "Mirror of Kalandra" };
function inExalted(ask, rates, priceOf = () => null) {
  if (!ask) return null;
  if (ask.currency === "exalted") return ask.amount;
  if (!(rates?.exalted > 0)) return null;
  if (ask.currency === "divine") return ask.amount * rates.exalted;
  if (ask.currency === "chaos") return rates.chaos > 0 ? ask.amount * rates.exalted / rates.chaos : null;
  const p = ORBS[ask.currency] && priceOf(ORBS[ask.currency]);
  return p?.div > 0 ? ask.amount * p.div * rates.exalted : null;
}
// Из одного копирования может прийти и несколько вещей, если игрок собрал их текст вместе.
const itemsIn = (text) => String(text || "").replace(/^\uFEFF/, "").split(/^(?=\s*(?:Item Class|Класс предмета):\s)/m).filter((t) => /^\s*(?:Item Class|Класс предмета):\s/.test(t));
// Бывает ли столько у свойства на такой вещи. Больше даёт только сама основа, и такую строку сайт свойством не найдёт.
const found = (item, ref, v) => !!idOf(ref, item.slot) && v <= Math.max(0, ...(TIERS.slots[slotKey(item)]?.[ref]?.tiers || []).map((t) => t[1][0][1]));
module.exports = { has, found, ATTRS, FULL, fullWorth, searchFor, smallQuery, priceOf, fullGoals, linkOf, askOf, priceLine, inExalted, itemsIn, MONEY, SITE, CATEGORY, STEPS };
