"use strict";
// Рисует цены рядом со строками. Слова и числа готовы, здесь только место.
const GAP = 14;
window.api.onLens(({ rows, width, note }) => {
  if (note) { const p = document.createElement("p"); p.className = "note"; p.textContent = note; return document.body.replaceChildren(p); }
  const made = rows.map((r) => {
    const tag = document.createElement("div"), price = document.createElement("b");
    tag.className = `tag ${r.kind}${r.best ? " best" : ""}`;
    price.textContent = (r.rough ? "≈ " : "") + r.text;
    tag.append(price);
    if (r.sub) { const s = document.createElement("small"); s.textContent = r.sub; tag.append(s); }
    tag.style.top = `${r.y + r.h / 2}px`;
    return tag;
  });
  document.body.replaceChildren(...made);
  // Справа от строки. Не влезает или закроет соседнюю строку справа: встаём слева.
  const taken = [];
  made.forEach((tag, i) => {
    const r = rows[i], w = tag.offsetWidth, right = r.x + r.w + GAP, left = r.x - GAP - w;
    const covers = (x) => [...rows.filter((_, j) => j !== i), ...taken].some((o) => Math.abs(o.y + o.h / 2 - r.y - r.h / 2) < tag.offsetHeight / 2 + o.h / 2 && x < o.x + o.w && o.x < x + w);
    const fits = (x) => x >= 0 && x + w <= width && !covers(x);
    tag.style.left = `${fits(right) || !fits(left) ? Math.max(0, Math.min(width - w, right)) : left}px`;
    taken.push({ x: parseFloat(tag.style.left), w, y: r.y + r.h / 2 - tag.offsetHeight / 2, h: tag.offsetHeight });
  });
});
