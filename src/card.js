"use strict";
// Карточка поверх игры. Ещё её рисует окно настроек как образец.
// Порядок всегда один: что за вещь, что с ней делать, главные числа, что изменится, свойства. Объяснения открывает F7.
const factList = (r) => el("div", "block facts", null, ...r.facts.map((t) => el("div", "", t)));
const ROWS = 3; // столько плюсов и минусов видно без подробностей

function head(r) {
  const of = r.meters ? (r.slot === "charm" ? null : "Основа") : r.slot === "jewel" ? null : "Статы", known = of && r.grade !== "unknown" && !r.loot;
  const rank = known ? el("span", `rank ${r.grade}`, null, pips(r.grade), `${of} ${(r.meters ? BASE_WORD : STATS_WORD)[r.grade]}`) : null;
  const on = r.mine || r.worn ? el("span", "on", r.slot === "jewel" ? "Вставлен" : "Надето") : null;
  return el("div", "name", null, el("b", r.rarity || "", r.name), r.base && r.base !== r.name ? el("span", "", r.base) : null, rank || on ? el("div", "tags", null, rank, on) : null);
}
// Совет для карточки. Проценты урона и живучести стоят ниже крупно, поэтому под советом пишем, вместо чего надевать.
const NUMBERS = /^(урон [+−]\d+%(, )?)?(живучесть [+−]\d+%)?$/;
function answer(r, c) {
  if (r.worn) {
    const what = r.slot === "jewel" ? "он вставлен" : "она на тебе";
    const why = r.worn !== "new" ? "Она уже отмечена надетой" : r.both ? `Надеты оба: и «${r.both}»` : `Теперь ${what}${r.instead ? ` вместо «${r.instead}»` : ""}`;
    return { label: r.worn === "new" ? "Запомнил" : "Уже знаю", tone: "good", why };
  }
  if (!r.advice) return { label: r.label, tone: r.grade, why: "" };
  const bare = NUMBERS.test(r.advice.why), e = c?.exact;
  if (bare && e && r.advice.label === "Спорная замена") return { ...r.advice, why: e.life < 0 ? "Урона больше, но выживать труднее. Решать тебе" : "Выживать легче, но урона меньше. Решать тебе" };
  if (bare && e && c.name && r.advice.tone === "trash") return { ...r.advice, why: `Оставь «${c.name}»` };
  // Строки сравнения флаконов идут ниже с числами, поэтому совет их не пересказывает.
  if (r.meters && c?.rows && c.name && (c.rows.length || c.special?.length)) {
    const why = { "Спорная замена": "В чём-то лучше, в чём-то хуже. Решать тебе", "Хуже надетой": `Оставь «${c.name}»`, "Похоже, хуже": `Оставь «${c.name}»`, "Вероятно хуже": `Оставь «${c.name}»`, "Надень": `Вместо «${c.name}»` }[r.advice.label];
    if (why) return { ...r.advice, why };
  }
  const instead = c?.exact && c.name ? `${r.slot === "jewel" ? "Вместо" : "Вместо надетого:"} «${c.name}»` : c?.exact && c.where || "";
  return bare && instead ? { ...r.advice, why: instead } : r.advice;
}
// Крупные числа флакона и оберега. Второй раз словами их не повторяем.
function meterBlock(m) {
  const top = m.big ? el("div", "amount", null, icon(m.icon), el("strong", "", m.big), el("span", "", m.unit))
    : el("div", "amount text", null, icon(m.icon), el("div", "", null, el("b", "", m.title), el("span", "", m.sub)));
  const bar = m.share ? el("div", "share", null, el("div", "gauge", null, el("i", "")), el("span", "", `${m.share}% ${m.of}`)) : null;
  if (bar) bar.querySelector("i").style.width = `${Math.min(100, m.share)}%`;
  return el("div", `meters ${m.icon}`, null, top, bar, el("div", "cells", null, ...m.cells.map((c) => el("div", "", null, icon(c.icon), el("b", "", c.value), el("span", "", c.name)))));
}
function compareBlock(c, full, why) {
  const parts = [], title = !c.exact && (c.where || (c.rows && c.name && !/^(Вместо|Оставь)/.test(why) ? `Вместо «${c.name}»` : ""));
  if (title) parts.push(el("h3", "", title));
  if (!c.exact && c.text && !/^(Надето|Это сейчас)/.test(c.text)) parts.push(el("div", c.verdict, null, el("b", "line", c.text)));
  parts.push(...(full ? changeTables(c) : [shortChanges(c)]), ...warnings(c, !full));
  const real = parts.filter(Boolean);
  return real.length ? el("div", "block", null, ...real) : null;
}
// Самое заметное без таблицы: потери никогда не прячем целиком, остаток честно считаем.
function shortChanges(c) {
  // Урон по боссу отдельно, только если он меняется иначе, чем обычный.
  const rows = changes(c).filter((r) => r.name !== "Урон по боссу" || Math.abs(r.good - (c.exact?.damage || 0)) >= 2), up = rows.filter((r) => r.good > 0), down = rows.filter((r) => r.good < 0), rest = Math.max(0, up.length - ROWS) + Math.max(0, down.length - ROWS);
  const line = (tone) => (r) => el("li", tone, null, icon(r.icon), el("span", "", r.name), el("b", "", r.by || r.to), el("small", "", `${r.from} → ${r.to}`));
  const said = (tone, t) => el("li", `${tone} text`, null, icon("other"), el("span", "", t));
  const list = [...down.slice(0, ROWS).map(line("down")), ...gone(c).map((t) => said("down", t)), ...up.slice(0, ROWS).map(line("up")), ...(c.gained || []).map((t) => said("up", `Появится: ${t}`))];
  return list.length ? el("ul", "moves", null, ...list, rest ? el("li", "more", `и ещё ${rest}`) : null) : null;
}
// Второе кольцо коротко: главное уже сказано про первое.
function otherBlock(c) {
  if (!c.exact) return el("div", "block other", null, el("h3", "", `Вместо «${c.name}»`), c.text && !/^Надето/.test(c.text) ? el("span", "", c.text) : null);
  const part = (name, n) => el("span", trend(n), null, `${name} `, el("b", "", percent(n)));
  return el("div", "block other", null, el("h3", "", c.where || `А если вместо «${c.name}»`), part("урон", c.exact.damage), part("живучесть", c.exact.life));
}
const nextBlock = (x) => el("div", "block hope", null, el("b", "good", "Следующее улучшение"), el("span", "", x.next.text));
function keys(r, full) {
  const key = (k, text) => (k ? el("span", "key", null, el("kbd", "", k), text) : null), idle = r.worn || r.error || r.moving;
  return el("div", "keys", null, key(puts(r) || r.mine || idle || r.loot ? "" : r.wearKey, r.slot === "jewel" ? "уже вставлен" : "уже на мне"), idle || r.loot ? null : key(r.viewKey, full ? "короче" : "подробнее"));
}
function drawCard(card, r) {
  const layout = el("div", "cols"), a = el("div", "col"), b = el("div", "col");
  card.replaceChildren(layout);
  layout.append(a, b);
  if (r.moving) layout.before(el("div", "drag", "Тащи меня мышью, потом нажми «Готово» в окне"));
  if (r.error) { a.append(el("div", "error", r.error)); return; }
  const full = !!r.full && !r.worn, c = !r.worn && !r.mine && r.compare;
  const add = (to, ...list) => to.append(...list.filter(Boolean));
  const said = answer(r, c);
  add(a, head(r), verdictBox(r.icon || r.slot, said));
  if (c?.exact) add(a, hero(c.exact));
  if (r.meters) add(a, meterBlock(r.meters));
  if (r.worn === "new") add(a, el("div", "block", r.left && r.instead && !r.both ? `Снял «${r.left}»? Нажми ${r.wearKey} и на «${r.instead}»` : "Отменить можно в окне «Мой персонаж»"));
  if (!r.worn && puts(r) && r.wearKey) add(a, el("div", "block need", null, el("kbd", "", r.wearKey), el("span", "", r.slot === "jewel" ? "Вставил? Нажми на нём в гнезде, и я запомню" : "Надел? Нажми на этой вещи, и я запомню")));
  if (r.need && !r.worn && r.advice?.why !== r.need.toLowerCase()) add(a, el("div", "block need", null, icon("lock"), el("span", "warn", r.need)));
  if (c) add(a, compareBlock(c, full, said.why), c.other && otherBlock(c.other));
  if (r.facts?.length && (full || r.loot)) add(a, factList(r));
  if (r.strip) add(b, statStrip(r.stats));
  else if ((full && !r.meters) || r.loot) add(b, ...statList(r.stats, !r.mine));
  else if (!r.worn) add(b, ...statLines(r.stats));
  const notes = full ? [r.dps, ...(r.notes || [])].filter(Boolean) : [];
  if (notes.length) add(b, el("div", "junk", null, ...notes.map((n) => el("div", "", n))));
  if (r.next && !r.worn && (r.mine || full)) add(b, nextBlock(r));
  if (r.potential && !r.worn && (full || r.mine || r.advice?.tone !== "trash")) add(b, el("div", "block hope", null, el("b", r.potential.tone, r.potential.label), el("span", "", upper(r.potential.why))));
  const g = r.guide, sure = r.worn || r.waiting || !r.sure || (!full && r.sure.level === "high") ? null : sureLine(r.sure);
  layout.after(el("div", "foot", null, sure, keys(r, full),
    g && full ? el("div", "extra", guideLine(g)) : null, g?.borrowed && !r.loot && !r.meters ? el("div", "warn", BORROWED) : null, r.fresh?.old && !r.loot ? el("div", "warn", r.fresh.text) : null));
}
