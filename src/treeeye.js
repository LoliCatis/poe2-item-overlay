"use strict";
// Какие таланты взяты, по одному снимку дерева. Узлы и линии дерева берём у Path of Building: снимок совмещаем с ними
// и смотрим на рамку каждого узла, у взятого она золотая. Только счёт, снимок делает ocr-worker.js.
// Главное правило: что не видно или неясно, то оставляем как было.

const N = 1024, TALL = 270; // поиск места ведём на уменьшенном кадре
const FAR = 0.1002 / 1000; // дерево, отдалённое до конца: доля высоты экрана на единицу дерева
const DISC = 1750; // в середине дерева картинка героя, там узлы не его
const SURE = 9; // насколько найденное место должно выделяться среди остальных

// --- Преобразование Фурье, на месте. ---
const turn = { cos: new Float64Array(N / 2), sin: new Float64Array(N / 2), back: new Uint32Array(N) };
for (let i = 0; i < N / 2; i++) { turn.cos[i] = Math.cos((2 * Math.PI * i) / N); turn.sin[i] = Math.sin((2 * Math.PI * i) / N); }
for (let i = 0, bits = Math.log2(N); i < N; i++) { let r = 0; for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b); turn.back[i] = r; }
const lr = new Float64Array(N), li = new Float64Array(N);
function line(re, im, from, step) {
  for (let i = 0; i < N; i++) { const j = from + turn.back[i] * step; lr[i] = re[j]; li[i] = im[j]; }
  for (let size = 2; size <= N; size *= 2) for (let half = size / 2, hop = N / size, a = 0; a < N; a += size) for (let k = 0; k < half; k++) {
    const c = turn.cos[k * hop], s = turn.sin[k * hop], p = a + k, q = p + half, x = lr[q] * c + li[q] * s, y = li[q] * c - lr[q] * s;
    lr[q] = lr[p] - x; li[q] = li[p] - y; lr[p] += x; li[p] += y;
  }
  for (let i = 0, j = from; i < N; i++, j += step) { re[j] = lr[i]; im[j] = li[i]; }
}
function fft(re, im) { for (let y = 0; y < N; y++) line(re, im, y * N, 1); for (let x = 0; x < N; x++) line(re, im, x, N); }

// --- Кадр ---
// Где поверх дерева лежат части игры. Размеры в долях от высоты 1080, края привязаны к своим сторонам экрана.
function free(x, y, w, h) {
  const u = 1080 / h, X = x * u, Y = y * u, R = (w - x) * u, M = Math.abs(x - w / 2) * u;
  return X > 8 && Y > 8 && R > 8 && Y < 1072 && !(R < 285 && Y < 275) && !(M < 285 && Y < 52) && !(X < 70 && Y < 65) && !(X < 235 && Y > 805) && !(X < 525 && Y > 920) && !(R < 235 && Y > 805) && !(R < 575 && Y > 920) && Y < 1045;
}
function soften(src, w, h, r) {
  const mid = new Float32Array(src.length), out = new Float32Array(src.length);
  for (let y = 0; y < h; y++) { let s = 0, n = 0; for (let x = -r; x < w; x++) { if (x + r < w) { s += src[y * w + x + r]; n++; } if (x - r - 1 >= 0) { s -= src[y * w + x - r - 1]; n--; } if (x >= 0) mid[y * w + x] = s / n; } }
  for (let x = 0; x < w; x++) { let s = 0, n = 0; for (let y = -r; y < h; y++) { if (y + r < h) { s += mid[(y + r) * w + x]; n++; } if (y - r - 1 >= 0) { s -= mid[(y - r - 1) * w + x]; n--; } if (y >= 0) out[y * w + x] = s / n; } }
  return out;
}
// Насколько точка отличается от окрестности: узлы выделяются, ровный фон и картинки нет.
function relief({ w, h, bgra }, tall) {
  const k = h / tall, W = Math.floor(w / k), H = tall, small = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let s = 0, n = 0;
    for (let b = Math.floor(y * k), e = Math.max(b + 1, Math.floor((y + 1) * k)); b < e; b++) for (let a = Math.floor(x * k), c = Math.max(a + 1, Math.floor((x + 1) * k)); a < c; a++) { const i = (b * w + a) * 4; s += Math.max(bgra[i], bgra[i + 1], bgra[i + 2]); n++; }
    small[y * W + x] = s / n;
  }
  const r = Math.max(2, Math.round(tall / 110)), base = soften(small, W, H, r), out = new Float32Array(W * H);
  let sum = 0, n = 0;
  for (let i = 0; i < out.length; i++) if (free((i % W) * k, Math.floor(i / W) * k, w, h)) { out[i] = Math.min(25, Math.abs(small[i] - base[i])); sum += out[i]; n++; }
  for (let i = 0; i < out.length; i++) if (free((i % W) * k, Math.floor(i / W) * k, w, h)) out[i] -= sum / n;
  return { out, W, H, k };
}

