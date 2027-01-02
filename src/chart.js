"use strict";
// Рисунок дерева вокруг плана: колёсико приближает, мышью можно тянуть, нажатие на узел открывает его описание.
const chart = { id: -1, data: null, svg: null, box: null, view: "near", key: "", picked: null };
const SIZE = { Notable: 58, Keystone: 78, Socket: 52 };
const make = (tag, attrs, ...kids) => { const e = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); e.append(...kids); return e; };
function buildChart(data, pick) {
  const { nodes, lines } = data, roads = make("g", { class: "roads" }), dots = make("g", { class: "dots" }), marks = make("g", { class: "marks" });
  for (const [a, b, r, turn] of lines) {
    const p = nodes[a], q = nodes[b];
    roads.append(make("path", { d: `M${p.x} ${p.y}${r ? `A${r} ${r} 0 0 ${turn} ` : "L"}${q.x} ${q.y}` }));
  }
  nodes.forEach((n, i) => { const c = make("circle", { cx: n.x, cy: n.y, r: SIZE[n.type] || 32 }); c.dataset.i = i; dots.append(c); });
  const svg = make("svg", { class: "chart", role: "img", "aria-label": "Часть дерева талантов: взятое, следующий талант и путь дальше" }, roads, dots, marks);
  let from = null, moved = false;
  const scale = () => chart.box.w / svg.clientWidth;
  svg.addEventListener("pointerdown", (e) => { from = { x: e.clientX, y: e.clientY, box: chart.box }; moved = false; });
  svg.addEventListener("pointermove", (e) => {
    if (!from) return;
    const dx = e.clientX - from.x, dy = e.clientY - from.y;
    if (!moved && Math.hypot(dx, dy) < 5) return;
    if (!moved) svg.setPointerCapture(e.pointerId);
    moved = true;
    look({ ...from.box, x: from.box.x - dx * scale(), y: from.box.y - dy * scale() });
  });
  const stop = () => { from = null; };
  svg.addEventListener("pointerup", stop); svg.addEventListener("pointercancel", stop); svg.addEventListener("pointerleave", stop);
  svg.addEventListener("click", (e) => { const i = e.target.dataset?.i; if (!moved && i !== undefined) pick(nodes[i]); });
  svg.addEventListener("wheel", (e) => {
    e.preventDefault();
    const b = chart.box, w = Math.max(900, Math.min(30000, b.w * (e.deltaY > 0 ? 1.2 : 1 / 1.2))), k = w / b.w, r = svg.getBoundingClientRect();
    const px = b.x + ((e.clientX - r.left) / r.width) * b.w, py = b.y + ((e.clientY - r.top) / r.height) * b.h;
    look({ x: px - (px - b.x) * k, y: py - (py - b.y) * k, w, h: b.h * k });
  }, { passive: false });
  return svg;
}
function look(box) {
  const zoomed = chart.box?.w !== box.w;
  chart.box = box;
  chart.svg.setAttribute("viewBox", `${box.x} ${box.y} ${box.w} ${box.h}`);
  if (zoomed) pins();
}
// Цифры шагов одного размера на экране при любом приближении. Соседние, которые иначе слиплись бы, показываем одной: «3–6».
function pins() {
  const unit = chart.box.w / (chart.svg.clientWidth || 600), groups = [];
  (chart.steps || []).forEach((s, i) => {
    const n = chart.data.nodes.find((x) => x.id === s.id), r = Math.max(SIZE[n?.type] || 32, 13 * unit);
    if (!n) return;
    const near = groups.at(-1);
    if (near && i > 1 && Math.hypot(near.x - n.x, near.y - n.y) < near.r * 2.1) near.to = i + 1; else groups.push({ x: n.x, y: n.y, r, from: i + 1, to: i + 1 });
  });
  chart.svg.children[2].replaceChildren(...groups.reverse().flatMap((g) => {
    const first = g.from === 1, text = make("text", { x: g.x, y: g.y, "font-size": 15 * unit, dy: "0.36em" }, g.from === g.to ? String(g.from) : `${g.from}–${g.to}`), r = g.from === g.to ? g.r : g.r * 1.35;
    return [...(first ? [make("circle", { class: "ring", cx: g.x, cy: g.y, r: r + 9 * unit, "stroke-width": 2.5 * unit })] : []), make("circle", { class: first ? "pin first" : "pin", cx: g.x, cy: g.y, r, "stroke-width": 2 * unit }), text];
  }));
}
// Что показать: следующий талант с ближайшим взятым или весь план. Пропорции как у места под рисунок.
function aim(view, steps) {
  chart.view = view;
  const all = chart.data.nodes, by = (id) => all.find((n) => n.id === id), next = by(steps[0]?.id), list = steps.map((s) => by(s.id)).filter(Boolean);
  if (!next) return look({ x: -2000, y: -2000, w: 4000, h: 4000 });
  const close = all.filter((n) => n.taken).sort((a, b) => Math.hypot(a.x - next.x, a.y - next.y) - Math.hypot(b.x - next.x, b.y - next.y))[0];
  const show = view === "near" ? [next, close].filter(Boolean) : list, pad = view === "near" ? 900 : 700;
  const x1 = Math.min(...show.map((n) => n.x)) - pad, x2 = Math.max(...show.map((n) => n.x)) + pad, y1 = Math.min(...show.map((n) => n.y)) - pad, y2 = Math.max(...show.map((n) => n.y)) + pad;
  const shape = (chart.svg.clientHeight || 520) / (chart.svg.clientWidth || 600), w = Math.max(x2 - x1, (y2 - y1) / shape), h = w * shape;
  look({ x: (x1 + x2 - w) / 2, y: (y1 + y2 - h) / 2, w, h });
}
// Раскрашиваем: взятое, отмеченное, путь по порядку и следующий.
function paint(steps, marks) {
  const { nodes, lines } = chart.data, at = new Map(steps.map((s, i) => [s.id, i])), mine = new Set(marks.filter((m) => !m.lost).map((m) => m.id));
  const [roads, dots] = chart.svg.children, has = (n) => n.taken || mine.has(n.id);
  nodes.forEach((n, i) => dots.children[i].setAttribute("class", has(n) ? "taken" : at.get(n.id) === 0 ? "next" : at.has(n.id) ? "ahead" : n.type === "Keystone" ? "rule" : ""));
  lines.forEach(([a, b], i) => { const p = nodes[a], q = nodes[b]; roads.children[i].setAttribute("class", has(p) && has(q) ? "taken" : (has(p) || at.has(p.id)) && (has(q) || at.has(q.id)) ? "ahead" : ""); });
  chart.steps = steps;
  if (chart.box) pins();
}
