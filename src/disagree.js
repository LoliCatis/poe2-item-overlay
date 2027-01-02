"use strict";
// «Не согласен»: отчёт для разработчика. Программа его никуда не отправляет, только кладёт в буфер по нажатию.
// Берём лишь перечисленное ниже, поэтому новое поле профиля или записи само в отчёт не попадёт.
const REASONS = {
  speed: "Слишком сильно падает скорость атаки", mana: "Не хватает маны", stats: "Не хватает характеристик", gone: "Вещи больше нет",
  dear: "Слишком дорого", price: "Неправильная цена", missed: "Не учтено свойство", build: "Другой вариант билда", other: "Другая причина",
};
const KEYS = { damage: "урон", hit: "урон обычным выстрелом", boss: "урон по боссу", endure: "живучесть", life: "здоровье", pool: "мана", spirit: "дух", rate: "атак в секунду", run: "бег, %", str: "сила", dex: "ловкость", int: "интеллект", fire: "огонь", cold: "холод", lightning: "молния", chaos: "хаос" };
const num = (n) => String(Math.round(n * 100) / 100), pct = (n) => `${n > 0 ? "+" : ""}${Math.round(n * 10) / 10}%`;
const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Почта, пути и имена могли попасть и в текст самой вещи, поэтому чистим весь отчёт целиком.
function scrub(text, names = []) {
  // В имени папки бывают пробелы и запятые, поэтому путь вычёркиваем до конца строки или кавычки.
  let out = text.replace(/[^\s«»"'<>(),;]+@[^\s«»"'<>(),;]+/g, "[почта]").replace(/(?:[A-Za-zА-Яа-я]:[\\/]|\\\\|%\w+%[\\/])[^\n«»"<>|]*/g, "[путь]").replace(/(^|[\s«("'=])(?:\/\/|~\/|\/(?:home|Users|root|mnt|tmp|var)\/)[^\n«»"<>|]*/gm, "$1[путь]");
  // Имя могут и просклонять: «Васей», «Героем».
  for (const n of [...new Set(names.filter((x) => typeof x === "string" && x.trim().length >= 2).map((x) => x.trim()))].sort((a, b) => b.length - a.length)) out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${esc(n)}${n.length > 3 ? "[а-яё]{0,3}" : ""}(?![\\p{L}\\p{N}])`, "giu"), "[имя]");
  return out;
}
function calc(title, e) {
  if (!e?.was || !e.now) return [];
  const same = (k) => num(e.was[k]) === num(e.now[k]), moved = Object.entries(KEYS).filter(([k]) => Number.isFinite(e.was[k]) && Number.isFinite(e.now[k]) && !same(k)).map(([k, n]) => `${n} ${num(e.was[k])} → ${num(e.now[k])}`);
  const dry = (n) => (n.mana ? (n.mana.seconds == null ? "не кончается" : `${n.mana.seconds} с`) : "");
  return [`${title}: урон ${pct(e.damage || 0)}, живучесть ${pct(e.life || 0)}`, moved.length && `  ${moved.join("; ")}`, dry(e.now) && `  мана при стрельбе: ${dry(e.was) || "нет данных"} → ${dry(e.now)}`, e.broken?.length && `  не хватит: ${e.broken.join(", ")}`].filter(Boolean);
}
// row: ответ окна об этой вещи, profile: настройки, names: что вычеркнуть (имя персонажа, файла и пользователя).
function report({ reason, version, skill, level, item, row, ask, profile, names }) {
  const q = item.requires || {}, c = row.compare, e = c?.exact, need = [["level", "уровень"], ["str", "сила"], ["dex", "ловкость"], ["int", "интеллект"]].filter(([k]) => q[k]).map(([k, n]) => `${n} ${q[k]}`);
  const lines = [`Не согласен: ${REASONS[reason]}`, `Версия ${version}`, "",
    `Вещь: ${[item.name, item.base].filter(Boolean).join(", ")} (${item.itemClass || item.slot}, уровень предмета ${item.props?.ilvl ?? "?"})`,
    need.length && `Требует: ${need.join(", ")}`,
    ...(item.mods || []).map((m) => `- ${m.text}${m.rune ? " (руна)" : ""}`), ...(item.unknown || []).map((t) => `- не распознано: ${typeof t === "string" ? t : t.text || ""}`),
    ask && `Цена: ${ask.amount} ${ask.currency}`, "",
    `Ответ окна: ${row.advice.label}${row.advice.why ? `, ${row.advice.why}` : ""}`, row.sure?.text && `Точность: ${row.sure.text}`,
    c?.name && `Сравнивал с «${c.name}» (${c.place})`, ...calc("Расчёт", e), ...(e?.later ? calc("После кампании", e.later) : []), !e && "Path of Building эту вещь не считал",
    c?.other?.exact && calc(`Вместо «${c.other.name}»`, c.other.exact).join("\n"), "",
    `Персонаж: уровень ${level}, умение ${skill || "не известно"}, этап ${profile.stage}`,
    `Настройки: цель ${profile.aim}${profile.aim === "custom" ? ` ${JSON.stringify(profile.custom)}` : ""}, порог ${profile.min}%, риск ${profile.risk}%, не терять: ${[...(profile.keep || []), ...(profile.hold || [])].join(", ") || "ничего"}`];
  return scrub(lines.filter((t) => t || t === "").join("\n"), names);
}
module.exports = { REASONS, report, scrub };