// --- Место снимка на дереве ---
// view: { s, x, y }, точка экрана = узел * s + сдвиг.
function locate(frame, nodes, last) {
  const { out, W, H, k } = relief(frame, TALL), fine = relief(frame, TALL * 2), fr = new Float64Array(N * N), fi = new Float64Array(N * N);
  if (W > N) return null;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) fr[y * N + x] = out[y * W + x];
  fft(fr, fi);
  const score = (v, g = fine) => {
    let sum = 0, n = 0;
    for (const p of nodes) {
      const x = p.x * v.s + v.x, y = p.y * v.s + v.y;
      if (!free(x, y, frame.w, frame.h) || Math.hypot(p.x, p.y) < DISC) continue;
      sum += g.out[Math.min(g.H - 1, Math.floor(y / g.k)) * g.W + Math.min(g.W - 1, Math.floor(x / g.k))]; n++;
    }
    return n < 60 ? -1 : sum / n;
  };
  const at = (s) => {
    const re = new Float64Array(N * N), im = new Float64Array(N * N), q = s / k, wrap = (v) => ((Math.round(v) % N) + N) % N;
    for (const p of nodes) re[wrap(p.y * q) * N + wrap(p.x * q)] += 1;
    fft(re, im);
    // Совпадение снимка с узлами при каждом сдвиге сразу.
    for (let i = 0; i < re.length; i++) { const a = re[i] * fr[i] + im[i] * fi[i], b = im[i] * fr[i] - re[i] * fi[i]; re[i] = a; im[i] = -b; }
    fft(re, im);
    let sum = 0, two = 0, best = 0;
    for (let i = 0; i < re.length; i++) { sum += re[i]; two += re[i] * re[i]; if (re[i] > re[best]) best = i; }
    const mean = sum / re.length, z = (re[best] - mean) / Math.sqrt(two / re.length - mean * mean);
    // Сдвиг известен с точностью до размера поля: берём тот, при котором узлы ложатся на кадр лучше всех.
    const bx = best % N, by = Math.floor(best / N), sets = [];
    for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) { const v = { s, x: -(bx + a * N) * k, y: -(by + b * N) * k }; sets.push({ ...v, z, fit: score(v) }); }
    return sets.sort((a, b) => b.fit - a.fit)[0];
  };
  const good = (v) => v.z >= SURE && v.fit > 2, far = FAR * frame.h;
  let best = null;
  for (const s of [last?.h === frame.h ? last.s : 0, far]) if (s && !best) { const v = at(s); if (good(v)) best = v; }
  if (!best) for (let s = far * 0.96; s < far * 5; s *= 1.02) { const v = at(s); if (good(v) && (!best || v.z > best.z)) best = v; else if (best && s > best.s * 1.1) break; }
  if (!best) return null;
  // Доводим до точки: сперва грубо, потом мелко.
  const cx = frame.w / 2, cy = frame.h / 2;
  const full = relief(frame, Math.min(frame.h, TALL * 4));
  let top = { s: best.s, x: best.x, y: best.y, fit: score(best) };
  for (const [step, g] of [[k, fine], [k / 2, fine], [k / 4, full], [k / 8, full], [k / 16, full], [k / 32, full]]) for (let again = true, n = 0; again && n < 12; n++) {
    again = false;
    if (!n) top = { ...top, fit: score(top, g) };
    const from = top, px = (cx - from.x) / from.s, py = (cy - from.y) / from.s;
    for (const ds of [-1, 0, 1]) for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) {
      const s = from.s * (1 + (ds * step) / frame.h), v = { s, x: cx - px * s + dx * step, y: cy - py * s + dy * step }, fit = score(v, g);
      if (fit > top.fit) { top = { ...v, fit }; again = true; }
    }
  }
  return { ...top, z: best.z, h: frame.h };
}

