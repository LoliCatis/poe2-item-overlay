"use strict";
const card = document.getElementById("card");
window.api.onResult(async (r) => {
  document.body.style.zoom = (r.scale || 100) / 100;
  card.style.setProperty("--o", `${r.opacity || 96}%`);
  card.className = "card";
  drawCard(card, r);
  await document.fonts.ready; // иначе высота посчитается по запасному шрифту
  // Буквы никогда не уменьшаем. Не помещается по высоте: сначала убираем пояснения к статам,
  // потом ставим две колонки, если они не закроют полэкрана, потом меняем статы на значки,
  // и только в конце показываем короткий вид.
  const tall = () => card.getBoundingClientRect().height > screen.availHeight;
  const fits = (cls) => { card.className = `card ${cls}`; return !tall() && card.getBoundingClientRect().width <= screen.availWidth * 0.5; };
  if (tall() && !["dense", "wide", "wide dense"].some(fits)) {
    drawCard(card, { ...r, strip: true });
    if (!fits("dense")) { drawCard(card, { ...r, brief: true }); if (!fits("")) card.className = "card dense brief"; }
  }
  const box = card.getBoundingClientRect();
  window.api.size(box.width, box.height);
});
