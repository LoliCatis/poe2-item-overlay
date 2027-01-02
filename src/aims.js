"use strict";
// Цели персонажа: одна мерка для рейтинга мест, поиска на рынке, рун, плана, комплектов и карточки.
// Цель это веса осей. Сами оси меряет Path of Building, здесь только решаем, что из них важнее. Веса наши, это предпочтения, а не факты игры.
// Скорость атаки, крит и меткость уже внутри урона, броня, уклонение и сопротивления внутри живучести: второй раз их не складываем.
const AXES = [
  { id: "damage", name: "Урон по обычным" }, { id: "boss", name: "Урон по боссу" },
  { id: "life", name: "Живучесть" }, { id: "hits", name: "Пережить сильный удар" }, { id: "pool", name: "Здоровье" }, { id: "resist", name: "Сопротивления" },
  { id: "run", name: "Скорость бега" }, { id: "arrows", name: "Число снарядов" }, { id: "loot", name: "Редкость находок" }, { id: "mana", name: "Мана на бою" },
  { id: "flight", name: "Скорость снарядов" }, { id: "rate", name: "Скорость атаки", inside: true }, { id: "crit", name: "Шанс крита", inside: true },
];
// Скорость атаки и крит урон уже посчитал. Своего веса у них нет: ползунок просит такое свойство в поиске и решает, что выше при одинаковой пользе.
const LEADS = { rate: ["#% increased Attack Speed"], crit: ["#% increased Critical Hit Chance", "#% increased Critical Hit Chance for Attacks"], flight: ["#% increased Projectile Speed"] };
// blind: что для этой цели важно, а движок в числа не переводит. Это свойства из COMFORT, их называем словами и ищем условием.
const AIMS = [
  { id: "clear", name: "Зачистка", about: "Толпы: урон, снаряды, бег", w: { damage: 2, life: 0.5, hits: 0.5, arrows: 0.5, run: 0.5 }, blind: ["pierce", "flight"] },
  { id: "boss", name: "Боссы", about: "Урон по одной цели и мана на долгий бой", w: { boss: 2, life: 0.25, hits: 0.75, mana: 0.2 }, blind: [] },
  { id: "farm", name: "Быстрый фарм", about: "Бег и темп", w: { damage: 1, run: 1.5, arrows: 0.5, life: 0.25, hits: 0.25 }, blind: ["pierce", "flight"] },
  { id: "life", name: "Выживаемость", about: "Не умирать, потом урон", w: { damage: 1, life: 1, hits: 1 }, blind: [] },
  { id: "loot", name: "Добыча", about: "Редкость находок без потери силы", w: { damage: 1, life: 0.5, hits: 0.5, loot: 1 }, blind: [] },
  { id: "even", name: "Баланс", about: "Урон и живучесть поровну", w: { damage: 1, life: 0.5, hits: 0.5 }, blind: [] },
  { id: "guide", name: "По гайду", about: "Набор из гайда", w: { damage: 1, life: 0.5, hits: 0.5 }, blind: [] },
  { id: "custom", name: "Своя цель", about: "Важность задаёшь сам", w: null, blind: [] },
  { id: "glass", name: "Стеклянная пушка", about: "Только урон, живучесть упадёт", w: { damage: 1, life: 0.05 }, blind: [] }, // включает только сам игрок
];
const INSIDE = new Set(AXES.filter((a) => a.inside).map((a) => a.id));
const BY = Object.fromEntries(AIMS.map((a) => [a.id, a])), MOST = 3;
const MOVES = 5; // столько вещей самое большее меняем за один план или комплект
const HIT = ["damage", "boss"], TOUGH = ["life", "hits", "pool", "resist"], REST = ["run", "arrows", "loot", "mana", "flight"];
const START = { damage: 2, boss: 0, life: 1, hits: 1, pool: 0, resist: 0, run: 0, arrows: 0, loot: 0, mana: 0, flight: 0, rate: 0, crit: 0 };
const total = (w, ids) => ids.reduce((n, k) => n + (w[k] || 0), 0);

