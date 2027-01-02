"use strict";
// Где встать карточке. Экран и память игры мы не читаем, поэтому место подсказки только прикидываем от курсора.
const SPOTS = { tooltip: "Возле подсказки игры", cursor: "Возле курсора", left: "Слева", right: "Справа", fixed: "Моё место" };
const EDGE = 12, GAP = 24;
// Подсказка встаёт над вещью или под ней и шириной бывает до 700 точек на экране высотой 1080.
const HALF = 350;
// У путевого камня она почти вдвое шире и начинается сразу за ним, поэтому карточку ставим за её дальний край.
const WIDE = 880;
const clamp = (v, lo, hi) => Math.round(Math.max(lo, Math.min(hi, v)));

// at: курсор, area: рабочая часть экрана, pin: своё место в долях экрана.
function spotOf({ spot, pin }, at, area, width, height, wide = false) {
  const w = Math.min(width, area.width - 2 * EDGE), h = Math.min(height, area.height);
  const lo = area.x + EDGE, hi = area.x + area.width - w - EDGE, onRight = at.x > area.x + area.width / 2;
  let x, y = at.y - h / 2;
  if (spot === "left") x = lo;
  else if (spot === "right") x = hi;
  else if (spot === "fixed" && pin) { x = area.x + pin.x * area.width; y = area.y + pin.y * area.height; }
  else {
    const away = spot === "cursor" ? GAP : Math.round((wide ? WIDE : HALF) * Math.max(1, area.height / 1080)) + EDGE;
    // Встаём с той стороны, где больше места. Не помещается рядом с подсказкой, уходим к самому краю.
    x = onRight ? at.x - away - w : at.x + away;
  }
  return { x: clamp(x, lo, hi), y: clamp(y, area.y, area.y + area.height - h), width: w, height: h };
}
const cleanPin = (p) => (p && Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: Math.max(0, Math.min(1, p.x)), y: Math.max(0, Math.min(1, p.y)) } : null);
module.exports = { SPOTS, spotOf, cleanPin };
