"use strict";
// Ценность вещи для других игроков. Это не цена: разрешённого источника цен на редкие вещи нет, баллы в деньги не переводим.
// Отвечаем на один вопрос: не выбрасываешь ли ты то, за чем охотятся чужие билды. Сомневаемся, значит просим проверить.
// Ступени свойств из файлов игры (data/market.json). Кому что нужно, в data/demand.json, у каждого правила есть номер и источник.
const DATA = require("./data/market.json"), DEMAND = require("./data/demand.json");
const { russian } = require("./item");
const { jewelWorth } = require("./jewelworth");

const LEVELS = {
  dear: { label: "Потенциально дорогая", tone: "top", keep: true },
  combo: { label: "Редкое сочетание свойств", tone: "top", keep: true },
  base: { label: "Ценная основа", tone: "good", keep: true },
  hope: { label: "Перспективная", tone: "good", keep: true },
  check: { label: "Проверь цену сам", tone: "unknown", keep: true },
  early: { label: "Хороша для прокачки", tone: "good", keep: true },
  plain: { label: "Обычная вещь", tone: "mid", keep: false },
  low: { label: "Низкий потенциал", tone: "trash", keep: false },
};
const STRONG = 0.7, FAIR = 0.45; // доля от лучшей ступени: две верхние ступени сильные, следующие две средние
// Ровная вещь: ни одной выдающейся строки, но нужного сразу много. EVEN: сколько верхних ступеней это даёт в сумме, EVEN_OF: из скольких свойств.
// Числа наши: настоящих продаж, чтобы их сверить, нет (VAL-R6).
const EVEN = 2.4, EVEN_OF = 3, WEAK = 0.3;
// Вещь для прокачки: на своём уровне почти предел, хотя до лучших ступеней игры ей далеко. Ниже EARLY_FROM ступеней слишком мало, чтобы судить.
const EARLY_FROM = 20, EARLY_TO = 64, EARLY_OF = 3;
const ALL_RES = "#% to all Elemental Resistances", RES = /^#% to (Fire|Cold|Lightning) Resistance$/;
const TOP_LEVEL = 82, TOP_CASTER = 81; // с этого уровня предмета доступны все ступени
// Главное свойство места бывает открыто раньше: уровень умений на амулете и оружии, урон к атакам на кольце. С этого уровня белая основа уже годится под крафт.
const MAIN = { ring: /^Adds # to # .* damage to Attacks$/i }, LEVEL_UP = /^# to Level of all .*Skills$/, JEWELRY = ["ring", "amulet", "belt"]; // у украшений уровень самой основы ни о чём не говорит
function mainOf(table) {
  const re = MAIN[table.slot] || (table.slot === "amulet" || WEAPON.includes(table.slot) || ["wand", "staff", "sceptre"].includes(table.slot) ? LEVEL_UP : null);
  const at = re ? Object.entries(table.mods).filter(([ref]) => re.test(ref)).map(([, m]) => m.tiers.at(-1)[0]) : [];
  return at.length ? { level: Math.max(...at), name: table.slot === "ring" ? "лучший урон к атакам" : "лучшая прибавка к уровню умений" } : null;
}
const CASTER = ["wand", "staff", "focus"], WEAPON = ["sword1", "sword2", "axe1", "axe2", "mace1", "mace2", "spear", "dagger", "claw", "quarterstaff", "flail", "bow", "crossbow", "talisman"];
const HOLES = { body_armour: 2, bow: 2, crossbow: 2, sword2: 2, axe2: 2, mace2: 2, quarterstaff: 2, staff: 2, talisman: 2 }; // обычный предел гнёзд, у остальных 1

// Основа по-русски и по-английски. У волшебной вещи она спрятана внутри имени.
const BASE = new Map();
for (const [en, [ru, table, level, own]] of Object.entries(DATA.bases)) for (const n of [en, ru]) if (!BASE.has(n.toLowerCase())) BASE.set(n.toLowerCase(), { en, ru, table: DATA.tables[table], level, own });
const LONGEST = [...BASE.keys()].sort((a, b) => b.length - a.length);
function baseOf(item, strict) {
  const whole = BASE.get(String(item.base || item.name).toLowerCase());
  if (whole || strict || (item.base && item.rarity === "rare")) return whole || null; // у редкой основа написана отдельной строкой
  const name = String(item.base || item.name).toLowerCase(), hit = LONGEST.find((n) => name.includes(n));
  return hit ? BASE.get(hit) : null;
}

// Какие строки таблицы содержат свойство. «Двойные» свойства игра пишет двумя строками, поэтому ищем и по части.
const byRef = new WeakMap();
function linesOf(table) {
  if (byRef.has(table)) return byRef.get(table);
  const out = new Map();
  for (const [key, mod] of Object.entries(table.mods)) key.split(" + ").forEach((ref, i, all) => { if (!out.has(ref)) out.set(ref, []); out.get(ref).push({ key, mod, i, alone: all.length === 1, all }); });
  byRef.set(table, out);
  return out;
}
// Насколько свойство близко к лучшему возможному на этой основе: 1 верхняя ступень, 0 нижняя. null: такого свойства у основы не знаем.
function rankOf(table, mod, refs, ilvl = 100) {
  const found = linesOf(table).get(mod.ref);
  if (!found) return null;
  // Чистое свойство главнее. Двойное берём, когда на вещи есть обе его строки, а чистого с таким числом быть не могло.
  const pure = found.find((x) => x.alone), pair = found.find((x) => !x.alone && x.all.every((r) => refs.has(r)));
  const pick = pair && (!pure || pair.all.length === 2) && !(pure && mod.value > pair.mod.tiers.at(-1)[1 + pair.i][1]) && bothFit(pair, mod, refs) ? pair : pure || pair || found[0];
  const tiers = pick.mod.tiers, n = tiers.length, v = Math.abs(mod.value);
  // Плохие по смыслу свойства («требования +35%») в счёт не идут, знак здесь не важен.
  let over = 0;
  for (const t of tiers) if (Math.min(Math.abs(t[1 + pick.i][0]), Math.abs(t[1 + pick.i][1])) > v) over++;
  // То же место, но среди ступеней, доступных вещи этого уровня.
  const open = tiers.filter((t) => t[0] <= ilvl), above = open.filter((t) => Math.min(Math.abs(t[1 + pick.i][0]), Math.abs(t[1 + pick.i][1])) > v).length;
  return { young: open.length >= 3 ? 1 - above / (open.length - 1) : 0, rank: over + 1, of: n, q: n === 1 ? 1 : 1 - over / (n - 1 || 1), type: pick.mod.type, key: pick.key, hybrid: !pick.alone };
}
// Двойное свойство узнаём по второй строке: её число должно укладываться в ту же пару ступеней.
const bothFit = (pair, mod, refs) => pair.all.every((r, i) => { const v = Math.abs(refs.get(r)), last = pair.mod.tiers.at(-1)[1 + i], first = pair.mod.tiers[0][1 + i]; return v <= Math.max(...last.map(Math.abs)) && v >= Math.min(...first.map(Math.abs)); });

// Записи старых версий называют то же свойство иначе, а похищение на самом оружии и на кольце игра пишет одинаково.
const SAME = { "#% increased Rarity of Items found": "#% increased Rarity of Items found in Map" };
const ON_WEAPON = Object.fromEntries(["Life", "Mana"].map((x) => [`Leech #% of Physical Attack Damage as ${x}`, `Leeches #% of Physical Damage as ${x}`]));
const IDLE = /^Has # Charm Slot/; // ячейки под обереги есть у каждого пояса
const named = (m, slot) => { const ref = (WEAPON.includes(slot) && ON_WEAPON[m.ref]) || SAME[m.ref] || m.ref; return ref === m.ref ? m : { ...m, ref }; };
// Свои свойства вещи: без рун и без встроенного в основу.
function ownMods(item, base) {
  const left = [...(base?.own || [])];
  return item.mods.map((m) => named(m, base?.table.slot)).filter((m) => { if (m.rune || IDLE.test(m.ref)) return false; const i = left.indexOf(m.ref); if (i < 0) return true; left.splice(i, 1); return false; });
}

// Оценка каждого свойства глазами покупателя: нужно ли оно кому-то и хорошее ли у него число.
// Где ступень одна (самоцветы), смотрим место числа в её пределах.
const MARKS = { top: "сильное", mid: "среднее", trash: "слабое", unknown: "спрос не знаю" };
function saleOf(table, seen, unknown, wanted, young) {
  const share = (m) => { const t = m.of === 1 && table.mods[m.key]?.tiers[0][1], [a, b] = t ? [Math.min(...t.map(Math.abs)), Math.max(...t.map(Math.abs))] : [0, 0]; if (t && a === b) return null; return b > a ? Math.min(1, Math.max(0, (Math.abs(m.value) - a) / (b - a))) : young ? m.young : m.q; };
  const list = seen.map((m) => {
    if (m.q == null || (m.of > 1 && m.q >= STRONG && !wanted(m))) return { text: m.text, ref: m.ref, grade: "unknown", mark: MARKS.unknown, step: "" };
    if (wanted(m) < 2) return { text: m.text, ref: m.ref, grade: "", mark: "", step: "" };
    const q = share(m);
    if (q == null) return { text: m.text, ref: m.ref, grade: "mid", mark: "нужное", step: "" }; // число у всех одно, сравнивать не с чем
    const grade = q >= STRONG ? "top" : q >= FAIR ? "mid" : "trash";
    return { text: m.text, ref: m.ref, grade, mark: MARKS[grade], step: young ? "для своего уровня" : m.of > 1 ? (m.rank === 1 ? "лучшая ступень" : `${m.rank}-я ступень из ${m.of}`) : "" };
  });
  const order = ["top", "mid", "trash", "unknown", ""];
  return [...list, ...unknown.map((text) => ({ text, ref: "", grade: "unknown", mark: MARKS.unknown, step: "" }))].sort((a, b) => order.indexOf(a.grade) - order.indexOf(b.grade));
}

const cap = (s) => s[0].toUpperCase() + s.slice(1);
// Разбор вещи: что в ней сильного и кому это нужно. Возвращает null, если это не снаряжение.
function worth(item) {
  const drink = /_flask$|^charm$/.test(item?.slot || "");
  if (!item || (drink && item.rarity !== "unique")) return null;
  const base = baseOf(item), out = (level, rest = {}) => ({ level, ...LEVELS[level], good: [], builds: [], rules: [], why: "", ...rest });
  if (item.unidentified) return out("check", { label: "Сначала опознай", why: "свойства скрыты, среди них может быть дорогое", rules: ["VAL-00"] });
  if (item.rarity === "unique") return out("check", { why: "у уникальной вещи ценность в её особых свойствах, по обычным её не судят", rules: ["VAL-U1"] });
  if (!["normal", "magic", "rare"].includes(item.rarity)) return null;
  if (!base) return out("check", { why: "не узнал основу этой вещи", rules: ["VAL-00"] });
  if (base.table.slot === "jewel" && item.rarity !== "normal") {
    const j = jewelWorth(item), all = new Map(item.mods.map((m) => [m.ref, m.value])), main = new Set(j.main);
    const sale = saleOf(base.table, item.mods.map((m) => ({ ...m, ...(rankOf(base.table, m, all) || { of: 1, q: 0.5, key: "" }) })), item.unknown, (m) => (main.has(m.text) ? 3 : 1));
    return out(j.level, { craft: "", strange: 0, brief: true, ...j, sale });
  }
  const { table } = base, slot = table.slot, lvl = item.props.ilvl || 0, rules = [];
  const mods = ownMods(item, base), refs = new Map(mods.map((m) => [m.ref, m.value]));
  const seen = whole(mods.map((m) => ({ ...m, ...(rankOf(table, m, refs, lvl) || { q: null }) })), table, slot);
  const q = (ref) => Math.max(0, ...seen.filter((m) => m.ref === ref && m.q != null).map((m) => m.q));
  const strange = [...item.unknown, ...seen.filter((m) => m.q == null).map((m) => m.text)];

  // --- Кому нужно ---
  const fits = [], evens = [];
  for (const a of DEMAND.archetypes) {
    if (a.slots && !a.slots.includes(slot)) continue;
    let sum = 0, strong = 0, key = false, own = 0, even = 0, of = 0;
    for (const m of seen) {
      const w = a.wants[m.ref];
      if (!w || m.q == null) continue;
      sum += w * m.q;
      // Ко всем стихиям сразу: одна строка, а закрывает три.
      if (w >= 2 && m.q >= WEAK) { even += m.q * (m.ref === ALL_RES ? 2 : 1); of++; }
      if (m.q >= STRONG && w >= 2) { strong++; own++; if (w >= 3) key = true; }
    }
    // Здоровье, сопротивления и скорость бега нужны всем: они усиливают свойство билда, но сами его не создают.
    const common = a.id === "any" ? 0 : seen.filter((m) => m.q >= STRONG && DEMAND.archetypes[0].wants[m.ref] >= 2 && !a.wants[m.ref]).length;
    if (strong) fits.push({ id: a.id, name: a.name, sum, strong: strong + common, key, own });
    if (even >= EVEN && of >= EVEN_OF) evens.push({ id: a.id, name: a.name, even, of, refs: seen.filter((m) => a.wants[m.ref] >= 2 && m.q >= WEAK).map((m) => m.ref) });
  }
  evens.sort((x, y) => y.even - x.even);
  fits.sort((x, y) => y.key - x.key || y.strong - x.strong || y.sum - x.sum);
  const best = fits[0], top = Math.max(0, ...fits.map((f) => f.strong));

  // --- Что в ней сильного ---
  const wanted = (m) => Math.max(0, ...DEMAND.archetypes.filter((a) => !a.slots || a.slots.includes(slot)).map((a) => a.wants[m.ref] || 0));
  const good = seen.filter((m) => m.q >= STRONG && wanted(m) >= 2).sort((x, y) => wanted(y) - wanted(x) || y.q - x.q)
    .map((m) => ({ text: m.text, ref: m.ref, mark: m.of > 1 ? (m.rank === 1 ? "лучшая ступень" : `${m.rank}-я ступень из ${m.of}`) : "", rank: m.rank }));
  const combos = DEMAND.combos.filter((c) => (!c.slots || c.slots.includes(slot)) && c.need.every((any) => any.some((ref) => q(ref) >= (c.q || STRONG))));
  const alone = DEMAND.alone.filter((x) => x.slots.includes(slot) && (x.ref ? Math.max(0, ...seen.filter((m) => m.ref === x.ref).map((m) => m.value)) >= x.from : (item.props[x.prop] || 0) >= x.from));

  // --- Можно ли ещё улучшить ---
  const limit = item.rarity === "rare" ? 3 : item.rarity === "magic" ? 1 : 0;
  // Обычное копирование о префиксах молчит. Свойств не больше, чем строк, поэтому мест свободно как минимум столько.
  const sides = item.affixes || null, used = sides ? sides.prefix + sides.suffix : mods.length + item.unknown.length;
  const open = !item.corrupted ? Math.max(0, 2 * limit - used) : 0, full = lvl >= (CASTER.includes(slot) ? TOP_CASTER : TOP_LEVEL);
  const bits = [];
  if (open && item.rarity === "rare") bits.push(`свободных мест: ${sides ? "" : "не меньше "}${open}`);
  if (full && !item.corrupted) bits.push(`уровень предмета ${lvl}: доступны лучшие ступени`);
  const aim = best?.own ? best.id : evens[0]?.id, lacks = open && sides && aim ? missing(table, DEMAND.archetypes.find((a) => a.id === aim), refs, { prefix: limit - sides.prefix, suffix: limit - sides.suffix }, lvl) : [];
  const craft = bits.length ? `${cap(bits.join(", "))}${lacks.length ? `. Больше всего сюда просится: ${lacks.join(" или ")}. Выпадет ли это, дело случая` : ""}` : "";
  const holes = (item.sockets || 0) > (HOLES[slot] || 1), quality = (item.props.quality || 0) > 20;
  const extra = [holes && `гнёзд больше обычного: ${item.sockets}`, quality && `качество выше обычного: ${item.props.quality}%`].filter(Boolean);

  // --- Вывод ---
  const names = (list) => [...new Set(list)].slice(0, 3);
  const builds = names(fits.filter((f) => f.own && f.sum >= best.sum * 0.8 && (f.key || f.strong >= 2)).map((f) => f.name));
  const rest = { sale: saleOf(table, seen, item.unknown, wanted), good, builds, craft, strong: top, strange: strange.length };
  const say = (level, why, ids) => out(level, { ...rest, why, rules: [...ids, ...rules] });
  if (alone.length) return say("dear", alone[0].why, alone.map((x) => x.id));
  if (top >= 3 && (best.key || top >= 4)) return say("dear", `${top} сильных свойства для одного билда`.replace(/^([5-9]) сильных свойства/, "$1 сильных свойств"), ["VAL-R1"]);
  if (combos.length) return say("combo", combos[0].why, combos.map((c) => c.id));
  if (item.rarity !== "rare" && !item.corrupted) {
    const key = good.find((g) => g.rank <= 2 && seen.find((m) => m.ref === g.ref && wanted(m) >= 3));
    if (item.rarity === "magic" && key && open !== 0) return say("base", "сильное свойство и место под второе", ["VAL-B2"]);
    if (extra.length) return say("base", extra.join(", "), ["VAL-B3"]);
    // Белую судим мягче: волшебную с чужими свойствами под крафт уже не возьмут.
    const main = item.rarity === "normal" && mainOf(table), fine = base.level >= DEMAND.topBase || (item.rarity === "normal" && JEWELRY.includes(slot));
    if (!full && main && lvl >= main.level && fine) return say("base", `уровень предмета ${lvl}: на ней уже открыт${/^лучшая/.test(main.name) ? "а" : ""} ${main.name}, такие берут под крафт`, ["VAL-B1"]);
    if (full && fine) return say("base", `хорошая основа с уровнем предмета ${lvl}, на ней можно получить лучшие ступени`, ["VAL-B1"]);
  }
  // Свойство понято, но обычным путём на такой основе не выпадает: сущность, осквернение, кузница. Это бывает и мелочь, и редкость.
  if (strange.length) return say("check", item.unknown.length ? "одно из свойств мне незнакомо, по остальным судить рано" : "есть свойство, которого на такой основе обычно не бывает", [item.unknown.length ? "VAL-00" : "VAL-S1"]);
  if (evens.length && !(top >= 2 && best)) return say("hope", together(evens[0], seen, item, slot), ["VAL-R6"]);
  // Свойства для союзников и прочее, о чём наши правила молчат: сильное назвать ненужным нельзя, можно только не знать.
  const quiet = seen.filter((m) => m.q >= STRONG && !wanted(m));
  if (top < 2 && (quiet.length >= 3 || (slot === "sceptre" && quiet.length >= 2))) return say("check", "есть сильные свойства, спрос на которые я не изучил", ["VAL-S2"]);
  if (top >= 2 && best) return say("hope", open ? "два сильных свойства, и есть место ещё" : "два сильных свойства для одного билда", ["VAL-R2"]);
  if (best?.key && open) return say("hope", "одно очень нужное свойство, и есть место ещё", ["VAL-R3"]);
  if (extra.length) return say("base", extra.join(", "), ["VAL-B3"]);
  // Для прокачки хватает того, что вещь сильна на своём уровне. Покупают её чаще в начале лиги, поэтому это слабее всех прежних выводов.
  if (item.rarity === "rare" && lvl >= EARLY_FROM && lvl <= EARLY_TO) {
    const young = DEMAND.archetypes.filter((a) => !a.slots || a.slots.includes(slot)).map((a) => ({ name: a.name, mine: seen.filter((m) => a.wants[m.ref] >= 2 && m.young >= STRONG) })).sort((x, y) => y.mine.length - x.mine.length)[0];
    if (young?.mine.length >= EARLY_OF) return out("early", { ...rest, sale: saleOf(table, seen, item.unknown, wanted, true), good: young.mine.map((m) => ({ text: m.text, ref: m.ref, mark: "почти предел для этого уровня", rank: m.rank })), builds: [young.name], why: `почти предел для вещи ${lvl} уровня: нужных свойств ${young.mine.length}. Такие берут на прокачку, чаще в начале лиги`, rules: ["VAL-L1"] });
  }
  const best1 = good.filter((g) => g.rank === 1 && (g.mark || wanted(g) >= 3)); // единственная ступень редкого свойства тоже предельная
  const peak = best1.length >= 2 || best1.some((g) => wanted(g) >= 3);
  const some = seen.filter((m) => m.q >= FAIR && wanted(m) >= 2).reduce((n, m) => n + (m.lines || 1), 0);
  if (good.length || some >= 2) return { ...say("plain", good.length > 1 ? "сильные свойства есть, но для разных билдов" : good.length ? "сильное свойство одно, остальное слабое" : "свойства нужные, но средние", ["VAL-R4"]), peak };
  return say("low", item.rarity === "normal" ? "обычная основа без особенностей" : "нужных другим сильных свойств нет", ["VAL-R5"]);
}
// Физический урон на оружии бывает двумя строками, чистой и двойной, а бьёт их сумма: судим её как одну строку.
const PHYS = "#% increased Physical Damage";
function whole(seen, table, slot) {
  const two = WEAPON.includes(slot) ? seen.filter((m) => m.ref === PHYS && m.q != null) : [];
  if (two.length < 2) return seen;
  const value = two.reduce((n, m) => n + m.value, 0), text = `${value}% физического урона двумя строками`;
  const all = rankOf(table, { ref: PHYS, value }, new Map([[PHYS, value]])), top = two.reduce((a, b) => (b.q > a.q ? b : a));
  // Сумма только добавляет: сильная двойная строка от слабой соседки хуже не становится.
  const one = { ...top, value, lines: two.length, ...(all.q > top.q ? { ...all, text } : {}) };
  return [one, ...seen.filter((m) => !two.includes(m))];
}
// Чего вещи не хватает до мечты того же билда: самое нужное из того, что может выпасть на свободное место при её уровне.
function missing(table, who, refs, free, lvl) {
  return Object.entries(table.mods).filter(([ref, mod]) => who.wants[ref] >= 2 && !refs.has(ref) && free[mod.type === "p" ? "prefix" : "suffix"] > 0)
    .map(([ref, mod]) => ({ ref, w: who.wants[ref], tier: mod.tiers.filter((t) => t[0] <= lvl).at(-1) })).filter((x) => x.tier).sort((a, b) => b.w - a.w).slice(0, 2)
    .map(({ ref, tier }) => { const v = Math.max(...tier[1]), n = (ref.match(/#/g) || []).length, t = russian(ref, Array(n).fill(v)).replace(/от \S+ до \S+/, `в среднем до ${v}`); return n ? t.replace(/^[А-Я]/, (c) => c.toLowerCase()) : t; });
}
// Что складывается у ровной вещи: сопротивления вместе, урон оружия целиком, иначе сколько нужных свойств.
function together(e, seen, item, slot) {
  const mine = seen.filter((m) => e.refs.includes(m.ref)), sum = mine.reduce((n, m) => n + (RES.test(m.ref) ? m.value : m.ref === ALL_RES ? 3 * m.value : 0), 0);
  const life = mine.find((m) => m.ref === "# to maximum Life"), dps = WEAPON.includes(slot) && item.props.aps ? Math.round((item.props.phys || 0) * item.props.aps) : 0;
  const parts = [dps && mine.some((m) => /Physical Damage/.test(m.ref)) && `физический урон в секунду ${dps}`, sum >= 60 && `сопротивлений вместе ${Math.round(sum)}%`, life && `здоровье ${Math.round(life.value)}`].filter(Boolean);
  return `сильна не одной строкой, а всем сразу: нужных свойств ${e.of}${parts.length ? ` (${parts.join(", ")})` : ""}`;
}
// Можно ли спокойно избавиться: слово для карточки. Денег не обещаем.
const warn = (w) => (w && w.keep ? (w.level === "check" ? "Торговцу пока не продавай" : "Не продавай торговцу") : "");
module.exports = { worth, warn, baseOf, rankOf, LEVELS, WEAPON };