// --- Рамки узлов ---
const big = (n) => n.type === "Notable" || n.type === "Keystone";
function pixel({ w, bgra }, x, y, c) {
  const j = Math.floor(x), i = Math.floor(y), a = y - i, b = x - j, p = (i * w + j) * 4 + c, q = p + w * 4;
  return (bgra[p] * (1 - b) + bgra[p + 4] * b) * (1 - a) + (bgra[q] * (1 - b) + bgra[q + 4] * b) * a;
}
const median = (list) => list.sort((a, b) => a - b)[list.length >> 1];
const ROUND = Array.from({ length: 32 }, (_, i) => [Math.cos((i * Math.PI) / 16), Math.sin((i * Math.PI) / 16)]);
const RINGS = [0.3, 0.65, 1, 1.35];
// Рамка: насколько светлая, насколько краснее зелёного и желтее серого. null: узел за краем или под частью игры.
// spread: пестрота узла, edge: насколько рамка светлее места вокруг. У чужого окна поверх дерева нет ни того, ни другого.
function frameOf(frame, v, n) {
  const x = n.x * v.s + v.x, y = n.y * v.s + v.y, r = (big(n) ? 55 : 37) * v.s, edge = r * 1.5 + 2;
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) if (!free(x + a * edge, y + b * edge, frame.w, frame.h)) return null;
  if (Math.hypot(n.x, n.y) < DISC) return null;
  const of = (c, q = 1) => median(ROUND.map(([a, b]) => pixel(frame, x + a * r * q, y + b * r * q, c))), R = of(2), G = of(1), B = of(0), light = Math.min(R, G);
  const all = RINGS.flatMap((q) => ROUND.filter((_, i) => i % 2).map(([a, b]) => Math.max(...[0, 1, 2].map((c) => pixel(frame, x + a * r * q, y + b * r * q, c))))), mean = all.reduce((t, p) => t + p, 0) / all.length;
  return { light, red: R - G, blue: R - B, spread: Math.sqrt(all.reduce((t, p) => t + (p - mean) ** 2, 0) / all.length), edge: light - Math.min(of(2, 1.5), of(1, 1.5)) };
}
// Взят, не взят или непонятно. Числа сверены со снимком игры: у взятых рамка не темнее 71 и желтее серого на 42, у остальных не светлее 65 и на 21.
// Совсем тёмное или ровное место чем-то закрыто. Цветную рамку талантов для одного набора оружия за пустую не принимаем.
// gain: насколько снимок ярче того, по которому сверяли.
function verdict(f, gain = 1) {
  if (!f) return null;
  const light = f.light / gain, blue = f.blue / gain;
  if (f.spread != null && f.spread / gain < 16) return null;
  if (light >= 67 && blue >= 32) return true;
  return light >= 28 && light < 67 && blue < 26 && Math.abs(f.red) / gain < 14 && (f.edge == null || f.edge / gain >= 15) ? false : null;
}
// У гнезда самоцвета своя рамка, поэтому смотрим на линию к нему: у взятых она золотая.
function lineLit(frame, v, a, b, gain) {
  const x0 = a.x * v.s + v.x, y0 = a.y * v.s + v.y, dx = b.x * v.s + v.x - x0, dy = b.y * v.s + v.y - y0, d = Math.hypot(dx, dy), from = (55 * v.s + 2) / d;
  if (from > 0.4 || !free(x0, y0, frame.w, frame.h) || !free(x0 + dx, y0 + dy, frame.w, frame.h)) return null;
  const all = Array.from({ length: 15 }, (_, i) => { const t = from + ((1 - 2 * from) * i) / 14; return [2, 1, 0].map((c) => pixel(frame, x0 + dx * t, y0 + dy * t, c)); }), [R, G, B] = [0, 1, 2].map((c) => median(all.map((p) => p[c])));
  return verdict({ light: Math.min(R, G), red: R - G, blue: R - B }, gain);
}

