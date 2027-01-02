"use strict";
// Насколько верить расчёту и какими словами об этом говорить. Твёрдо советуем, только когда движок понял всё.
const { COMFORT, STAGES } = require("./build");
const { toEnglish } = require("./english");

const WORDS = {
  high: { better: "Надень", worse: "Хуже надетой" },
  medium: { better: "Вероятно лучше", worse: "Вероятно хуже" },
  low: { better: "Предварительно интересно", worse: "Похоже, хуже" },
};
const TONE = {
  "Надень": "top", "Надень с оговоркой": "good", "Вероятно лучше": "good", "Предварительно интересно": "mid", "Норм": "mid", "Придержи": "mid", "На потом": "good", "Спорная замена": "mid", "Недостаточно данных": "unknown",
  "Не нужна": "trash", "Не надевай": "trash", "Хуже надетой": "trash", "Вероятно хуже": "trash", "Похоже, хуже": "trash",
  "Рискованно": "trash",
  "Вставь": "top", "Вероятно поможет": "good", "Не вставляй": "trash", "Не нужен": "trash", "Скорее не нужен": "trash",
};
// Движок называет непонятое по-английски, а игроку показываем строку с самой вещи.
function own(item, missed) {
  const lines = toEnglish(item)?.mods || [];
  return missed.map((line) => item.mods[lines.findIndex((list) => list.includes(line))]?.text || line);
}
// Шанс повторить выстрел Path of Building не понимает, а «Стрелу молнии» и другие повторяемые умения он усиливает.
// Тратит ли повтор время атаки, игра не пишет, поэтому знаем только потолок: прибавка не больше самого шанса.
const AGAIN = "Repeatable Attacks have #% chance to Repeat an additional time";
const againOf = (item) => (item?.mods || []).reduce((n, m) => n + (m.ref === AGAIN ? m.value : 0), 0);
// Насколько у снимаемой вещи этот шанс больше.
const againLost = (old, item, exact) => (exact?.repeats === false ? 0 : Math.max(0, Math.round(againOf(old) - againOf(item))));
// Что движок не понял на самой надетой вещи. Её польза от этого только занижена.
function weakOf(item, missed) {
  if (!missed?.length) return "";
  const n = againOf(item);
  return `движок не понял: «${own(item, missed).join("», «")}»${n ? `. Для умений, которые можно повторять, это до +${Math.round(n)}% урона` : ""}. Вещь может быть сильнее, чем я показываю`;
}
// Свойство, которого движок не понял, ненужным не называем: пользы от него просто не видно.
// idle: свойства для того, чего у персонажа нет. Расчёту они не мешают.
function unseen(stats, item, missed, idle) {
  const lines = missed?.length ? own(item, missed) : [], foreign = idle?.length ? own(item, idle) : [];
  if (!lines.length && !foreign.length) return stats;
  return stats.map((s) => (lines.includes(s.text) ? { ...s, grade: "unknown", label: "Не учтено", weight: 0 } : foreign.includes(s.text) ? { ...s, grade: "trash", label: "Не для тебя", weight: 0 } : s));
}
const quickLevel = () => ({ level: "low", text: "быстрая оценка по статам, урон не посчитан" });

// Высокая: понято всё. Средняя: не понято одно свойство этой вещи или что-то из надетого. Низкая: расчёт есть, но опираться на него рано.
// off: вещь, которую снимают. Её непонятое свойство пропадёт, а в числах этого не видно, поэтому выгода завышена.
function levelOf(item, exact, place, off) {
  if (!exact) return quickLevel();
  if (exact.error) return { level: "low", text: "урон посчитать не вышло, оценка по статам" };
  const old = item.v ? "" : ". Запись старая: нажми на вещь ещё раз";
  const missed = exact.missed.length && `движок не понял: «${own(item, exact.missed).join("», «")}»`;
  if (!exact.exact) return { level: "low", text: `у Path of Building вещь вышла не такой, как в игре${old}` };
  if (missed) return { level: exact.missed.length > 1 || item.rarity === "unique" ? "low" : "medium", text: missed + old };
  const hidden = exact.wornMissed?.[place];
  if (hidden) return { level: "medium", text: `на надетой вещи движок не понял: «${(off ? own(off, hidden) : hidden).join("», «")}». Выгода может быть меньше` };
  const checked = ["phys", "ele", "evasion", "armour", "es"].some((k) => item.props[k]);
  return { level: "high", text: checked ? "все свойства поняты, числа вещи сошлись с игрой" : "все свойства поняты" };
}

