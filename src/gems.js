"use strict";
// Умения и поддержки: что даёт каждая связь и на что её стоит заменить.
// Число гнёзд и то, какие камни лежат у игрока, в файле не записаны, поэтому советуем только замену одной поддержки на другую.
const NAMES = require("./data/gems.json"), TEXTS = require("./data/supports.json");

const SHOW = 3, WORTH = 3; // меньше трёх процентов прибавки камень менять незачем
const FEW = 10; // ради такой прибавки не рискуем тем, что усиливает главное умение
const SEEN = 0.5; // польза меньше этой в расчёте не видна
const name = (en) => NAMES[en] || en;
const text = (s) => TEXTS[s.name] || s.text || "";
const ratio = (a, b) => (b > 0 ? (a / b - 1) * 100 : 0);
// Слова описания, за которыми стоит условие: движок его либо не знает, либо считает выполненным всегда.
const SOMETIMES = /\b(only|every third|consum\w*|over time|recently|if|when|after|until|chance|against|per|charges?)\b/i;

// Чем платишь за замену. Числа берём из расчёта, по словам описания цену не угадываем.
const AILMENTS = [["ShockChance", "шок", /shock/i], ["IgniteChance", "поджог", /ignit/i], ["FreezeBuildupAvg", "заморозку", /fr(ee|o)z/i], ["PoisonChance", "отравление", /poison/i], ["BleedChance", "кровотечение", /bleed/i]];
const gone = (now, was) => AILMENTS.filter(([key]) => was[key] > 0 && !(now[key] > 0));
// Кому нужно состояние, которое умение перестанет накладывать: об этом говорит описание поддержки или другого умения.
// Кому нужна электризация: её главному умению часто дают чужие метки и стрелы, поэтому запрет смотрим отдельно от чисел.
const SHOCKED = /\b(is|are) electrocuted|electrocuted (enem|target)|when .*electrocut/i;
// С такой поддержкой долго не пострелять: мешает условие или кончается запас, а расчёт этого не знает.
const LIMITED = [
  [/can only be used|cannot be used (until|unless)/i, "с этим камнем нельзя бить без остановки, а расчёт считает, что можно"],
  [/consume a percentage of your maximum \w+ Flask charges/i, "камень тратит заряды флакона на каждый выстрел, а расчёт считает, что они не кончаются"],
  [/consume an? (Power|Frenzy|Endurance) Charge|spend Rage to|consume a Corpse/i, "камень тратит накопленное на каждый выстрел, а расчёт считает, что запас не кончается"],
];
const needs = (x, lost) => lost.some((a) => a[2].test(x.text || ""));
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
  const lost = gone(now, was).map((x) => x[1]);
  if (lost.length) out.push(`умение больше не накладывает ${lost.join(", ")}`);
  if (was.ManaPerSecondCost > 0 && ratio(now.ManaPerSecondCost || 0, was.ManaPerSecondCost) >= 5) out.push(`мана на стрельбу +${Math.round(ratio(now.ManaPerSecondCost, was.ManaPerSecondCost))}%`);
  return out;
}
// Требование растёт от самих поддержек: по пять единиц характеристики на каждую своего цвета. Сколько их всего, считает движок.
const STATS = [["Str", "силы"], ["Dex", "ловкости"], ["Int", "интеллекта"]];
function lacks(t, old, was, colours) {
  if (!t.colour || t.colour === old.colour) return [];
  const need = (((colours || {})[t.colour] || 0) + 1) * 5, have = t[t.colour] || 0;
  return need > have ? [`${Math.ceil(need - have)} ${STATS.find(([k]) => k === t.colour)[1]}`] : [];
}

