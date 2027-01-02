"use strict";
// «Твои следующие улучшения»: короткий список дел по порядку. Ничего не считает, берёт готовые ответы и говорит, откуда они.
const { owned, where } = require("./stock");
const ELEMENTS = [["fire", "огню", "огонь"], ["cold", "холоду", "холод"], ["lightning", "молнии", "молния"]];
const MOST = 5;
const named = (v) => { const n = new Map(); for (const r of v.places.flatMap((p) => p.runes)) n.set(r.name, (n.get(r.name) || 0) + r.n); return [...n].map(([name, k]) => `${k > 1 ? `${k} × ` : ""}«${name}»`).join(", "); };
const worth = (e) => (e ? Math.max(0, e.damage || 0) + Math.max(0, e.life || 0) : 0);

// list: вещи, из которых советуем. runes: ответ вкладки «Руны». way: план прокачки. room: чего ждать от находки. now: сопротивления.
// drop: сколько стихий снимет игра после кампании.
function nextSteps({ list = [], runes = null, holes = 0, way = null, room = null, sum = null, now = {}, drop = 0, check = 0, enough = 75 }) {
  const CAP = Math.min(75, enough), early = CAP < 75;
  if (early) drop = 0; // до конца кампании далеко, вещи ещё сменятся
  const today = [], out = [];
  // Дух держит включённые умения, расчёт их потерю не видит: такую вещь решает сам игрок, в список дел она не идёт.
  const keeps = (e) => !(e.now?.spirit < e.was?.spirit);
  // Одна вещь меняет пользу остальных, поэтому из готовых замен называем только лучшую.
  const ready = list.filter((x) => x.advice.go && x.slot !== "jewel" && x.compare?.exact && keeps(x.compare.exact)).sort((a, b) => !!owned(b) - !!owned(a) || worth(b.compare.exact) - worth(a.compare.exact)), top = ready[0];
  if (top) today.push({ kind: "wear", title: `${top.advice.label === "Надень" ? "Надень" : "Примерь"} «${top.name}»`, slot: top.slot, id: top.id, e: top.compare.exact,
    why: [top.compare.name ? `вместо «${top.compare.name}»` : "место свободно", top.advice.label !== "Надень" && top.advice.why, !owned(top) && (top.have === "shop" ? `она ${where({ ...top, ask: top.price })}, её ещё надо купить` : "ты её смотрел, но есть ли она у тебя, не отмечено"), ready.length > 1 && `подходящих вещей ещё ${ready.length - 1}, после этой пересчитаю`].filter(Boolean) });
  const set = runes?.variants?.find((v) => v.key === runes.picked) || runes?.variants?.[0];
  const twin = set === runes?.variants?.[0] && runes?.variants?.find((v) => v.key === runes.twin);
  if (set && holes) today.push({ kind: "runes", title: `Вставь руны: ${named(set)}`, tab: "runes", e: set.e, why: [`пустых гнёзд: ${holes}`, set.e?.later && `после кампании живучесть ${set.e.later.life < 0 ? "−" : "+"}${Math.abs(Math.round(set.e.later.life))}%`, twin && `не хуже и ${named(twin)}`, "вынуть руну нельзя, только заменить другой"].filter(Boolean) });
  today.sort((a, b) => worth(b.e) - worth(a.e));
  out.push(...today);
  if (check) out.push({ kind: "rewards", title: `Проверь награды кампании: ${check}`, tab: "rewards", why: ["это прибавки навсегда, а взяты ли они, по файлу не видно"] });
  const step = way?.ready && !way.old && way.steps[0];
  if (step) out.push({ kind: "talent", title: `Следующее очко: «${step.name}»`, tab: "tree", e: step.add, why: [step.stats.join("; "), step.goal && `через него путь к «${step.goal}»`].filter(Boolean) });
  // Сопротивление ищем с учётом выбранных рун: иначе послали бы искать то, что руны уже закрыли.
  const after = (k) => (sum ? sum.now?.full?.[k] ?? now[k] : set && holes ? set.e?.now?.full?.[k] ?? now[k] : now[k]);
  const all = ELEMENTS.map(([k, name, as]) => ({ k, name, as, v: Math.round(after(k)), own: Math.round(now[k]) })).filter((x) => Number.isFinite(x.v)).sort((a, b) => a.v - b.v), low = all[0];
  // Ниже на вкладке названо нынешнее слабое место. Если руны его поднимут и слабым станет другое, говорим об этом.
  const least = [...all].sort((a, b) => a.own - b.own)[0];
  if (low && low.v - drop < CAP) out.push({ kind: low.k, title: `Ищи сопротивление ${low.name}: не хватает ${CAP - Math.min(CAP, low.v) || drop - (low.v - CAP)}%`, tab: "plan",
    why: [low.v !== low.own ? `сейчас ${low.own}%, ${sum ? "со всем планом" : "с рунами"} будет ${low.v}%` : `сейчас ${low.v}%, ${early ? `пока хватит ${CAP}%` : `предел ${CAP}%`}`, low.v >= CAP ? `после кампании игра снимет ещё ${drop}%` : least.k === low.k ? "это самое низкое из трёх стихий" : `сейчас ниже всех ${least.as}, ${least.own}%. ${sum ? "Со всем планом" : "С рунами"} будет ${least.v}%, и ниже всех окажется ${low.as}`] });
  else if (!early && Number.isFinite(now.chaos) && now.chaos < CAP && low) out.push({ kind: "chaos", title: "Ищи сопротивление хаосу", why: [`сейчас ${Math.round(now.chaos)}%, стихии уже на пределе`] });
  const find = (room || []).find((r) => worth(r) >= 2 && !(r.spirit?.now < r.spirit?.was));
  if (find) out.push({ kind: "find", slot: find.slot, place: find.place, title: "", e: find, why: aboutFind(find) });
  return out.slice(0, MOST);
}
// Вещи этой нет ни у кого: говорим, что это прикидка, из чего она сложена, чего стоит и чего в ней не видно.
function aboutFind(r) {
  const n = (x) => String(Math.round(x * 10) / 10).replace(".", ","), count = r.want?.length || 0;
  return ["такой вещи у тебя нет, это прикидка", count && `столько дала бы вещь, где сразу ${count === 1 ? "одно нужное свойство" : `${count} нужных свойства`}: ${r.want.join("; ")}`,
    r.seen > 0 && !r.better && `просмотренных на это место: ${r.seen}, лучше надетого среди них нет`,
    r.cost?.now > r.cost?.was * 1.05 && `расход маны вырос бы с ${n(r.cost.was)} до ${n(r.cost.now)} в секунду`,
    r.spirit?.now < r.spirit?.was && `дух упал бы с ${Math.round(r.spirit.was)} до ${Math.round(r.spirit.now)}: его держат включённые умения`,
    r.charms?.now < r.charms?.was && `мест под обереги стало бы ${r.charms.now} вместо ${r.charms.was}`,
    // Прикидка берёт основу со средним числом мест, 2 из 1–3: настоящий пояс может оказаться беднее.
    r.slot === "belt" && r.charms?.now >= r.charms?.was && r.charms.now - 1 < r.charms.was && `мест под обереги здесь ${r.charms.now}, как с обычным поясом. Если на найденном на одно меньше, станет ${r.charms.now - 1} вместо ${r.charms.was}`,
    r.hidden?.length && `на надетом не посчитано «${r.hidden.join("», «")}», поэтому прибавка может быть завышена`].filter(Boolean);
}
module.exports = { nextSteps, aboutFind };
