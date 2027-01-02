"use strict";
// «Было и стало»: F4 на той же вещи до сферы или руны и после. Говорим, что в ней поменялось и стало ли лучше.
const { copy, again, alike } = require("./seen");
const { weigh } = require("./exact");
const { bar } = require("./advice");

const LATELY = 30 * 60e3; // похожую, но не точно ту же вещь узнаём, только пока прошлый взгляд на неё недавний
const val = (m) => JSON.stringify(m.values?.length ? m.values : m.value), kind = (m) => `${m.rune ? "руна " : ""}${m.ref}`, full = (m) => `${kind(m)} ${val(m)}`;
// Убираем из двух списков совпавшее по ключу. Одинаковых свойств на вещи бывает два, поэтому вычёркиваем по одному.
function leftovers(a, b, key) {
  const rest = [...b], pairs = [], only = [];
  for (const x of a) { const i = rest.findIndex((y) => key(y) === key(x)); if (i < 0) only.push(x); else pairs.push([x, rest.splice(i, 1)[0]]); }
  return { only, rest, pairs };
}
// Магическая получила ещё одно свойство или стала с ним редкой: имя другое, а всё прежнее на месте.
// Сфера добавляет одно свойство (в тексте до двух строк). Прибавилось больше или прежних свойств не было вовсе: это может быть чужая вещь, и мы молчим.
const room = (x) => x.affixes && x.affixes.prefix + x.affixes.suffix, lines = (x) => x.mods.filter((m) => !m.rune).length + (x.unknown || []).length;
function grown(a, b) {
  const low = (t) => (t || "").toLowerCase(), more = lines(b) - lines(a);
  if (a.rarity !== "magic" || !["magic", "rare"].includes(b.rarity) || a.slot !== b.slot || !a.props?.ilvl || a.props.ilvl !== b.props?.ilvl) return false;
  if (["str", "dex", "int"].some((k) => (a.requires?.[k] || 0) !== (b.requires?.[k] || 0))) return false;
  const named = b.rarity === "rare" ? b.base && low(a.name).includes(low(b.base)) : low(b.name).includes(low(a.name));
  if (!named || !lines(a) || more < 1 || more > 2 || (room(a) && room(b) && room(b) - room(a) !== 1)) return false;
  return !leftovers(a.mods, b.mods, full).only.length && !leftovers(a.unknown || [], b.unknown || [], String).only.length;
}
// Что в вещи стало другим. null: ничего. Тексты берём с самой вещи.
function diff(old, now) {
  const first = leftovers(old.mods, now.mods, full), second = leftovers(first.only, first.rest, kind), said = (m) => `${m.text}${m.rune ? " (руна)" : ""}`, digits = (t) => (String(t).match(/\d+(?:[.,]\d+)?/g) || []).join("–");
  const lost = leftovers(old.unknown || [], now.unknown || [], String), gone = [...second.only.map(said), ...lost.only], came = [...second.rest.map(said), ...lost.rest];
  const moved = second.pairs.map(([a, b]) => ({ text: said(b), from: digits(a.text) }));
  const q = [old.props?.quality || 0, now.props?.quality || 0];
  if (q[0] !== q[1]) moved.push({ text: `Качество ${q[1]}%`, from: String(q[0]) });
  if (old.sockets != null && now.sockets != null && !old.socketsUnread && !now.socketsUnread && old.sockets !== now.sockets) moved.push({ text: `Гнёзд: ${now.sockets}`, from: String(old.sockets) });
  if (now.corrupted && !old.corrupted) came.push("Осквернена, сферами больше не изменить");
  return gone.length || came.length || moved.length ? { gone, came, moved } : null;
}
// ask: цена торговца. Вещь с ценой это чужая находка, а не белая вещь игрока после сферы: её узнаём только по имени.
// Прошлый взгляд на эту же вещь, если с тех пор она изменилась. Записи разных версий не сравниваем: программа могла просто научиться читать свойство.
// Не уверены, что вещь та же, значит ответа нет. Редкую выдаёт имя с числами. Магические и уникальные бывают одинаковыми,
// поэтому им нужен недавний взгляд, а другое качество или гнёзда скорее значат вторую такую же. Обычные друг от друга не отличить совсем.
function previous(seen, item, now = Date.now(), ask = null) {
  if (!item?.slot || item.unidentified || item.rarity === "normal") return null;
  const rare = item.rarity === "rare", near = (s) => now - s.time < LATELY;
  const same = (s) => s.item.rarity !== "normal" && ((rare || near(s)) && (copy(s.item, item) || again(s.item, item)) || (near(s) && (alike(s.item, item) || (!ask && grown(s.item, item)))));
  const s = seen.filter((x) => x.item.slot === item.slot && !x.item.unidentified && same(x)).sort((a, b) => b.time - a.time)[0];
  if (!s || s.item.v !== item.v) return null;
  // Страница сайта гнёзд не показывает: в записи с неё ноль значит «не знаю».
  const change = diff(s.sheet ? { ...s.item, socketsUnread: true } : s.item, item);
  return change && (rare || change.gone.length || change.came.length) ? { old: s.item, change } : null;
}
const WORDS = { better: ["Стало лучше", "top"], worse: ["Стало хуже", "trash"], trade: ["В чём-то лучше, в чём-то хуже", "mid"], same: ["Для тебя почти то же", "mid"], soon: ["Пригодится после кампании", "top"], late: ["Станет хуже после кампании", "trash"] };
// e: новый вид против прежнего на том же месте. missed: новые свойства, которых движок не понял.
function verdict(e, { focus, min }, missed = []) {
  const lost = e.broken.length ? `не хватит ${e.broken.join(" и ")}` : bar(e).hard, now = weigh(e, focus, min), then = e.later ? weigh({ ...e.later, broken: [] }, focus, min) : now, sure = lost || !missed.length;
  // Запас сопротивлений сейчас не виден, а после кампании игра снимет часть.
  const kind = lost ? "worse" : now === then || then === "same" ? now : now === "same" ? { better: "soon", worse: "late" }[then] || "trade" : "trade";
  // Часть свойств не посчитана: твёрдого ответа не даём.
  const [word, tone] = WORDS[kind], label = sure ? word : kind === "same" ? "Не могу сказать, лучше ли стало" : `Скорее ${word[0].toLowerCase()}${word.slice(1)}`;
  return { label, tone, why: [lost, missed.length && `не посчитано: ${missed.join("; ")}`].filter(Boolean).join(". "), e: { damage: e.damage, life: e.life, later: e.later ? { life: e.later.life } : null } };
}
module.exports = { previous, diff, grown, verdict, LATELY };
