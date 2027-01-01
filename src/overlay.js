"use strict";
const card = document.getElementById("card");
// Все начертания загружаем сразу, а не когда они впервые понадобятся карточке. Не загрузилось: покажем запасным шрифтом.
const fonts = Promise.allSettled([...document.fonts].map((f) => f.load()));
window.api.onResult(async (r) => {
  const from = performance.now();
  document.body.style.zoom = (r.scale || 100) / 100;
  card.style.setProperty("--o", `${r.opacity || 96}%`);
  card.className = "card";
  drawCard(card, r);
  const drawn = performance.now();
  await fonts; // иначе высота посчитается по запасному шрифту
  const loaded = performance.now();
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
  // Для журнала: сколько мс ждали шрифты и сколько рисовали.
  window.api.size(box.width, box.height, { fonts: Math.round(loaded - drawn), draw: Math.round(performance.now() - loaded + drawn - from) });
});
