"use strict";
const { blow } = require("./seen");
// Данные Главной: показатели, что требует внимания и одно следующее дело. Своих расчётов здесь нет, только ответы движка.
const comma = (n, d = 1) => String(Math.round(Math.abs(n) * 10 ** d) / 10 ** d).replace(".", ",");

// n: числа движка (numbers в exact.js). after: те же числа после кампании, если игра ещё снимет сопротивления.
function sheetOf(n) {
  if (!n) return null;
  const v = (x) => (Number.isFinite(x) ? x : null), res = (k, cap) => { const full = v(n.full?.[k] ?? n[k]); return { v: full == null ? v(n[k]) : Math.min(full, cap), full, cap, over: full == null ? null : Math.max(0, full - cap) }; };
  return { damage: v(n.damage), boss: v(n.boss), hit: v(n.hit), rate: v(n.rate), arrows: v(n.arrows), pierce: v(n.pierce), chain: v(n.chain), flight: v(n.flight), crit: v(n.crit), critMulti: v(n.critMulti), accuracy: v(n.accuracy), loot: v(n.loot),
    life: v(n.life), pool: v(n.pool), endure: v(n.endure), evade: v(n.evade), evasion: v(n.evasion), armour: v(n.armour), es: v(n.es), run: v(n.run), spirit: v(n.spirit), spiritFree: v(n.spiritFree), mana: n.mana || null, manaRegen: v(n.regen), manaCost: v(n.cost), hits: n.hits || null,
    resists: { fire: res("fire", n.cap?.fire ?? 75), cold: res("cold", n.cap?.cold ?? 75), lightning: res("lightning", n.cap?.lightning ?? 75), chaos: res("chaos", 75) } };
}
// Сопротивления снимает конец кампании. Остальное от него не зависит, кроме живучести: её после кампании знает только полный расчёт.
function afterCampaign(sheet, drop) {
  if (!sheet || !(drop > 0)) return null;
  const resists = Object.fromEntries(Object.entries(sheet.resists).map(([k, r]) => { if (k === "chaos" || r.full == null) return [k, r]; const full = r.full - drop; return [k, { ...r, full, v: Math.min(full, r.cap), over: Math.max(0, full - r.cap) }]; }));
  return { ...sheet, endure: null, hits: null, resists };
}