// Прежние «важнее» жили отдельно: они называли урон и живучесть одним словом.
const OLD = { damage: { id: "damage", name: "Урон", w: { damage: 2, life: 1 }, blind: [] } };
const round = (n) => Math.round(n * 100) / 100;
function cleanCustom(raw) {
  const out = Object.fromEntries(AXES.map(({ id }) => [id, Number.isFinite(raw?.[id]) ? Math.max(0, Math.min(MOST, round(raw[id]))) : START[id]]));
  // Без урона и защиты выбирать нельзя: программа отдала бы всё ради одной редкости. Остальные ползунки держим.
  return total(out, [...HIT, ...TOUGH]) > 0 ? out : { ...out, ...Object.fromEntries([...HIT, ...TOUGH].map((k) => [k, START[k]])) };
}
// Меньшая из двух главных сторон весит 1: тогда порог «не меньше 2%» значит одно и то же для любой цели. Но большая не тяжелее 4, иначе с ползунком на единице любая мелочь прошла бы порог.
const HEAVY = 4;
function weighted(custom) {
  const sides = [total(custom, HIT), total(custom, TOUGH)].filter((n) => n > 0), k = 1 / Math.max(Math.min(...sides), Math.max(...sides) / HEAVY), on = Object.entries(custom).filter(([, v]) => v > 0), top = Math.max(...on.map(([, v]) => v));
  return { ...BY.custom, w: Object.fromEntries(on.filter(([id]) => !INSIDE.has(id)).map(([id, v]) => [id, round(v * k * (REST.includes(id) ? 0.5 : 1) * (id === "mana" ? 0.4 : 1))])),
    lead: Object.fromEntries(on.filter(([id]) => LEADS[id]).map(([id, v]) => [id, round(v / top)])) };
}
// Ползунки 0–100 и веса 0–3. Урон по обычным и по боссу растут вместе, живучесть и сильный удар тоже. Поэтому сторона весит столько, сколько её старший ползунок, а остальные только делят её между собой.
const FULL = 100;
const byRest = (from, of) => Object.fromEntries(AXES.filter(({ id }) => !HIT.includes(id) && !TOUGH.includes(id)).map(({ id }) => [id, of(from[id] || 0)]));
function fromMix(mix) {
  const at = Object.fromEntries(AXES.map(({ id }) => [id, Number.isFinite(mix?.[id]) ? Math.max(0, Math.min(FULL, mix[id])) * MOST / FULL : 0])), out = byRest(at, (v) => v);
  for (const side of [HIT, TOUGH]) { const sum = total(at, side), max = Math.max(...side.map((k) => at[k])); for (const k of side) out[k] = sum > 0 ? max * at[k] / sum : 0; }
  return cleanCustom(out);
}
function toMix(raw) {
  const custom = cleanCustom(raw), out = byRest(custom, (v) => v);
  for (const side of [HIT, TOUGH]) { const sum = total(custom, side), max = Math.max(...side.map((k) => custom[k])); for (const k of side) out[k] = max > 0 ? sum * custom[k] / max : 0; }
  const k = FULL / Math.max(MOST, ...Object.values(out));
  return Object.fromEntries(Object.entries(out).map(([id, v]) => [id, Math.round(v * k)]));
}
// Какие свойства просить сверх расчёта. Ползунок ниже половины самого большого поиск не сужает.
const leadRefs = (aim) => Object.entries(resolve(aim).lead || {}).filter(([, v]) => v >= 0.5).flatMap(([id]) => LEADS[id]);
// Какой целью считать. profile: { aim, custom }. guide: есть ли у этого персонажа гайд с целями; без него остаётся баланс.
function of({ aim, custom } = {}, guide = true) {
  if (aim === "custom") return weighted(cleanCustom(custom));
  return BY[aim] && (aim !== "guide" || guide) ? BY[aim] : BY.even;
}
const resolve = (x) => (x && typeof x === "object" ? x : BY[x]?.w ? BY[x] : OLD[x] || BY.even);

// Настройки до 0.39: focus (что важнее), aim «glass», важности рун. Переносим так, чтобы советы остались прежними.
const SAME = { ehp: 2, hits: 2, pool: 0, resist: 0 };
function migrate(raw, { guide = false } = {}) {
  const custom = cleanCustom(raw?.custom), named = raw?.modes === true || raw?.custom ? raw.aim : null; // у отложенных билдов признака modes нет, но своя цель уже записана
  if (BY[named]) return { aim: named, custom };
  if (raw?.aim === "glass") return { aim: "glass", custom };
  const g = raw?.runeGoals, own = g && Object.keys(SAME).some((k) => Number.isInteger(g[k]) && g[k] !== SAME[k]) && Object.keys(SAME).some((k) => g[k] > 0), focus = raw?.focus;
  if (own || focus === "damage") {
    const tough = own ? { life: g.ehp || 0, hits: g.hits || 0, pool: g.pool || 0, resist: g.resist || 0 } : { life: 1, hits: 0, pool: 0, resist: 0 }, sum = total(tough, TOUGH);
    const all = { ...START, ...tough, damage: sum * (focus === "damage" ? 2 : focus === "life" ? 0.5 : 1) }, k = MOST / Math.max(...Object.values(all));
    return { aim: "custom", custom: cleanCustom(Object.fromEntries(Object.entries(all).map(([id, v]) => [id, k < 1 ? v * k : v]))) };
  }
  return { aim: focus === "life" ? "life" : guide ? "guide" : "even", custom };
}

