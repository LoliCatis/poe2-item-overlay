"use strict";
const card = document.getElementById("card");

function compareBlock(c = {}, advice) {
  const box = el("div", `cmp ${c.verdict || ""}`);
  // «Лучше надетой» и так написано строкой ниже.
  const repeat = c.text && /^(лучше надетой|хуже надетой|примерно как надетая)$/.test(advice?.why);
  if (advice) box.append(el("div", `advice ${advice.tone}`, null, el("b", "", advice.label), el("span", "", repeat ? "" : advice.why)));
  if (c.text) box.append(el("b", "", c.text));
  if (c.resists?.length) {
    box.append(el("div", "change", null, ...c.resists.map((x) => el("span", `${x.key} ${x.to > x.from ? "up" : "down"}`, null,
      icon(x.key), el("s", "", `${x.from}%`), "→", el("strong", "", `${x.to}%`)))));
  }
  if (c.lost?.length) box.append(el("div", "lost", `Потеряешь: ${c.lost.join("; ")}`));
  return box;
}
function draw(r) {
  card.replaceChildren();
  if (r.error) return card.append(el("div", "error", r.error));
  card.append(verdict(r));
  if (r.worn) card.append(el("div", "onme", null, el("b", "", "Запомнил: она на тебе"), el("span", "", `Ошибся? Нажми ${r.key} ещё раз`)));
  if (r.need && !r.worn) card.append(el("div", "need", null, icon("lock"), el("span", "", r.need)));
  if (!r.worn && (r.compare || r.advice)) card.append(compareBlock(r.compare || {}, r.advice));
  card.append(statList(r.stats));
  const notes = [r.dps, ...r.notes].filter(Boolean);
  if (notes.length) card.append(el("div", "notes", null, ...notes.map((n) => el("div", "", n))));
  if (r.key && !r.worn) card.append(el("div", "ask", null, el("kbd", "", r.key), el("span", "", "Она уже на тебе? Нажми ещё раз")));
}
window.api.onResult(async (r) => {
  draw(r);
  await document.fonts.ready; // иначе высота посчитается по запасному шрифту
  window.api.size(card.getBoundingClientRect().height);
});