// Поддержка, которая уже стоит: что она даёт урону умения.
function current(s, base) {
  const all = ratio(base.all, s.without.all), hit = ratio(base.hit, s.without.hit);
  const seen = base.all > 0 && Math.max(Math.abs(all), Math.abs(hit)) >= SEEN;
  return { at: s.at, name: name(s.name), tier: s.tier || null, all: seen ? all : null, hit: seen ? hit : null, best: !seen && s.best >= SEEN ? s.best : null, text: text(s) };
}
function option(t, g, held, raw) {
  const old = held.find((s) => s.at === t.at), all = ratio(t.all, g.base.all), hit = ratio(t.hit, g.base.hit);
  const lack = lacks(t, g.supports.find((s) => s.at === t.at), g.base, raw.colours);
  const lost = gone(t, g.base), broken = g.supports.filter((s) => s.at !== t.at && needs(s, lost)).map((s) => held.find((h) => h.at === s.at));
  const starved = lost.length ? (raw.skills || []).filter((s) => s.name !== g.name && needs(s, lost)).map((s) => name(s.name)) : [];
  // Уходит не только польза старой поддержки, но и соседних, которым без шока или поджога не сработать. Берём лучший случай каждой.
  const most = (h) => 1 + Math.max(0, h.best ?? h.all ?? 0) / 100, away = [...(old.best ? [old] : []), ...broken].reduce((k, h) => k * most(h), 1);
  const unseen = [old, ...broken].filter((h) => h.all == null && h.best == null).map((h) => h.name);
  const costs = price(t, g.base);
  if (broken.length) costs.push(`без этого перестанет работать ${broken.map((h) => `«${h.name}»`).join(", ")}`);
  if (starved.length) costs.push(`${starved.map((n) => `«${n}»`).join(", ")}: это умение больше не поможет ${starved.length > 1 ? "им" : "ему"} срабатывать`);
  const numb = t.numb && !g.supports.find((s) => s.at === t.at).numb ? (raw.skills || []).filter((s) => s.name !== g.name && (s.text || "").split(". ").some((x) => SHOCKED.test(x) && !/remov/i.test(x))) : [];
  let risk = 0;
  for (const s of numb) {
    const helps = raw.groups.find((x) => x.name === s.name)?.helps || 0;
    risk = Math.max(risk, helps);
    costs.push(`умение больше не электризует, и «${name(s.name)}» сработает реже${helps >= 1 ? `, а она даёт главному умению до ${Math.round(helps)}% урона` : ""}`);
  }
  // Чужая метка, которая без электризации не сработает, тоже уходит: вычитаем всё, что она даёт главному умению.
  const sure = Math.min(ratio(1 + all / 100, away), ratio(1 + hit / 100, away), ...(risk ? [ratio(1 + Math.min(all, hit) / 100, away * (1 + risk / 100))] : []));
  const limited = LIMITED.find(([re]) => re.test(t.text || ""))?.[1] || "", when = !!t.odd || SOMETIMES.test(t.text || "");
  return { at: t.at, id: t.id, name: name(t.name), family: t.family || t.name, tier: t.tier, instead: old.name, all, hit, gain: Math.min(all, hit), sure, costs, when, unseen, risk, limited, best: old.best, lack,
    clean: !costs.length && !when && !unseen.length && sure >= WORTH, broken: broken.map((h) => ({ name: h.name, best: h.best })), text: text(t) };
}
// «Не хочу терять» из настроек: размен, который это отнимает, не показываем вовсе.
const HELD = { speed: "Speed", flight: "ProjectileSpeedMod", arrows: "ProjectileCount", pierce: "PierceCount" };
const robs = (t, was, keep) => keep.some((k) => HELD[k] && (was[HELD[k]] || 0) - (t[HELD[k]] || 0) > (was[HELD[k]] || 0) * 0.005);
function verdict(g, options, blind) {
  if (!g.judged) return { tone: "calm", text: g.helps != null ? `Нужно ради усиления главного умения: с ним его урон больше на ${Math.round(g.helps)}%. По собственному урону его не сужу.` : g.attack ? "Обычный выстрел без умения. Советов по нему не даю." : g.herald ? "Урон этого вестника расчёт не видит: он срабатывает от убийств. Поэтому пользу поддержек сравнить не могу." : "Урона не наносит, поэтому пользу поддержек расчётом не сравнить." };
  const best = options[0];
  if (!best) return { tone: "good", text: blind.length ? "Уверенно менять нечего. Ниже есть замены, которые сравнить нельзя." : "Менять нечего: среди доступных поддержек заметно лучше нет." };
  if (best.clean) return { tone: "go", text: `Замени «${best.instead}» на «${best.name}»: урон больше на ${Math.round(best.sure)}%, потерь в расчёте не видно.` };
  return { tone: "doubt", text: "Бесплатных замен нет. Урон можно поднять, но за это придётся чем-то заплатить." };
}
function adviseGems(raw, keep = []) {
  if (!raw || raw.error) return raw;
  const groups = raw.groups.map((g) => {
    const held = g.supports.map((s) => current(s, g.base)), options = [], blind = [];
    // Сначала замены без потерь, потом те, о которых расчёт знает больше: условие он не учёл. Поддержка по условию работает не всегда, поэтому берём середину между худшим и лучшим. Ломающие соседнюю поддержку всегда в конце.
    const rank = (o) => (o.clean ? 1e3 : 0) - (o.broken.length || o.risk ? 1e3 : 0) + (o.sure + o.gain) / 2 - o.costs.length * 3 - (o.when ? 30 : 0);
    // Поддержка по условию на боссе срабатывает почти всегда: если с ней замена не даёт и трёх процентов, это не замена.
    const all = g.tries.filter((t) => !robs(t, g.base, keep)).map((t) => option(t, g, held, raw)).filter((o) => !o.lack.length && o.gain >= WORTH && o.sure >= (o.best ? WORTH : 1) && !(o.risk && o.gain < FEW)).sort((a, b) => rank(b) - rank(a) || b.gain - a.gain);
    for (const o of all) if (!o.unseen.length && !o.limited && options.length < SHOW && !options.some((x) => x.family === o.family)) options.push(o);
    // Пользы заменяемой поддержки расчёт не видит или новой не даёт стрелять подряд: сравнить нечего, поэтому это не совет, а справка. По одной на место.
    for (const o of all) if (!!o.unseen.length !== !!o.limited && !o.broken.length && !o.risk && !blind.some((x) => x.instead === o.instead || x.family === o.family) && !options.some((x) => x.family === o.family)) blind.push(o);
    return { group: g.group, name: name(g.name), main: !!g.main, level: g.level, shown: g.shown, judged: !!g.judged, held, options, blind, verdict: verdict(g, options, blind) };
  });
  return { groups: groups.sort((a, b) => b.main - a.main || b.judged - a.judged) };
}
module.exports = { adviseGems, price };
