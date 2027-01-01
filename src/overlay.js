"use strict";
const card = document.getElementById("card");
// Текст вещи приходит извне, поэтому только textContent.
function el(tag, cls, text, ...kids) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  e.append(...kids);
  return e;
}
function draw(r) {
  card.replaceChildren();
  if (r.error) return card.append(el("div", "error", r.error));
  const head = el("header", r.grade, null, el("b", "", r.label));
  if (r.score != null) head.append(el("span", "", r.score, el("small", "", " из 100")));
  const about = el("div", "about", null, el("strong", "", r.name));
  const line = [r.base, ...r.facts].filter(Boolean).join(", ");
  if (line) about.append(el("div", "", line));
  const list = el("ul");
  for (const s of r.stats) {
    const li = el("li", s.grade, null, el("div", "", s.text), el("em", "", s.label));
    const fill = el("div");
    fill.style.width = `${s.fill}%`;
    li.append(el("div", s.fill ? "bar" : "", null, ...(s.fill ? [fill] : [])), el("i", "", s.why));
    list.append(li);
  }
  card.append(head, about, list);
  if (r.notes.length) card.append(el("div", "notes", null, ...r.notes.map((n) => el("div", "", n))));
}
window.api.onResult((r) => {
  draw(r);
  window.api.size(card.getBoundingClientRect().height);
});