// --- Оси ---
// e это замена: { damage, life, was, now }. Готовое число оси в самой e важнее. Нечем померить: берём ближайшее измеренное или ноль.
const pct = (a, b) => (b > 0 && Number.isFinite(a) ? (a / b - 1) * 100 : null);
const ELEMENTS = ["fire", "cold", "lightning"];
// Среднее геометрическое по пяти типам удара: сильный рост одного типа не прячет остальные.
function hitsGain(e) {
  const a = e.was?.hits, b = e.now?.hits;
  if (!a || !b) return e.life || 0;
  const k = Object.keys(a).filter((x) => a[x] > 0 && b[x] > 0);
  return k.length ? (Math.exp(k.reduce((n, x) => n + Math.log(b[x] / a[x]), 0) / k.length) - 1) * 100 : e.life || 0;
}
const missing = (n) => ELEMENTS.reduce((sum, k) => sum + Math.max(0, (n.cap?.[k] ?? 75) - (n.full?.[k] ?? n[k] ?? 75)), 0);
const closed = (e) => (e.was && e.now ? missing(e.was) - missing(e.now) : 0);
// Насколько дольше хватает маны. Бесконечный запас числом не назвать, поэтому дальше половины не меряем.
const ENOUGH = 50;
function manaGain({ was, now }, boss = false) {
  const own = (n) => (boss && n?.manaBoss) || n?.mana, a = own(was), b = own(now);
  if (!a || !b || (a.seconds == null && b.seconds == null)) return 0;
  return a.seconds == null ? -ENOUGH : b.seconds == null ? ENOUGH : Math.max(-ENOUGH, Math.min(ENOUGH, pct(b.seconds, a.seconds) ?? 0));
}
const more = (e, k) => pct(100 + (e.now?.[k] ?? NaN), 100 + (e.was?.[k] ?? NaN));
// Цель смотрит больше на босса: тогда и ману считаем в бою с ним.
const onBoss = (w) => (w?.boss || 0) > (w?.damage || 0);
const AXIS = {
  rate: (e) => pct(e.now?.rate, e.was?.rate) ?? 0,
  crit: (e) => pct(e.now?.crit, e.was?.crit) ?? 0,
  // Бывает, что скорость снарядов прибавляет урон. Тогда она уже посчитана там.
  flight: (e) => e.flight ?? (e.now?.flying || e.was?.flying ? 0 : more(e, "flight") ?? 0),
  damage: (e) => e.damage || 0,
  boss: (e) => e.boss ?? pct(e.now?.boss, e.was?.boss) ?? (e.damage || 0),
  life: (e) => e.life || 0,
  hits: (e) => e.hits ?? hitsGain(e),
  pool: (e) => e.pool ?? pct(e.now?.life, e.was?.life) ?? 0,
  resist: (e) => e.resist ?? closed(e),
  run: (e) => e.run ?? more(e, "run") ?? (e.speed || 0),
  arrows: (e) => e.arrows ?? pct(e.now?.arrows, e.was?.arrows) ?? 0,
  loot: (e) => e.loot ?? more(e, "loot") ?? 0,
  mana: (e, w) => (onBoss(w) ? e.manaBoss ?? manaGain(e, true) : e.manaGain ?? manaGain(e)),
};
const axes = (e) => ({ ...Object.fromEntries(AXES.map(({ id }) => [id === "mana" ? "manaGain" : id, AXIS[id](e)])), manaBoss: AXIS.mana(e, { boss: 1 }) });
// Слагаемые пользы: урон одним числом, защита одним, остальное по отдельности. v это процент, w вес.
function terms(e, aim) {
  const { w } = resolve(aim), side = (ids) => { const n = total(w, ids); return n > 0 ? { v: ids.reduce((s, k) => s + (w[k] ? w[k] * AXIS[k](e) : 0), 0) / n, w: n } : null; };
  return [side(HIT), side(TOUGH), ...REST.filter((k) => w[k] > 0).map((k) => ({ v: AXIS[k](e, w), w: w[k] }))].filter(Boolean);
}
const gain = (e, aim = "even") => terms(e, aim).reduce((n, t) => n + t.v * t.w, 0);
const isGlass = (aim) => resolve(aim).id === "glass" || total(resolve(aim).w, TOUGH) < 0.1;
// У персонажа скорость снарядов уже прибавляет урон: своего веса у неё тогда нет, как у скорости атаки, остаётся только поиск.
const landed = (aim, flying) => { if (!flying || !aim.w.flight) return aim; const { flight, ...w } = aim.w; return { ...aim, w }; };
// Чем решать, когда польза одинаковая: рост того, что просит игрок, хотя в пользу он второй раз не идёт.
const leadOf = (e, aim) => Object.entries(resolve(aim).lead || {}).reduce((n, [id, v]) => n + v * (id === "flight" ? more(e, "flight") ?? 0 : AXIS[id](e)), 0);
// Ядра душ судим только по общей живучести: их строки часто закрывают один удар из пяти.
const endured = (aim) => { const a = resolve(aim); return { ...a, w: { ...a.w, life: total(a.w, TOUGH), hits: 0, pool: 0, resist: 0 } }; };
// По какому пути растить дерево: там направлений три.
const wayOf = (aim) => { const { w } = resolve(aim), a = total(w, HIT), b = total(w, TOUGH); return a >= b * 1.5 ? "damage" : b >= a * 1.5 ? "life" : "even"; };
module.exports = { onBoss, AXES, AIMS, LEADS, fromMix, toMix, leadRefs, leadOf, landed, START, MOST, MOVES, of, resolve, migrate, cleanCustom, axes, terms, gain, hitsGain, isGlass, endured, wayOf };
