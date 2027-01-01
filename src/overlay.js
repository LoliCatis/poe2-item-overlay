"use strict";
const card = document.getElementById("card");

function source(r) {
  if (r.compare?.exact) return `${r.exact.skill || "Основное умение"}, расчёт Path of Building. ${r.trust}`;
  if (r.exact?.busy) return "Считаю урон…";
  return `Точность низкая: ${r.exactNote ? r.exactNote[0].toLowerCase() + r.exactNote.slice(1) : "быстрая оценка по статам, не расчёт урона"}`;
}
function compareBlock(c = {}) {
  const box = el("div", `cmp ${c.verdict || ""}`);
  if (c.other) box.append(el("div", "which", `Вместо «${c.name}»`));
  if (c.where) box.append(el("div", "which", c.where));
  if (c.exact) box.append(exactLine(c.exact, c.brief || c.second));
  else if (c.text && !(c.other && c.text.startsWith("Надето"))) box.append(el("b", "", c.text));
  if (c.resists?.length && !c.second) {
    box.append(el("div", "change", null, ...c.resists.map((x) => el("span", `${x.key} ${x.to > x.from ? "up" : "down"}`, null,
      icon(x.key), el("s", "", `${x.from}%`), "→", el("strong", "", `${x.to}%`)))));
  }
  box.append(...specialLine(c));
  if (c.lost?.length && !c.brief && !c.exact) box.append(el("div", "lost", `Потеряешь: ${c.lost.join("; ")}`));
  return box;
}
function foot(r, brief) {
  const key = (k, text) => (k ? [el("span", "key", null, el("kbd", "", k), text)] : []);
  return el("div", "ask", null, ...key(puts(r) || r.worn ? "" : r.wearKey, r.slot === "jewel" ? "уже вставлен" : "уже на мне"), ...(r.worn ? [] : key(r.viewKey, brief ? "подробнее" : "короче")),
    ...((brief && !r.exact?.busy) || r.worn ? [] : [el("small", "", source(r))]),
    ...(r.stage ? [el("small", "", `Билд: ${r.stage.toLowerCase()}`)] : []),
    ...(r.fresh ? [el("small", r.fresh.old ? "old" : "", r.fresh.text)] : []));
}
function draw(r) {
  card.replaceChildren();
  if (r.error) return card.append(el("div", "error", r.error));
  const brief = r.brief && !r.worn;
  card.append(verdict(r));
  if (r.worn) {
    const title = r.worn !== "new" ? "Она уже отмечена надетой" : r.both ? `Понял, надеты оба: и «${r.both}»` : r.slot === "jewel" ? "Запомнил: он вставлен" : `Запомнил: она на тебе${r.instead ? ` вместо «${r.instead}»` : ""}`;
    const hint = r.worn === "new" && !r.both && r.left && r.instead ? `Снял «${r.left}»? Нажми ${r.wearKey} и на «${r.instead}»` : "Отменить можно в окне «Мой персонаж»";
    card.append(el("div", "onme", null, el("b", "", title), el("span", "", hint)));
  }
  if (!r.worn && puts(r) && r.wearKey) card.append(el("div", "need", null, el("kbd", "", r.wearKey), el("span", "", r.slot === "jewel" ? "Вставил? Нажми на нём в гнезде, и я запомню" : "Надел? Нажми на этой вещи, и я запомню")));
  if (r.potential && !r.worn) card.append(el("div", `hope ${r.potential.tone}`, null, el("b", "", r.potential.label), el("span", "", r.potential.why)));
  if (r.need && !r.worn && r.advice?.why !== r.need.toLowerCase()) card.append(el("div", "need", null, icon("lock"), el("span", "", r.need)));
  if (!r.worn && r.compare) card.append(compareBlock({ ...r.compare, brief }));
  if (!r.worn && r.compare?.other) card.append(compareBlock({ ...r.compare.other, other: true, second: true, brief }));
  card.append(brief ? statStrip(r.stats) : statList(r.stats));
  if (brief) return card.append(foot(r, true));
  const notes = [r.dps, ...r.notes].filter(Boolean);
  if (notes.length) card.append(el("div", "notes", null, ...notes.map((n) => el("div", "", n))));
  card.append(foot(r, false));
}
window.api.onResult(async (r) => {
  card.style.zoom = 1;
  draw(r);
  await document.fonts.ready; // иначе высота посчитается по запасному шрифту
  // Не помещается на экран: уменьшаем целиком, а не обрезаем низ.
  card.style.zoom = Math.min(1, screen.availHeight / card.getBoundingClientRect().height);
  window.api.size(card.getBoundingClientRect().height);
});
