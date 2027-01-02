"use strict";
// Ценность вещи для других игроков. Это не цена: разрешённого источника цен на редкие вещи нет, баллы в деньги не переводим.
// Отвечаем на один вопрос: не выбрасываешь ли ты то, за чем охотятся чужие билды. Сомневаемся, значит просим проверить.
// Ступени свойств из файлов игры (data/market.json). Кому что нужно, в data/demand.json, у каждого правила есть номер и источник.
const DATA = require("./data/market.json"), DEMAND = require("./data/demand.json");

const LEVELS = {
  dear: { label: "Потенциально дорогая", tone: "top", keep: true },
  combo: { label: "Редкое сочетание свойств", tone: "top", keep: true },
  base: { label: "Ценная основа", tone: "good", keep: true },
  hope: { label: "Перспективная", tone: "good", keep: true },
  check: { label: "Проверь цену сам", tone: "unknown", keep: true },
  plain: { label: "Обычная вещь", tone: "mid", keep: false },
  low: { label: "Низкий потенциал", tone: "trash", keep: false },
};
const STRONG = 0.7, FAIR = 0.45; // доля от лучшей ступени: две верхние ступени сильные, следующие две средние
const TOP_LEVEL = 82, TOP_CASTER = 81; // с этого уровня предмета доступны все ступени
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
function rankOf(table, mod, refs) {
  const found = linesOf(table).get(mod.ref);
  if (!found) return null;
  // Чистое свойство главнее. Двойное берём, когда на вещи есть обе его строки, а чистого с таким числом быть не могло.
  const pure = found.find((x) => x.alone), pair = found.find((x) => !x.alone && x.all.every((r) => refs.has(r)));
  const pick = pair && (!pure || pair.all.length === 2) && !(pure && mod.value > pair.mod.tiers.at(-1)[1 + pair.i][1]) && bothFit(pair, mod, refs) ? pair : pure || pair || found[0];
  const tiers = pick.mod.tiers, n = tiers.length, v = Math.abs(mod.value);
  // Плохие по смыслу свойства («требования +35%») в счёт не идут, знак здесь не важен.
  let over = 0;
  for (const t of tiers) if (Math.min(Math.abs(t[1 + pick.i][0]), Math.abs(t[1 + pick.i][1])) > v) over++;
  return { rank: over + 1, of: n, q: n === 1 ? 1 : 1 - over / (n - 1 || 1), type: pick.mod.type, key: pick.key, hybrid: !pick.alone };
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
  const { table } = base, slot = table.slot, lvl = item.props.ilvl || 0, rules = [];
  const mods = ownMods(item, base), refs = new Map(mods.map((m) => [m.ref, m.value]));
  const seen = mods.map((m) => ({ ...m, ...(rankOf(table, m, refs) || { q: null }) }));
  const q = (ref) => Math.max(0, ...seen.filter((m) => m.ref === ref && m.q != null).map((m) => m.q));
  const strange = [...item.unknown, ...seen.filter((m) => m.q == null).map((m) => m.text)];

  // --- Кому нужно ---
  const fits = [];
  for (const a of DEMAND.archetypes) {
    if (a.slots && !a.slots.includes(slot)) continue;
    let sum = 0, strong = 0, key = false, own = 0;
    for (const m of seen) {
      const w = a.wants[m.ref];
      if (!w || m.q == null) continue;
      sum += w * m.q;
      if (m.q >= STRONG && w >= 2) { strong++; own++; if (w >= 3) key = true; }
    }
    // Здоровье, сопротивления и скорость бега нужны всем: они усиливают свойство билда, но сами его не создают.
    const common = a.id === "any" ? 0 : seen.filter((m) => m.q >= STRONG && DEMAND.archetypes[0].wants[m.ref] >= 2 && !a.wants[m.ref]).length;
    if (strong) fits.push({ id: a.id, name: a.name, sum, strong: strong + common, key, own });
  }
  fits.sort((x, y) => y.key - x.key || y.strong - x.strong || y.sum - x.sum);
  const best = fits[0], top = Math.max(0, ...fits.map((f) => f.strong));

  // --- Что в ней сильного ---
  const wanted = (m) => Math.max(0, ...DEMAND.archetypes.filter((a) => !a.slots || a.slots.includes(slot)).map((a) => a.wants[m.ref] || 0));
  const good = seen.filter((m) => m.q >= STRONG && wanted(m) >= 2).sort((x, y) => wanted(y) - wanted(x) || y.q - x.q)
    .map((m) => ({ text: m.text, ref: m.ref, mark: m.of > 1 ? (m.rank === 1 ? "лучшая ступень" : `${m.rank}-я ступень из ${m.of}`) : "", rank: m.rank }));
  const combos = DEMAND.combos.filter((c) => (!c.slots || c.slots.includes(slot)) && c.need.every((any) => any.some((ref) => q(ref) >= (c.q || STRONG))));
  const alone = DEMAND.alone.filter((x) => x.slots.includes(slot) && (x.ref ? Math.max(0, ...seen.filter((m) => m.ref === x.ref).map((m) => m.value)) >= x.from : (item.props[x.prop] || 0) >= x.from));

  // --- Можно ли ещё улучшить ---
  const limit = item.rarity === "rare" ? (slot === "jewel" ? 2 : 3) : item.rarity === "magic" ? 1 : 0;
  // Обычное копирование о префиксах молчит. Свойств не больше, чем строк, поэтому мест свободно как минимум столько.
  const sides = item.affixes || null, used = sides ? sides.prefix + sides.suffix : mods.length + item.unknown.length;
  const open = !item.corrupted ? Math.max(0, 2 * limit - used) : 0, full = lvl >= (CASTER.includes(slot) ? TOP_CASTER : TOP_LEVEL);
  const bits = [];
  if (open && item.rarity === "rare") bits.push(`свободных мест: ${sides ? "" : "не меньше "}${open}`);
  if (full && !item.corrupted) bits.push(`уровень предмета ${lvl}: доступны лучшие ступени`);
  const craft = bits.length ? cap(bits.join(", ")) : "";
  const holes = (item.sockets || 0) > (HOLES[slot] || 1) && slot !== "jewel", quality = (item.props.quality || 0) > 20;
  const extra = [holes && `гнёзд больше обычного: ${item.sockets}`, quality && `качество выше обычного: ${item.props.quality}%`].filter(Boolean);

  // --- Вывод ---
  const names = (list) => [...new Set(list)].slice(0, 3);
  const builds = names(fits.filter((f) => f.own && f.sum >= best.sum * 0.8 && (f.key || f.strong >= 2)).map((f) => f.name));
  const rest = { good, builds, craft, strong: top, strange: strange.length };
  const say = (level, why, ids) => out(level, { ...rest, why, rules: [...ids, ...rules] });
  if (alone.length) return say("dear", alone[0].why, alone.map((x) => x.id));
  if (top >= 3 && (best.key || top >= 4)) return say("dear", `${top} сильных свойства для одного билда`.replace(/^([5-9]) сильных свойства/, "$1 сильных свойств"), ["VAL-R1"]);
  if (combos.length) return say("combo", combos[0].why, combos.map((c) => c.id));
  if (item.rarity !== "rare" && !item.corrupted) {
    const key = good.find((g) => g.rank <= 2 && seen.find((m) => m.ref === g.ref && wanted(m) >= 3));
    if (item.rarity === "magic" && key && open !== 0) return say("base", "сильное свойство и место под второе", ["VAL-B2"]);
    if (extra.length) return say("base", extra.join(", "), ["VAL-B3"]);
    if (full && base.level >= DEMAND.topBase) return say("base", `хорошая основа с уровнем предмета ${lvl}, на ней можно получить лучшие ступени`, ["VAL-B1"]);
  }
  // Свойство понято, но обычным путём на такой основе не выпадает: сущность, осквернение, кузница. Это бывает и мелочь, и редкость.
  if (strange.length) return say("check", item.unknown.length ? "одно из свойств мне незнакомо, по остальным судить рано" : "есть свойство, которого на такой основе обычно не бывает", [item.unknown.length ? "VAL-00" : "VAL-S1"]);
  if (slot === "jewel") return top >= 2 ? say("hope", "несколько свойств для одного билда", ["VAL-J1"]) : say("plain", "особых сочетаний не вижу. Спрос на самоцветы изучен слабо", ["VAL-J2"]);
  if (top >= 2 && best) return say("hope", open ? "два сильных свойства, и есть место ещё" : "два сильных свойства для одного билда", ["VAL-R2"]);
  if (best?.key && open) return say("hope", "одно очень нужное свойство, и есть место ещё", ["VAL-R3"]);
  if (extra.length) return say("base", extra.join(", "), ["VAL-B3"]);
  const some = seen.filter((m) => m.q >= FAIR && wanted(m) >= 2).length;
  if (good.length || some >= 2) return say("plain", good.length ? "сильное свойство одно, остальное слабое" : "свойства нужные, но средние", ["VAL-R4"]);
  return say("low", item.rarity === "normal" ? "обычная основа без особенностей" : "нужных другим сильных свойств нет", ["VAL-R5"]);
}
// Можно ли спокойно избавиться: слово для карточки. Денег не обещаем.
const warn = (w) => (w && w.keep ? (w.level === "check" ? "Торговцу пока не продавай" : "Не продавай торговцу") : "");
module.exports = { worth, warn, baseOf, rankOf, LEVELS, WEAPON };
