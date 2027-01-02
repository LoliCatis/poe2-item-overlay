"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { readTree, FAR } = require("../src/treeeye");

// Дерево и снимок целиком выдуманы: узлы на случайных местах, рамки тех же цветов, что в игре.
let seed = 11;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const nodes = [];
for (let n = 0; nodes.length < 900 && n < 40000; n++) {
  const x = Math.round((rand() - 0.5) * 20000), y = Math.round((rand() - 0.5) * 14000);
  if (Math.hypot(x, y) > 2000 && nodes.every((o) => Math.hypot(o.x - x, o.y - y) > 330)) nodes.push({ id: nodes.length + 1, x, y, type: rand() < 0.2 ? "Notable" : "Normal", links: [] });
}
for (const n of nodes) n.links = nodes.filter((o) => o !== n).sort((a, b) => Math.hypot(a.x - n.x, a.y - n.y) - Math.hypot(b.x - n.x, b.y - n.y)).slice(0, 3).map((o) => o.id);
const by = new Map(nodes.map((n) => [n.id, n])), both = new Map(nodes.map((n) => [n.id, new Set(n.links)]));
for (const n of nodes) for (const o of n.links) both.get(o).add(n.id);
// Взятое растёт от одного узла, как в игре.
const grow = (from, count) => { const set = new Set([from]); for (const id of set) for (const o of both.get(id)) if (set.size < count) set.add(o); return [...set]; };
const W = 1600, H = 900, s = FAR * H;
const inside = (n) => { const x = n.x * s + W / 2, y = n.y * s + H / 2; return x > 100 && x < W - 300 && y > 60 && y < H - 250; };
const start = nodes.find((n) => inside(n) && n.x < -3000).id, real = grow(start, 60);
function draw(on, cover = []) {
  const bgra = Buffer.alloc(W * H * 4), put = (x, y, [r, g, b]) => { if (x >= 0 && y >= 0 && x < W && y < H) { const i = (y * W + x) * 4; bgra[i] = b; bgra[i + 1] = g; bgra[i + 2] = r; } };
  for (let i = 0; i < W * H; i++) { const v = 10 + ((i * 7919) % 9); bgra[i * 4] = v + 8; bgra[i * 4 + 1] = v; bgra[i * 4 + 2] = v; }
  const set = new Set(on), gold = [126, 100, 58], grey = [62, 56, 46];
  for (const n of nodes) for (const o of n.links) { const m = by.get(o), d = Math.hypot(m.x - n.x, m.y - n.y) * s; for (let t = 0; t <= d; t++) for (const [p, q] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) put(Math.round((n.x + ((m.x - n.x) * t) / d) * s + W / 2) + p, Math.round((n.y + ((m.y - n.y) * t) / d) * s + H / 2) + q, set.has(n.id) && set.has(o) ? gold : grey); }
  for (const n of nodes) {
    const cx = n.x * s + W / 2, cy = n.y * s + H / 2, r = (n.type === "Notable" ? 55 : 37) * s;
    for (let y = Math.floor(cy - r - 2); y <= cy + r + 2; y++) for (let x = Math.floor(cx - r - 2); x <= cx + r + 2; x++) { const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy); if (d < r + 1.3) put(x, y, d > r - 1.3 ? (set.has(n.id) ? gold : grey) : [90, 95, 110]); }
  }
  for (const id of cover) { const n = by.get(id), cx = Math.round(n.x * s + W / 2), cy = Math.round(n.y * s + H / 2); for (let y = -12; y <= 12; y++) for (let x = -12; x <= 12; x++) put(cx + x, cy + y, [12, 12, 14]); }
  return { w: W, h: H, bgra };
}
const sorted = (a) => [...a].sort((x, y) => x - y), seen = (ids) => ids.filter((id) => inside(by.get(id)));
test("по снимку дерева находим новые таланты и снятые, остальное не трогаем", () => {
  const fresh = seen(real).slice(-3), was = real.filter((id) => !fresh.includes(id)), r = readTree(draw(real), nodes, was);
  assert.equal(r.error, undefined);
  assert.deepEqual([sorted(r.added), r.removed], [sorted(fresh), []]);
  const extra = nodes.find((n) => inside(n) && !real.includes(n.id) && real.includes(n.links[0])).id, back = readTree(draw(real), nodes, [...real, extra]);
  assert.deepEqual([back.added, back.removed], [[], [extra]]);
});
test("закрытый чужим окном талант остаётся как был", () => {
  const hid = seen(real).slice(-2), r = readTree(draw(real, hid), nodes, real);
  assert.deepEqual([r.added, r.removed], [[], []]);
  assert.deepEqual(readTree(draw(real, hid), nodes, real.filter((id) => id !== hid[0])).added, []);
});
test("чужое дерево и экран без дерева ничего не меняют", () => {
  const other = grow(nodes.find((n) => inside(n) && n.x > 2000).id, 60);
  assert.ok(["strange", "few"].includes(readTree(draw(other), nodes, real).error));
  const noise = Buffer.alloc(W * H * 4); for (let i = 0; i < noise.length; i++) noise[i] = (i * 2654435761) >>> 24;
  assert.equal(readTree({ w: W, h: H, bgra: noise }, nodes, real).error, "place");
});
test("серое окно поверх дерева талантов не снимает", () => {
  for (const c of [34, 45, 58]) { const f = draw(real), t = by.get(real[20]), x0 = Math.round(t.x * s + W / 2) - 150, y0 = Math.round(t.y * s + H / 2) - 120; for (let y = Math.max(0, y0); y < Math.min(H, y0 + 240); y++) for (let x = Math.max(0, x0); x < Math.min(W, x0 + 300); x++) { const i = (y * W + x) * 4; f.bgra[i] = f.bgra[i + 1] = f.bgra[i + 2] = c; } assert.deepEqual([readTree(f, nodes, real).added || [], readTree(f, nodes, real).removed || []], [[], []]); }
});
