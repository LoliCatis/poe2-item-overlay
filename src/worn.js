"use strict";
// Что делать с надетой вещью: оставить, искать замену или уже есть чем заменить.
const { weakOf, unseen } = require("./advice");
const { saves } = require("./goals");
const { where } = require("./stock");

const quote = (s) => s.toLowerCase();
// r: оценка надетой вещи. place: где она лежит. rivals: просмотренные вещи с их советами, те же, что в окне.
// Совет о замене берём из них дословно, чтобы карточка надетой не спорила с карточкой новой.
// inSet: чем это место занято в комплекте, который посчитан на вкладке «Комплект».
function adviseWorn(r, place, rivals, inSet) {
  const say = (label, tone, why) => ({ label, tone, why, go: false }), power = (x) => (x.compare?.exact ? Math.max(0, x.compare.exact.damage || 0) + Math.max(0, x.compare.exact.life || 0) : 0);
  const here = rivals.filter((x) => x.slot === r.slot), fits = here.filter((x) => x.compare?.place === place).sort((a, b) => power(b) - power(a)), of = (label) => fits.find((x) => x.advice.label === label);
  const better = fits.find((x) => x.advice.go);
  if (better) return say("Есть замена", "good", `«${better.name}», ${quote(better.advice.label)}: ${better.advice.why}${better.have === "shop" ? `. Она ${where({ ...better, ask: better.price })}, её ещё надо купить` : ""}`);
  // Кольцо подходит на обе руки, но выгоднее на другую.
  const both = here.find((x) => x.advice.go && x.compare.other?.place === place && x.compare.other.kind === "better" && !x.compare.other.contest);
  const maybe = of("Предварительно интересно"), doubt = of("Спорная замена"), later = of("Придержи");
  const looked = here.some((x) => x.waiting || x.unfitted) ? "другие ещё считаю" : both ? `«${both.name}» подошло бы и сюда, но выгоднее вместо «${both.compare.name}»`
    : maybe ? `возможно, лучше «${maybe.name}», но посчитать точно не вышло` : doubt ? `на выбор есть «${doubt.name}»`
    : later ? `на будущее есть «${later.name}»: ${later.advice.why}` : inSet ? `отдельно лучше нет, но в «Комплекте» на это место встаёт «${inSet}»`
    : here.length ? "лучше среди просмотренных нет" : "других на это место я ещё не видел";
  if (r.meters) return wornFlask(r, say, looked);
  const unsure = r.grade === "unknown";
  if (unsure && r.counting) return say("Считаю…", "unknown", `оцениваю её свойства, ${looked}`);
  if (unsure) return say("Пока оставь", "mid", `${r.slot === "jewel" ? "" : r.rarity === "unique" ? "особые свойства уникальной вещи не сравниваю, " : "свойства оценил не полностью, "}${looked}`);
  // Чего вещи не хватает, говорим прямо: сильные свойства рядом с «вещь средняя» иначе сбивают с толку.
  const bare = ["body_armour", "helmet", "gloves", "boots", "belt", "ring", "amulet"].includes(r.slot) && r.stats?.length && !r.stats.some((s) => /maximum Life$/.test(s.ref || "")) ? ": здоровья на ней нет" : "";
  return { top: say("Оставь", "top", `отличная вещь, ${looked}`), good: say("Оставь", "good", `хорошая вещь для твоего персонажа, ${looked}`),
    mid: say("Пока оставь", "mid", `вещь средняя${bare}, ${looked}`), trash: say("Ищи замену", "trash", `вещь слабая${bare}, ${looked}`) }[r.grade];
}
function wornFlask(r, say, looked) {
  if (r.slot === "charm") return r.grade === "mid" ? say("Можно сменить", "mid", "это сопротивление у тебя и без него на пределе") : say("Оставь", "good", `работает, ${looked}`);
  if (r.next?.now) return say(r.grade === "trash" ? "Ищи замену" : "Пока оставь", r.grade === "trash" ? "trash" : "mid", "на твоём уровне есть основа сильнее");
  return { top: say("Оставь", "top", "лучшая основа для твоего уровня"), good: say("Оставь", "good", "хороший флакон для твоего уровня") }[r.grade] || say("Пока оставь", "mid", "основа уже слабовата, но свойства её вытягивают");
}
// Надетая вещь целиком: оценка, совет и чему в ней не верить. Одна и та же на карточке и в окне.
// goal: билд, к которому персонаж готовится. Вещь с нужным ему свойством продавать рано, даже если сейчас она слабая.
function wornView(item, place, r, rivals, missed, inSet, goal, idle) {
  const weak = weakOf(item, missed), advice = adviseWorn(r, place, rivals, inSet);
  // Слабой вещь вышла без непонятого свойства: гнать её рано.
  let told = weak && advice.label === "Ищи замену" ? { ...advice, label: "Пока оставь", tone: "mid", why: advice.why.replace("вещь слабая", "по понятным статам вещь слабая") } : advice;
  const spare = saves(goal, item);
  if (spare) told = { ...told, why: `${told.why}. Не продавай: ${spare}` };
  if (told.label !== "Считаю…" && (r.counting || rivals.some((x) => x.slot === r.slot && x.waiting))) told = { ...told, early: true };
  return { ...r, mine: true, place, advice: told, stats: unseen(r.stats, item, missed, idle), ...(weak ? { sure: { level: "medium", text: weak } } : {}) };
}
module.exports = { adviseWorn, wornView };
