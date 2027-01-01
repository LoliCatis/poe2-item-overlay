"use strict";
// Умения и поддержки: что даёт каждая связь и на что её стоит заменить.
// Число гнёзд и то, какие камни лежат у игрока, в файле не записаны, поэтому советуем только замену одной поддержки на другую.
const NAMES = require("./data/gems.json"), TEXTS = require("./data/supports.json");

const SHOW = 3, WORTH = 3; // меньше трёх процентов прибавки камень менять незачем
const SEEN = 0.5; // польза меньше этой в расчёте не видна
const name = (en) => NAMES[en] || en;
const text = (s) => TEXTS[s.name] || s.text || "";
const ratio = (a, b) => (b > 0 ? (a / b - 1) * 100 : 0);
// Слова описания, за которыми стоит условие: движок его либо не знает, либо считает выполненным всегда.
const SOMETIMES = /\b(only|every third|consum\w*|over time|recently|if|when|after|until|chance|against|per|charges?)\b/i;

// Чем платишь за замену. Числа берём из расчёта, по словам описания цену не угадываем.
const AILMENTS = [["ShockChance", "шок"], ["IgniteChance", "поджог"], ["PoisonChance", "отравление"], ["BleedChance", "кровотечение"]];
function price(now, was) {
  const out = [], less = (key, by = 3) => was[key] > 0 && ratio(now[key] || 0, was[key]) <= -by, n = (v) => String(Math.round(v * 10) / 10).replace(".", ",");
  if (less("Speed", 1)) out.push(`скорость атаки −${Math.round(-ratio(now.Speed, was.Speed))}%`);
  if (less("AreaOfEffectRadiusMetres")) out.push(`область меньше: ${n(now.AreaOfEffectRadiusMetres || 0)} м вместо ${n(was.AreaOfEffectRadiusMetres)}`);
  for (const [key, word] of [["ProjectileCount", "снарядов"], ["ChainMax", "отскоков"], ["PierceCount", "пробиваний"], ["ForkCountMax", "разветвлений"]]) {
    if ((was[key] || 0) > (now[key] || 0)) out.push(`${word} ${n(now[key] || 0)} вместо ${n(was[key])}`);
  }
  if (less("ProjectileSpeedMod")) out.push(`снаряды летят медленнее на ${Math.round(-ratio(now.ProjectileSpeedMod, was.ProjectileSpeedMod))}%`);
  if (less("MovementSpeedWhileUsingSkill")) out.push("на ходу с этим умением бежишь заметно медленнее");
  if (less("Duration")) out.push(`длится меньше на ${Math.round(-ratio(now.Duration || 0, was.Duration))}%`);
  if (less("TotalEHP", 1)) out.push(`живучесть −${Math.round(-ratio(now.TotalEHP, was.TotalEHP))}%`);
  const lost = AILMENTS.filter(([key]) => was[key] > 0 && !(now[key] > 0)).map((x) => x[1]);
  if (lost.length) out.push(`умение больше не накладывает ${lost.join(", ")}`);
  if (was.ManaPerSecondCost > 0 && ratio(now.ManaPerSecondCost || 0, was.ManaPerSecondCost) >= 5) out.push(`мана на стрельбу +${Math.round(ratio(now.ManaPerSecondCost, was.ManaPerSecondCost))}%`);
  return out;
}
function lacks(now, was) {
  return [["Str", "силы"], ["Dex", "ловкости"], ["Int", "интеллекта"]].filter(([k]) => (now[`Req${k}`] || 0) > (now[k] || 0) && !((was[`Req${k}`] || 0) > (was[k] || 0))).map(([k, word]) => `${Math.ceil(now[`Req${k}`] - now[k])} ${word}`);
}

// Поддержка, которая уже стоит: что она даёт урону умения.
function current(s, base) {
  const all = ratio(base.all, s.without.all), hit = ratio(base.hit, s.without.hit);
  const seen = base.all > 0 && Math.max(Math.abs(all), Math.abs(hit)) >= SEEN;
  return { at: s.at, name: name(s.name), tier: s.tier || null, all: seen ? all : null, hit: seen ? hit : null, best: !seen && s.best >= SEEN ? s.best : null, text: text(s) };
}
function option(t, g, held) {
  const old = held.find((s) => s.at === t.at), all = ratio(t.all, g.base.all), hit = ratio(t.hit, g.base.hit);
  const lack = lacks(t, g.base);
  // Польза старой поддержки видна не всегда: сравниваем и с лучшим её случаем.
  const sure = old.best ? Math.min(ratio(1 + all / 100, 1 + old.best / 100), ratio(1 + hit / 100, 1 + old.best / 100)) : Math.min(all, hit);
  const unseen = old.all == null && old.best == null;
  const costs = price(t, g.base), when = !!t.odd || SOMETIMES.test(t.text || "");
  return { name: name(t.name), family: t.family || t.name, tier: t.tier, instead: old.name, all, hit, gain: Math.min(all, hit), sure, costs, when, unseen, best: old.best, lack,
    clean: !costs.length && !when && !unseen && sure >= WORTH, text: text(t) };
}
// «Не хочу терять» из настроек: размен, который это отнимает, не показываем вовсе.
const HELD = { speed: "Speed", flight: "ProjectileSpeedMod", arrows: "ProjectileCount", pierce: "PierceCount" };
const robs = (t, was, keep) => keep.some((k) => HELD[k] && (was[HELD[k]] || 0) - (t[HELD[k]] || 0) > (was[HELD[k]] || 0) * 0.005);
function verdict(g, options) {
  if (!g.judged) return { tone: "calm", text: g.helps != null ? `Нужно ради усиления главного умения: с ним его урон больше на ${Math.round(g.helps)}%. По собственному урону его не сужу.` : g.attack ? "Обычный выстрел без умения. Советов по нему не даю." : "Урона не наносит, поэтому пользу поддержек расчётом не сравнить." };
  const best = options[0];
  if (!best) return { tone: "good", text: "Менять нечего: среди доступных поддержек заметно лучше нет." };
  if (best.clean) return { tone: "go", text: `Замени «${best.instead}» на «${best.name}»: урон больше на ${Math.round(best.sure)}%, потерь в расчёте не видно.` };
  return { tone: "doubt", text: "Бесплатных замен нет. Урон можно поднять, но за это придётся чем-то заплатить." };
}
function adviseGems(raw, keep = []) {
  if (!raw || raw.error) return raw;
  const groups = raw.groups.map((g) => {
    const held = g.supports.map((s) => current(s, g.base)), options = [];
    // Сначала замены без потерь, потом те, о которых расчёт знает больше: условие и невидимую пользу старой поддержки он не учёл.
    const rank = (o) => (o.clean ? 1e3 : 0) + o.sure - o.costs.length * 3 - (o.when ? 30 : 0) - (o.unseen ? 20 : 0);
    const all = g.tries.filter((t) => !robs(t, g.base, keep)).map((t) => option(t, g, held)).filter((o) => !o.lack.length && o.gain >= WORTH && o.sure > 0).sort((a, b) => rank(b) - rank(a) || b.gain - a.gain);
    for (const o of all) if (options.length < SHOW && !options.some((x) => x.family === o.family)) options.push(o);
    return { name: name(g.name), main: !!g.main, level: g.level, shown: g.shown, judged: !!g.judged, held, options, verdict: verdict(g, options) };
  });
  return { groups: groups.sort((a, b) => b.main - a.main || b.judged - a.judged) };
}
module.exports = { adviseGems, price };
