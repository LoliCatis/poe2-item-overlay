"use strict";
const card = document.getElementById("card");
window.api.onResult(async (r) => {
  document.body.style.zoom = (r.scale || 100) / 100;
  card.style.setProperty("--o", `${r.opacity || 96}%`);
  card.className = "card";
  drawCard(card, r);
  await document.fonts.ready; // иначе высота посчитается по запасному шрифту
  // Буквы никогда не уменьшаем. Не помещается по высоте: сначала убираем пояснения к статам,
  // потом ставим две колонки, если они не закроют полэкрана, потом убираем подробности и меняем статы на значки.
  const tall = () => card.getBoundingClientRect().height > screen.availHeight;
  const fits = (cls) => { card.className = `card ${cls}`; return !tall() && card.getBoundingClientRect().width <= screen.availWidth * 0.5; };
  if (tall() && !["dense", "wide", "wide dense"].some(fits)) {
    drawCard(card, { ...r, full: false });
    if (!["", "dense"].some(fits)) { drawCard(card, { ...r, full: false, strip: true }); card.className = "card dense"; }
  }
  card.classList.toggle("movable", !!r.moving);
  const box = card.getBoundingClientRect();
  window.api.size(box.width, box.height);
});
