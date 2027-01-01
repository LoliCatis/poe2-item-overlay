"use strict";
const card = document.getElementById("card");

function source(r) {
  if (r.compare?.exact) return `Расчёт Path of Building, ${r.exact.skill || "основное умение"}`;
  if (r.exact?.busy) return "Считаю урон…";
  return r.exactNote || "Быстрая оценка, не расчёт урона";
}
function compareBlock(c = {}) {
  const box = el("div", `cmp ${c.verdict || ""}`);
  if (c.other) box.append(el("div", "which", `Вместо «${c.name}»`));
  if (c.exact) box.append(exactLine(c.exact));
  else if (c.text && !(c.other && c.text.startsWith("Надето"))) box.append(el("b", "", c.text));
  if (c.resists?.length) {
    box.append(el("div", "change", null, ...c.resists.map((x) => el("span", `${x.key} ${x.to > x.from ? "up" : "down"}`, null,
      icon(x.key), el("s", "", `${x.from}%`), "→", el("strong", "", `${x.to}%`)))));
  }
  if (c.lost?.length && !c.brief) box.append(el("div", "lost", `Потеряешь: ${c.lost.join("; ")}`));
  return box;
}
function foot(r, brief) {
  const key = (k, text) => (k ? [el("span", "key", null, el("kbd", "", k), text)] : []);
  return el("div", "ask", null, ...key(r.wearKey, "уже на мне"), ...(r.worn ? [] : key(r.viewKey, brief ? "подробнее" : "короче")),
    ...(brief && !r.exact?.busy ? [] : [el("small", "", source(r))]),
    ...(r.stage ? [el("small", "", `Билд: ${r.stage.toLowerCase()}`)] : []),
    ...(r.fresh ? [el("small", r.fresh.old ? "old" : "", r.fresh.text)] : []));
}
function draw(r) {
  card.replaceChildren();
  if (r.error) return card.append(el("div", "error", r.error));
  const brief = r.brief && !r.worn;
  card.append(verdict(r));
  if (r.worn) card.append(el("div", "onme", null, el("b", "", r.worn === "new" ? `Запомнил: она на тебе${r.instead ? ` вместо «${r.instead}»` : ""}` : "Она уже отмечена надетой"), el("span", "", "Отменить можно в окне «Мой персонаж»")));
  if (r.need && !r.worn && r.advice?.why !== r.need.toLowerCase()) card.append(el("div", "need", null, icon("lock"), el("span", "", r.need)));
  if (!r.worn && r.compare) card.append(compareBlock({ ...r.compare, brief }));
  if (!r.worn && r.compare?.other) card.append(compareBlock({ ...r.compare.other, other: true, brief }));
  card.append(brief ? statStrip(r.stats) : statList(r.stats));
  if (brief) return card.append(foot(r, true));
  const notes = [r.dps, ...r.notes].filter(Boolean);
  if (notes.length) card.append(el("div", "notes", null, ...notes.map((n) => el("div", "", n))));
  card.append(foot(r, false));
}
window.api.onResult(async (r) => {
  draw(r);
  await document.fonts.ready; // иначе высота посчитается по запасному шрифту
  window.api.size(card.getBoundingClientRect().height);
});
