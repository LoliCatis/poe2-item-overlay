"use strict";
const factList = (r) => el("div", "block facts", null, ...r.facts.map((t) => el("div", "", t)));
// Карточка поверх игры. Ещё её рисует окно настроек как образец.
function compareBlock(c) {
  const parts = [];
  if (c.other || c.where || c.rows) parts.push(el("h3", "", c.where || `Вместо «${c.name}»`));
  if (!c.exact && c.text && !/^(Надето|Это сейчас)/.test(c.text)) parts.push(el("div", c.verdict, null, el("b", "line", c.text)));
  parts.push(...changeTables(c), ...warnings(c));
  const real = parts.filter(Boolean);
  return real.length ? el("div", "block", null, ...real) : null;
}
// Второе кольцо коротко: главное уже сказано про первое.
function otherBlock(c) {
  if (!c.exact) return el("div", "block other", null, el("h3", "", `Вместо «${c.name}»`), c.text && !/^Надето/.test(c.text) ? el("span", "", c.text) : null);
  const title = c.where || `Вместо «${c.name}»`;
  const part = (name, n) => el("span", trend(n), null, `${name} `, el("b", "", percent(n)));
  return el("div", "block other", null, el("h3", "", title), part("урон", c.exact.damage), part("живучесть", c.exact.life));
}
function keys(r, brief) {
  const key = (k, text) => (k ? el("span", "key", null, el("kbd", "", k), text) : null);
  return el("div", "keys", null, key(puts(r) || r.worn ? "" : r.wearKey, r.slot === "jewel" ? "уже вставлен" : "уже на мне"), r.worn ? null : key(r.viewKey, brief ? "подробнее" : "короче"));
}
function drawCard(card, r) {
  const layout = el("div", "cols"), a = el("div", "col"), b = el("div", "col");
  card.replaceChildren(layout);
  layout.append(a, b);
  if (r.error) { a.append(el("div", "error", r.error)); return; }
  const brief = r.brief && !r.worn, c = !r.worn && r.compare;
  a.append(el("div", "name", null, el("b", r.rarity || "", r.name), r.base && r.base !== r.name ? el("span", "", r.base) : null), verdict(r, !r.worn && !r.advice && /^Это сейчас/.test(r.compare?.text || "") ? el("span", "why-not", "Сейчас на тебе") : null));
  if (r.worn) {
    const title = r.worn !== "new" ? "Она уже отмечена надетой" : r.both ? `Понял, надеты оба: и «${r.both}»` : r.slot === "jewel" ? "Запомнил: он вставлен" : `Запомнил: она на тебе${r.instead ? ` вместо «${r.instead}»` : ""}`;
    const hint = r.worn === "new" && !r.both && r.left && r.instead ? `Снял «${r.left}»? Нажми ${r.wearKey} и на «${r.instead}»` : "Отменить можно в окне «Мой персонаж»";
    a.append(el("div", "block good", null, el("h3", "said", title), el("span", "", hint)));
  }
  if (c?.exact) a.append(hero(c.exact));
  if (!r.worn && puts(r) && r.wearKey) a.append(el("div", "block need", null, el("kbd", "", r.wearKey), el("span", "", r.slot === "jewel" ? "Вставил? Нажми на нём в гнезде, и я запомню" : "Надел? Нажми на этой вещи, и я запомню")));
  if (r.need && !r.worn && r.advice?.why !== r.need.toLowerCase()) a.append(el("div", "block need", null, icon("lock"), el("span", "warn", r.need)));
  if (r.facts && !brief) a.append(factList(r));
  if (c && !brief) { const box = compareBlock(c); if (box) a.append(box); }
  if (c && brief) { const w = warnings(c, true); if (w.length) a.append(el("div", "block", null, ...w)); }
  if (c?.other) a.append(otherBlock(c.other));
  if (r.potential && !r.worn) a.append(el("div", `block hope ${r.potential.tone}`, null, el("b", "", r.potential.label), el("span", "", upper(r.potential.why))));
  if (brief || r.strip) b.append(statStrip(r.stats));
  else b.append(...statList(r.stats).filter(Boolean));
  const notes = brief || r.strip ? [] : [r.dps, ...(r.notes || [])].filter(Boolean);
  if (notes.length) b.append(el("div", "junk", null, ...notes.map((n) => el("div", "", n))));
  const g = r.guide;
  layout.after(el("div", "foot", null, keys(r, brief), r.worn || !r.sure || r.waiting ? null : sureLine(r.sure),
    g && !brief ? el("div", "extra", guideLine(g)) : null, g?.borrowed ? el("div", "warn", BORROWED) : null, r.fresh?.old ? el("div", "warn", r.fresh.text) : null));
}