// Крупно показываем не всё: хаос ниже 30% и бег ниже 25% заметны в игре сразу.
const CHAOS = 30, SLOW = 25;
const LOW = { fire: "Огонь", cold: "Холод", lightning: "Молния" }, DRY = 30, TIGHT = 60;
// Что требует внимания, по важности. Текст до 40 знаков, подробность отдельно.
function alertsOf({ now, later = null, needs = {}, attrs = {}, stale = false, tree = null, check = 0, enough = 75 }) {
  const out = [], put = (key, level, text, more, tab) => out.push({ key, level, text, more, tab });
  if (!now) return out;
  const s = now.mana?.seconds, early = enough < 75;
  if (s != null && s < TIGHT) put("mana", s < DRY ? "bad" : "warn", `Маны на ${s} с боя`, `Если бить без остановки, уходит ${comma(-now.mana.net)} маны в секунду сверх возврата. Фляги и мана с убийств не посчитаны`, "gems");
  if (now.spiritFree < 0) put("spirit", "bad", `Не хватает духа: ${Math.ceil(-now.spiritFree)}`, "Одно из постоянных умений выключено", "gems");
  for (const [k, name] of [["str", "силы"], ["dex", "ловкости"], ["int", "интеллекта"]]) { const lack = Math.ceil((needs[k] || 0) - (attrs[k] ?? Infinity)); if (lack > 0) put(k, "bad", `Не хватает ${name}: ${lack}`, "Вещь или камень с этим требованием не работает", "plan"); }
  const short = (sheet) => Object.keys(LOW).map((k) => [k, sheet?.resists[k]]).filter(([, r]) => r?.full != null && r.full < (early ? enough : r.cap)), low = short(now);
  for (const [k, a] of low) { const b = later?.resists[k]; put(k, (early ? enough : a.cap) - a.full >= 20 ? "bad" : "warn", `${LOW[k]} ${Math.round(a.full)}% ${early ? `, пока хватит ${enough}%` : `из ${a.cap}%`}`.replace(" ,", ","), early ? "" : b ? `После кампании станет ${Math.round(b.full)}%` : "", "runes"); }
  // Сейчас закрыто, а после кампании нет: одной строкой, чтобы три стихии не вытеснили остальное.
  const soon = early ? [] : short(later).filter(([k]) => !low.some((x) => x[0] === k));
  if (soon.length) put("later", "warn", `После кампании просядут: ${soon.map(([k]) => LOW[k].toLowerCase()).join(", ")}`, soon.map(([k, r]) => `${LOW[k]} станет ${Math.round(r.full)}%`).join(", "), "runes");
  const chaos = now.resists.chaos.v;
  if (!early && chaos != null && chaos < CHAOS) put("chaos", "warn", `Хаос всего ${Math.round(chaos)}%`, "", "pick");
  if (!early && now.run != null && now.run < SLOW) put("run", "warn", `Скорость бега +${Math.round(now.run)}%`, "", "pick");
  // Дерево и камни берём из файла. Дорос после него, значит новых талантов расчёт не видит.
  if (tree?.behind > 0) put("tree", "warn", `Дерево из файла на ${tree.file} уровне`, `Сейчас ${tree.level}. Талантов, которых расчёт не видит: до ${tree.behind}. Отметь их или импортируй персонажа заново`, "tree");
  if (tree?.reset) put("reset", "warn", "Похоже, таланты сброшены", "В журнале игры есть сброс после сохранения файла. Если это твой персонаж, импортируй его заново", "sync");
  if (tree?.lost > 0) put("nodes", "bad", `Неизвестных талантов: ${tree.lost}`, "Path of Building не нашёл их в своём дереве и не посчитал", "sync");
  if (tree?.old) put("version", "warn", "Дерево от старой версии игры", "Обнови его в Path of Building", "sync");
  if (check) put("check", "warn", `Не отмечено наград: ${check}`, "", "rewards");
  if (stale) put("stale", "warn", "Персонаж давно не обновлялся", "Импортируй его заново в Path of Building", "sync");
  return out.sort((a, b) => (b.level === "bad") - (a.level === "bad"));
}

// Одно следующее дело. Сначала первый шаг полного плана, он посчитан вместе с остальными, потом общий список дел.
// worth: польза по цели. Вещь без заметной пользы («Примерь» ради бега, а живучесть вниз) первым делом не называем.
function nextOne({ full = null, next = [], worth = () => Infinity, min = 0 }) {
  const s = full?.steps?.[0];
  if (s) {
    const runes = [...(s.put || []).map((r) => `${r.n > 1 ? `${r.n} × ` : ""}«${r.name}»`), ...(s.over || []).map((o) => `«${o.to}»`)].join(", ");
    return { title: s.kind === "wear" ? `Надень «${s.name}»` : s.kind === "gem" ? `Поддержка «${s.name}» вместо «${s.old}»` : `Вставь руны: ${runes}`, e: s.e, act: { kind: s.kind, slot: s.slot || "", id: s.id ?? null, place: s.place || "" }, why: [s.kind === "wear" && s.old && `Вместо «${s.old}»`, s.e && blow(s.e), s.kind === "wear" && runes && `Руны: ${runes}`, s.kind === "runes" && s.name && `В «${s.name}»`, s.lost].filter(Boolean) };
  }
  const n = next.find((x) => !(x.kind === "wear" && x.e && worth(x.e) < min));
  return n ? { title: n.title || "Найди замену", e: n.e || null, act: { kind: n.kind, slot: n.slot || "", id: n.id ?? null, place: n.place || "", tab: n.tab || "" }, why: n.why || [] } : null;
}
module.exports = { sheetOf, afterCampaign, alertsOf, nextOne };
