"use strict";
// Что делать с надетой вещью: оставить, искать замену или уже есть чем заменить.
const { weakOf } = require("./advice");

const quote = (s) => s.toLowerCase();
// r: оценка надетой вещи. place: где она лежит. rivals: просмотренные вещи с их советами, те же, что в окне.
// Совет о замене берём из них дословно, чтобы карточка надетой не спорила с карточкой новой.
function adviseWorn(r, place, rivals) {
  const say = (label, tone, why) => ({ label, tone, why, go: false });
  const here = rivals.filter((x) => x.slot === r.slot), fits = here.filter((x) => x.compare?.place === place);
  const better = fits.find((x) => x.advice.go);
  if (better) return say("Есть замена", "good", `«${better.name}», ${quote(better.advice.label)}: ${better.advice.why}`);
  const doubt = fits.find((x) => x.advice.label === "Спорная замена");
  const looked = here.some((x) => x.waiting) ? "другие ещё считаю" : doubt ? `на выбор есть «${doubt.name}»` : here.length ? "лучше среди просмотренных нет" : "других на это место я ещё не видел";
  if (r.meters) return wornFlask(r, say, looked);
  const unsure = r.grade === "unknown";
  if (unsure) return say("Пока оставь", "mid", `${r.slot === "jewel" ? "" : r.rarity === "unique" ? "особые свойства уникальной вещи не сравниваю, " : "свойства оценил не полностью, "}${looked}`);
  return { top: say("Оставь", "top", `отличная вещь, ${looked}`), good: say("Оставь", "good", `хорошая вещь для твоего персонажа, ${looked}`),
    mid: say("Пока оставь", "mid", `вещь средняя, ${looked}`), trash: say("Ищи замену", "trash", `вещь слабая, ${looked}`) }[r.grade];
}
function wornFlask(r, say, looked) {
  if (r.slot === "charm") return r.grade === "mid" ? say("Можно сменить", "mid", "это сопротивление у тебя и без него на пределе") : say("Оставь", "good", `работает, ${looked}`);
  if (r.next?.now) return say(r.grade === "trash" ? "Ищи замену" : "Пока оставь", r.grade === "trash" ? "trash" : "mid", "на твоём уровне есть основа сильнее");
  return { top: say("Оставь", "top", "лучшая основа для твоего уровня"), good: say("Оставь", "good", "хороший флакон для твоего уровня") }[r.grade] || say("Пока оставь", "mid", "основа уже слабовата, но свойства её вытягивают");
}
// Надетая вещь целиком: оценка, совет и чему в ней не верить. Одна и та же на карточке и в окне.
function wornView(item, place, r, rivals, missed) {
  const weak = weakOf(item, missed);
  return { ...r, mine: true, place, advice: adviseWorn(r, place, rivals), ...(weak ? { sure: { level: "medium", text: weak } } : {}) };
}
module.exports = { adviseWorn, wornView };