const SMALL_GAIN = 5; // ради меньшей прибавки терять заметное свойство спорно
const show = (n) => String(Math.round(Math.abs(n) * 10) / 10).replace(".", ",");
// Что меняется кроме урона и живучести: было, стало и на сколько упало.
function comfort(view, e) {
  return COMFORT.map(({ id, name, field, unit = "" }) => {
    const own = view.comfort?.find((x) => x.id === id), was = field && e?.was?.[field], now = field && e?.now?.[field];
    const real = was != null && now != null && was !== false;
    const [from, to] = real ? [was, now] : own ? [own.from, own.to] : [0, 0];
    if (Math.abs(from - to) < 0.005) return null;
    return { id, name, unit: id === "run" || (!real && field && id !== "charms") ? "%" : unit, from, to, drop: id === "run" ? from - to : from > 0 ? (1 - to / from) * 100 : 0 };
  }).filter(Boolean);
}
// Заметные потери, которых не видно в уроне и живучести.
const losses = (view, e) => [...comfort(view, e).filter((x) => x.id !== "charms" && x.drop > 0.5 && (["speed", "run", "arrows"].includes(x.id) ? x.drop >= 1 : x.drop >= 50)).map((x) => x.name.toLowerCase()), ...(view.special?.length ? ["особое свойство"] : [])];
// Чем платишь за прибавку. Потеря в процентах спорна, если прибавка не втрое больше её, как и при размене.
// Провал сопротивления, здоровья или маны спорен всегда: в общей живучести его можно не заметить.
function prices(view, e, up) {
  const { was, now } = e, out = [], minus = (n) => `−${show(n)}%`;
  if (!was || !now) return out;
  // По боссу берём худший из двух расчётов.
  const [all, hit] = ["boss", "hitBoss"].map((k) => (was[k] > 0 && now[k] != null ? (1 - now[k] / was[k]) * 100 : 0)), boss = Math.max(0, all, hit);
  if (boss >= 2 && up < boss * 3) out.push(`урон по боссу ${hit > all + 0.05 ? "обычным выстрелом " : ""}${minus(boss)}`);
  // При малой прибавке эти свойства строже проверяет losses.
  if (up >= SMALL_GAIN) for (const x of comfort(view, e)) {
    if (x.id === "speed" && x.drop >= 10 && up < x.drop * 3) out.push(`скорость атаки ${minus(x.drop)}`);
    if (x.id === "arrows" && x.from - x.to >= 1) out.push("снарядов станет меньше");
  }
  const slots = comfort(view, e).find((x) => x.id === "charms" && x.drop > 0);
  if (slots) out.push(`мест под обереги станет ${slots.to} вместо ${slots.from}`);
  const dry = thirst(e);
  if (dry != null) out.push(`мана при стрельбе кончится за ${dry} с`);
  if (was.life > 0 && now.life < was.life * 0.85) out.push(`здоровье −${Math.round(was.life - now.life)}`);
  for (const f of holes(e).falls) out.push(`${f.replace(" ", " упадёт до ")}`);
  if (was.chaos - now.chaos >= 20 && now.chaos < 0) out.push(`хаос упадёт до −${Math.abs(now.chaos)}%`);
  return out;
}
// Запрет по мане один для карточки, плана и наборов: при стрельбе она кончается быстрее 30 с и заметно раньше, чем сейчас.
// Если её и сейчас мало, но хуже почти не становится, это не запрет. Возвращает секунды или null.
function thirst({ was, now }) {
  const dry = now?.mana?.seconds, had = was?.mana?.seconds;
  return dry != null && dry < 30 && (had == null || dry < had * 0.7) ? dry : null;
}
// Почему вещь нельзя назвать покупкой, какой бы ни была прибавка. hard: мешает всегда, soft: мешает только размену.
function bar(e) {
  const none = { hard: "", soft: "" }, { was, now, later } = e || {};
  if (!was || !now) return none;
  if (now.spirit < was.spirit) return { hard: `потеряешь ${Math.round(was.spirit - now.spirit)} духа`, soft: "" };
  if (e.speed <= -10) return { hard: `бег медленнее на ${Math.round(-e.speed)}%`, soft: "" };
  const dry = thirst(e);
  if (dry != null) return { hard: `мана кончится за ${dry} с стрельбы`, soft: "" };
  // Сопротивление мерим до предела и на обоих этапах: запас сверх 75% терять можно.
  let worst = null;
  for (const x of [e, later]) if (x?.was && x.now) for (const [key, name] of Object.entries(ELEMENTS)) {
    const at = (n) => Math.min(x.now.cap?.[key] ?? CAP, n.full?.[key] ?? n[key]), from = at(x.was), to = at(x.now);
    if (from - to >= 10 && !(worst && worst.by >= from - to)) worst = { by: from - to, text: `${name} ${Math.round(from)} → ${Math.round(to)}%` };
  }
  return { ...none, soft: worst?.text || "" };
}
// Замена лучше по числам, но за неё просят то, что в них не видно. Возвращает причину или пустую строку.
// openly: размен и так показан всеми числами, как у комплектов, поэтому цена большой прибавки его не отменяет.
function contest(view, e, profile, openly = false) {
  const lost = comfort(view, e).filter((x) => x.drop > 0.5), name = (x) => x.name.toLowerCase();
  const pinned = lost.filter((x) => profile.keep?.includes(x.id));
  if (pinned.length) return `упадёт ${pinned.map(name).join(", ")}, а ты просил не терять`;
  const up = Math.max(e.damage || 0, e.life || 0), shot = Math.min(e.damage || 0, e.hit ?? (e.damage || 0));
  if (view.again > 0 && shot < view.again) return `расчёт не учёл повторный выстрел твоего лука (шанс ${view.again}%), точная прибавка неизвестна. Свой лук пока сохрани`;
  const gone = up < SMALL_GAIN ? losses(view, e) : [], price = openly ? [] : prices(view, e, up);
  const said = [gone.length && `потеряешь: ${gone.join(", ")}`, price.join(", ")].filter(Boolean).join("; ");
  return said ? `прибавка ${up < SMALL_GAIN ? "всего " : ""}${show(up)}%, но ${said}` : "";
}
// Сопротивления стихиям до и после: что провалится и закрывает ли вещь самое слабое место.
const CAP = 75, ELEMENTS = { fire: "огонь", cold: "холод", lightning: "молния" }, WEAK = 45, SAFE = 60;
function holes(e) {
  if (e?.was?.fire == null) return { falls: [], weak: "", lift: "" };
  const keys = Object.keys(ELEMENTS), low = keys.reduce((a, b) => (e.was[b] < e.was[a] ? b : a));
  return {
    falls: keys.filter((k) => e.now[k] <= e.was[k] - 8 && e.now[k] < SAFE).map((k) => `${ELEMENTS[k]} ${e.now[k]}%`),
    lift: e.was[low] < SAFE && e.now[low] >= e.was[low] + 10 ? `${ELEMENTS[low]} ${e.was[low]} → ${e.now[low]}%` : "",
    weak: e.was[low] < WEAK && e.now[low] < e.was[low] + 5 ? `Слабое место не закрывает: ${ELEMENTS[low]} ${e.was[low]}%` : "",
  };
}
// Живучесть падает так, что никакой урон этого не стоит. Границу выбирает игрок.
const risky = (v, profile) => v.exact.life <= -profile.risk;
// Последняя проверка перед твёрдым словом, одна для вещей, самоцветов, флаконов и оберегов. Новый вид вещи её не обойдёт:
// совет она может только смягчить. old: снимаемая вещь, нужна там, где движок не считал. costs: цена, которую назвал сам вид вещи.
// Сопротивление стихии упадёт ниже предела, но ещё не до опасного: надевать можно, а вернуть его придётся.
// После кампании игра снимет ещё часть, поэтому говорим, сколько останется тогда.
// Запас сверх предела: «97%» молнии это 75 и ещё 22 про запас. Пока замена тратит его, терять нечего, а больше запаса отнимать нельзя.
// Считаем по сумме без предела на обоих этапах. later: сколько игра снимет после кампании.
// peak: лучшая сумма с последнего импорта. От неё мелкие потери складываются: 75 → 73 → 69 это уже шесть, а не два и четыре.
function drains(e, later = 0, peak = null) {
  const was = e.was.full || e.was, now = e.now.full || e.now;
  return Object.keys(ELEMENTS).map((key) => {
    const cap = e.now.cap?.[key] ?? CAP, short = (n) => Math.max(0, cap - n);
    // Упавшее с полного предела заметно сразу, а там, где его и не было, мелочь пропускаем.
    const from = Math.max(was[key], peak?.[key] ?? -Infinity);
    const felt = (at) => was[key] > now[key] && short(now[key] - at) > short(was[key] - at) && short(now[key] - at) - short(from - at) >= (from - at >= cap ? 3 : 5);
    return felt(0) || (later && felt(later)) ? { key, cap, now: now[key], later: now[key] - later } : null;
  }).filter(Boolean);
}
function owes(e, profile) {
  if (e?.was?.fire == null) return "";
  const later = STAGES[profile.stage]?.penalty - STAGES.farmer.penalty || 0;
  const list = drains(e, later, profile.peak);
  // Хаос игра после кампании не снимает, предела для него не ждём: важно, что от него почти ничего не осталось.
  const chaos = e.was.chaos - e.now.chaos >= 10 && e.now.chaos < CHAOS ? `просядет хаос: ${Math.round(e.was.chaos)} → ${Math.round(e.now.chaos)}%` : "";
  const back = list.length ? `придётся вернуть ${list.map((x) => `${RETURN[x.key]}: ${[x.now < x.cap && `${Math.round(e.was[x.key])} → ${Math.round(x.now)}%`, later && x.later < x.cap && `после кампании ${Math.round(x.later)}%`].filter(Boolean).join(", ")}`).join("; ")}` : "";
  return [back, chaos].filter(Boolean).join("; ");
}
const CHAOS = 30, RETURN = { ...ELEMENTS, lightning: "молнию" };
// Мягкие советы: слово остаётся, а оговорка нужна им даже больше, чем твёрдым.
const MILD = new Set(["Вероятно лучше", "Предварительно интересно", "Вероятно поможет"]);
const SOFT = { "Надень": WORDS, "Вставь": { medium: { better: "Вероятно поможет" }, low: { better: "Вероятно поможет" } } };
function seal([label, why], { view, old, sure, profile }) {
  const e = view?.exact, debt = owes(e, profile), told = debt ? `${why}, но ${debt}` : why;
  if (MILD.has(label)) return { advice: [label, told], sure };
  if (!SOFT[label]) return { advice: [label, why], sure };
  if (e?.broken?.length) return { advice: ["Не надевай", `не хватит ${e.broken.join(" и ")} для остального`], sure };
  if (e && risky(view, profile)) return { advice: ["Рискованно", `живучесть −${show(e.life)}%`], sure };
  const cost = [e && contest(view, e, profile), ...(view?.costs || [])].filter(Boolean);
  if (cost.length) return { advice: ["Спорная замена", cost.join(", ")], sure };
  let trust = sure || quickLevel();
  if (!e && old && trust.level === "high") {
    if (old.unknown?.length) trust = { level: "medium", text: `на надетом не понял: «${old.unknown.join("», «")}». Выгода может быть меньше` };
    else if (old.rarity === "unique") trust = { level: "medium", text: "надето уникальное, его особые свойства я не сравниваю" };
  }
  const firm = debt && label === "Надень" ? "Надень с оговоркой" : label;
  return { advice: [trust.level === "high" ? firm : SOFT[label][trust.level]?.better || "Недостаточно данных", told], sure: trust };
}
module.exports = { bar, thirst, own, drains, seal, unseen, againLost, weakOf, prices, risky, holes, WORDS, TONE, levelOf, quickLevel, contest, comfort, losses };
