"use strict";
// Советы по дереву: куда вложить следующие очки и какие взятые таланты почти ничего не дают.
const { gain } = require("./exact");
const { passive: name, stats } = require("./passives");

const SHOW = 8, CHEAP = 4, WEAK = 0.5;
const QUEST_POINTS = 24, CAMPAIGN_LEVEL = 65; // столько очков дают задания кампании к её концу
// Работает не всегда: от состояния врага, фляги, недавнего действия. Движок такую пользу может не посчитать или завысить.
const SOMETIMES = /\b(if|while|when|whenever|recently|against|during|for each|for every|per|chance|on (hit|kill)|shock|ignit|freez|chill|electrocut|pin|stun|bleed|poison|flask|charm|culling|mark|exposure|break|presence|duration|triggers?|grants skill)/i;
const condition = (t) => {
  const all = (t.text || []).join("\n");
  return /enem(y|ies) you mark|marked enem/i.test(all) ? "только по помеченным врагам" : SOMETIMES.test(all) ? "работает по условию, прочитай описание" : "";
};
const view = (t) => ({ id: t.id, name: name(t), points: t.points, damage: t.damage, hit: t.hit, boss: t.boss, life: t.life, odd: !!t.odd, after: t.after || "", when: condition(t), stats: stats(t.text || []) });

// Если по дороге уже лежит полезный талант, считаем только то, что даёт остаток пути.
function rest(t, all, each) {
  const via = (t.via || []).map((id) => all.find((x) => x.id === id)).filter((v) => v && v.points < t.points && each(v) > 0).sort((a, b) => b.points - a.points)[0];
  if (!via) return t;
  const left = (a, b) => (a == null || b == null ? a : ((1 + a / 100) / (1 + b / 100) - 1) * 100);
  return { ...t, after: name(via), points: t.points - via.points, damage: left(t.damage, via.damage), boss: left(t.boss, via.boss), hit: left(t.hit, via.hit), hitBoss: left(t.hitBoss, via.hitBoss), life: left(t.life, via.life) };
}
function adviseTree(tree, focus, level = 0) {
  if (!tree || tree.error) return tree;
  // Добивание и прочее по условию на боссе не работает, а пользу по помеченному врагу даёт только метка,
  // поэтому берём меньшую из прибавок урона.
  const each = (t) => gain({ damage: Math.min(...[t.damage, t.boss, t.hit, t.hitBoss].filter((n) => n != null)), life: t.life }, focus) / t.points;
  const usable = tree.take.filter((t) => !t.broken.length);
  const take = usable.map((t) => rest(t, usable, each)).filter((t) => each(t) > 0.05).sort((a, b) => each(b) - each(a) || a.id - b.id).slice(0, SHOW).map(view);
  const idle = (t) => t.points <= CHEAP && !t.others.length && !t.broken.length && [t.damage, t.boss || 0, t.hit || 0, t.hitBoss || 0, t.life].every((n) => Math.abs(n) < WEAK);
  // Снимать советуем, только если движок понял всё, польза не зависит от условий и её нет ни на враге, ни на боссе.
  const unsure = (t) => t.odd || condition(t);
  const weak = tree.taken.filter((t) => idle(t) && !t.other && !unsure(t)).sort((a, b) => b.points - a.points || a.id - b.id).map(view);
  const unknown = tree.taken.filter((t) => t.odd || (idle(t) && unsure(t))).map(name);
  const total = level >= CAMPAIGN_LEVEL ? level - 1 + QUEST_POINTS : null;
  return { used: tree.used, total, free: total && Math.max(0, total - tree.used), take, weak, unknown };
}
module.exports = { adviseTree, condition };