// taken: что взято по прежним данным. Ответ: что прибавилось и убавилось среди видимого.
function readTree(frame, nodes, taken, last) {
  const view = locate(frame, nodes, last);
  if (!view) return { error: "place" };
  // Последние полточки: рамки уже взятых узлов должны лечь точно.
  const sharp = nodes.filter((n) => taken.includes(n.id) && frameOf(frame, view, n)), tune = (v) => sharp.reduce((n, p) => { const f = frameOf(frame, v, p); return n + (f ? Math.min(90, Math.max(0, f.blue)) : 0); }, 0);
  let fit = tune(view);
  for (const step of [1, 0.5]) for (let again = true, n = 0; again && n < 4; n++) {
    again = false;
    const from = { ...view }, px = (frame.w / 2 - from.x) / from.s, py = (frame.h / 2 - from.y) / from.s;
    for (const ds of [-1, 0, 1]) for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) {
      const s = from.s * (1 + (ds * step) / frame.h), v = { s, x: frame.w / 2 - px * s + dx * step, y: frame.h / 2 - py * s + dy * step }, f = tune(v);
      if (f > fit) { fit = f; Object.assign(view, v); again = true; }
    }
  }
  // Яркость в игре у всех разная: взятых рамок много, по ним её и узнаём. Оттенок от яркости не зависит.
  const shine = sharp.map((n) => frameOf(frame, view, n)).filter((f) => f.light > 20 && f.blue / f.light > 0.35 && f.spread > 10).map((f) => f.light), gain = shine.length < 5 ? 1 : Math.max(0.6, Math.min(1.7, median(shine) / 99));
  const was = new Set(taken), by = new Map(nodes.map((n) => [n.id, n])), links = new Map(nodes.map((n) => [n.id, new Set()]));
  for (const n of nodes) for (const o of n.links) if (by.has(o)) { links.get(n.id).add(o); links.get(o).add(n.id); }
  const real = nodes.filter((n) => ["Normal", "Notable", "Keystone", "Socket"].includes(n.type)), says = new Map(real.map((n) => {
    if (n.type !== "Socket") return [n.id, verdict(frameOf(frame, view, n), gain)];
    // Снятым гнездо не называем: пустую линию от закрытой не отличить.
    return [n.id, [...links.get(n.id)].some((o) => lineLit(frame, view, n, by.get(o), gain)) || null];
  }));
  const mine = real.filter((n) => was.has(n.id)), seen = mine.filter((n) => says.get(n.id) !== null), still = seen.filter((n) => says.get(n.id)).length;
  const others = real.filter((n) => !was.has(n.id) && says.get(n.id) !== null), lit = others.filter((n) => says.get(n.id)).length;
  const more = { view, seen: seen.length, still, others: others.length, lit, all: mine.length, gain };
  if (seen.length < 5) return { error: "few", ...more };
  // Почти ничего не сошлось: это чужое дерево, сброс или другой вид рамок. Сами такое не решаем.
  if (still < seen.length * 0.6 || lit > Math.max(25, others.length * 0.06)) return { error: "strange", ...more };
  let removed = mine.filter((n) => says.get(n.id) === false).map((n) => n.id);
  const now = new Set(mine.filter((n) => says.get(n.id) !== false).map((n) => n.id));
  // Новый узел обязан продолжать взятое: так случайный отблеск талантом не станет.
  const added = [];
  for (let grew = true; grew;) { grew = false; for (const n of real) if (!now.has(n.id) && !was.has(n.id) && says.get(n.id) && [...links.get(n.id)].some((o) => now.has(o) && lineLit(frame, view, n, by.get(o), gain) !== false)) { now.add(n.id); added.push(n.id); grew = true; } }
  // Игра не даёт снять талант, на котором держатся другие. Вышло так: значит, часть дерева чем-то закрыта, и снятым не верим.
  const reach = (set) => { const open = taken.filter((id) => set.has(id) && by.get(id)?.type === "ClassStart"), walk = (from) => { const got = new Set(from); for (const id of got) for (const o of links.get(id) || []) if (set.has(o)) got.add(o); return got; };
    if (open.length) return walk(open); let best = new Set(); const left = new Set(set); for (const id of set) if (left.has(id)) { const got = walk([id]); got.forEach((x) => left.delete(x)); if (got.size > best.size) best = got; } return best; };
  let doubt = false;
  if (removed.length) {
    const rest = new Set([...taken.filter((id) => by.has(id) && !removed.includes(id)), ...added]), held = reach(new Set([...rest, ...removed])), still = reach(rest);
    if ([...rest].some((id) => held.has(id) && !still.has(id))) { removed = []; doubt = true; }
  }
  return { added, removed, doubt, ...more };
}
module.exports = { readTree, locate, frameOf, verdict, lineLit, free, FAR };
