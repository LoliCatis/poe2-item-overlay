"use strict";
// Отдельный процесс: один снимок окна игры на одно нажатие и чтение текста средствами Windows (Windows.Media.Ocr).
// Снимок живёт только в памяти этого процесса: на диск и в сеть он не попадает. Упадёт процесс, а не окно поверх игры.
const koffi = require("koffi");
const { region } = require("./lists");
const { panelOf, LEVEL } = require("./panels");
const { readTree } = require("./treeeye");

const GAME = "Path of Exile 2";
const MAX = 10000; // больше Windows не читает, в старых сборках предел меньше: спрашиваем у неё самой
const READ_LIMIT = 8000, KEEP = 10e3;

// --- Картинка ---
// Серый кадр из BGRA и увеличение: мелкие буквы Windows не видит. light: белым по чёрному делаем чёрным по белому.
function grey(bgra, w, h) {
  const out = new Uint8Array(w * h);
  for (let i = 0, j = 0; i < out.length; i++, j += 4) out[i] = (bgra[j] * 29 + bgra[j + 1] * 150 + bgra[j + 2] * 77) >> 8;
  return out;
}
// tall: высота всей игры. Буквы на ней одной величины, какой бы кусок мы ни взяли.
const scaleOf = (w, h, tall = h, want = 2880, max = MAX) => Math.max(1, Math.min(3, Math.round(want / tall), Math.floor(max / Math.max(w, h))));
// Вдвое меньше: нужно, только если Windows не берёт картинку целиком.
function halve(src, w, h) {
  const W = w >> 1, H = h >> 1, out = new Uint8Array(W * H);
  for (let y = 0, o = 0; y < H; y++) for (let x = 0, i = y * 2 * w; x < W; x++, i += 2) out[o++] = (src[i] + src[i + 1] + src[i + w] + src[i + w + 1]) >> 2;
  return out;
}
function crop(src, w, b) {
  const out = new Uint8Array(b.w * b.h);
  for (let y = 0; y < b.h; y++) out.set(src.subarray((b.y + y) * w + b.x, (b.y + y) * w + b.x + b.w), y * b.w);
  return out;
}
// Билинейно, с серединой точки: так вертикальные штрихи букв не расползаются в сторону.
function enlarge(src, w, h, k) {
  if (k === 1) return src;
  const W = w * k, H = h * k, out = new Uint8Array(W * H), x0 = new Int32Array(W), fx = new Int32Array(W);
  for (let x = 0; x < W; x++) { const s = Math.max(0, Math.min(w - 1, (x + 0.5) / k - 0.5)), f = Math.min(w - 2, Math.floor(s)); x0[x] = f; fx[x] = Math.round((s - f) * 256); }
  for (let y = 0; y < H; y++) {
    const s = Math.max(0, Math.min(h - 1, (y + 0.5) / k - 0.5)), f = Math.min(h - 2, Math.floor(s)), fy = Math.round((s - f) * 256), a = f * w, b = a + w;
    for (let x = 0, o = y * W; x < W; x++, o++) {
      const i = x0[x], t = fx[x];
      const up = src[a + i] * (256 - t) + src[a + i + 1] * t, down = src[b + i] * (256 - t) + src[b + i + 1] * t;
      out[o] = (up * (256 - fy) + down * fy) >> 16;
    }
  }
  return out;
}
const invert = (src) => { const out = new Uint8Array(src.length); for (let i = 0; i < src.length; i++) out[i] = 255 - src[i]; return out; };

// --- Снимок окна игры ---
let gdi;
function screenApi() {
  if (gdi) return gdi;
  const user = koffi.load("user32.dll"), g = koffi.load("gdi32.dll");
  koffi.struct("LENS_RECT", { left: "int32", top: "int32", right: "int32", bottom: "int32" });
  koffi.struct("LENS_POINT", { x: "int32", y: "int32" });
  return gdi = {
    front: user.func("void* __stdcall GetForegroundWindow()"),
    title: user.func("int __stdcall GetWindowTextW(void* hwnd, _Out_ uint16_t* text, int max)"),
    client: user.func("int __stdcall GetClientRect(void* hwnd, _Out_ LENS_RECT* r)"),
    toScreen: user.func("int __stdcall ClientToScreen(void* hwnd, _Inout_ LENS_POINT* p)"),
    dc: user.func("void* __stdcall GetDC(void* hwnd)"), release: user.func("int __stdcall ReleaseDC(void* hwnd, void* dc)"),
    memory: g.func("void* __stdcall CreateCompatibleDC(void* dc)"), bitmap: g.func("void* __stdcall CreateCompatibleBitmap(void* dc, int w, int h)"),
    select: g.func("void* __stdcall SelectObject(void* dc, void* obj)"), copy: g.func("int __stdcall BitBlt(void* to, int x, int y, int w, int h, void* from, int fx, int fy, uint32_t op)"),
    bits: g.func("int __stdcall GetDIBits(void* dc, void* bmp, uint32_t from, uint32_t lines, _Out_ uint8_t* out, _Inout_ uint8_t* info, uint32_t usage)"),
    drop: g.func("int __stdcall DeleteObject(void* obj)"), dropDc: g.func("int __stdcall DeleteDC(void* dc)"),
  };
}
// any: для самопроверки, когда игры нет.
function shot(any) {
  const a = screenApi(), hwnd = a.front(), text = new Uint16Array(256);
  if (!hwnd) return null;
  if (!any && String.fromCharCode(...text.subarray(0, a.title(hwnd, text, 256))) !== GAME) return null;
  const r = {}, p = { x: 0, y: 0 };
  if (!a.client(hwnd, r) || !a.toScreen(hwnd, p)) return null;
  const w = r.right, h = r.bottom;
  if (w < 200 || h < 200) return null;
  const screen = a.dc(null), mem = a.memory(screen), bmp = a.bitmap(screen, w, h), old = a.select(mem, bmp);
  try {
    if (!a.copy(mem, 0, 0, w, h, screen, p.x, p.y, 0x00cc0020)) throw new Error("Windows не дала снимок окна");
    a.select(mem, old);
    const info = Buffer.alloc(40 + 16), out = Buffer.alloc(w * h * 4);
    info.writeUInt32LE(40, 0); info.writeInt32LE(w, 4); info.writeInt32LE(-h, 8); info.writeUInt16LE(1, 12); info.writeUInt16LE(32, 14);
    if (!a.bits(mem, bmp, 0, h, out, info, 0)) throw new Error("Windows не отдала снимок окна");
    return { rect: { x: p.x, y: p.y, width: w, height: h }, w, h, bgra: out };
  } finally { a.drop(bmp); a.dropDc(mem); a.release(null, screen); }
}

// --- Windows.Media.Ocr. Обращаемся к нему напрямую, как описано в Windows SDK: номер метода это его место в интерфейсе. ---
let rt;
function winrt() {
  if (rt) return rt;
  const lib = koffi.load("combase.dll");
  rt = {
    init: lib.func("int __stdcall RoInitialize(int type)"),
    string: lib.func("int __stdcall WindowsCreateString(const char16_t* text, uint32_t size, _Out_ void** out)"),
    free: lib.func("int __stdcall WindowsDeleteString(void* s)"),
    raw: lib.func("void* __stdcall WindowsGetStringRawBuffer(void* s, _Out_ uint32_t* size)"),
    factory: lib.func("int __stdcall RoGetActivationFactory(void* name, const uint8_t* iid, _Out_ void** out)"),
  };
  rt.move = koffi.load("kernel32.dll").func("void __stdcall RtlMoveMemory(void* to, const uint8_t* from, size_t size)");
  koffi.struct("LENS_BOX", { x: "float", y: "float", width: "float", height: "float" });
  const P = (args) => koffi.proto(`int __stdcall (void* self${args})`);
  rt.P = { query: P(", const uint8_t* iid, _Out_ void** out"), none: koffi.proto("uint32_t __stdcall (void* self)"), ptr: P(", _Out_ void** out"), num: P(", _Out_ uint32_t* out"), at: P(", uint32_t i, _Out_ void** out"), box: P(", _Out_ LENS_BOX* out"),
    of: P(", void* a, _Out_ void** out"), length: P(", uint32_t n"), image: P(", void* buffer, int format, int w, int h, _Out_ void** out"), yes: P(", void* a, _Out_ uint8_t* out") };
  rt.init(1); // уже начато в этом процессе: тоже годится
  return rt;
}
const guid = (s) => { const h = s.replace(/-/g, ""), b = Buffer.from(h, "hex"); return Buffer.from([b[3], b[2], b[1], b[0], b[5], b[4], b[7], b[6], ...b.subarray(8)]); };
const IID = {
  ocr: guid("5BFFA85A-3384-3540-9940-699120D428A8"), language: guid("9B0252AC-0C27-44F8-B792-9793FB66C63E"), bitmap: guid("DF0385DB-672F-4A9D-806E-C2442F343E86"),
  buffer: guid("71AF914D-C10F-484B-BC50-14BC623B3A27"), bytes: guid("905A0FEF-BC53-11DF-8C49-001E4FC686DA"), async: guid("00000036-0000-0000-C000-000000000046"),
};
const ok = (code, what) => { if (code < 0) throw new Error(`${what}: 0x${(code >>> 0).toString(16)}`); };
function invoke(self, index, proto, ...args) {
  const table = koffi.decode(self, "void*");
  return koffi.call(koffi.decode(table, index * 8, "void*"), proto, self, ...args);
}
function get(self, index, proto, what, ...args) { const out = [null]; ok(invoke(self, index, proto, ...args, out), what); return out[0]; }
// Всё взятое у Windows возвращаем, иначе память растёт с каждым нажатием.
function scope() {
  const held = [], texts = [];
  return {
    keep: (p) => { if (p) held.push(p); return p; },
    string(s) { const out = [null]; ok(winrt().string(s, s.length, out), "строка"); texts.push(out[0]); return out[0]; },
    end() { for (const p of held.reverse()) invoke(p, 2, rt.P.none); for (const s of texts) rt.free(s); },
  };
}
const textOf = (s) => { const n = [0], p = rt.raw(s, n), t = n[0] ? koffi.decode(p, "char16_t", n[0]) : ""; rt.free(s); return typeof t === "string" ? t : String.fromCharCode(...t); };
function factory(s, name, iid) { const out = [null]; ok(winrt().factory(s.string(name), iid, out), name); return s.keep(out[0]); }

let most = MAX;
const engines = new Map();
// Чтение на этом языке. null: в Windows его нет.
function engine(tag) {
  if (engines.has(tag)) return engines.get(tag);
  const s = scope();
  try {
    const { P } = winrt(), all = factory(s, "Windows.Media.Ocr.OcrEngine", IID.ocr), made = factory(s, "Windows.Globalization.Language", IID.language);
    const language = s.keep(get(made, 6, P.of, "язык", s.string(tag)));
    const can = [0], size = [0]; ok(invoke(all, 8, P.yes, language, can), "проверка языка");
    if (invoke(all, 6, P.num, size) >= 0 && size[0] > 0) most = Math.min(MAX, size[0]);
    const e = can[0] ? get(all, 9, P.of, "чтение текста", language) : null;
    if (e) engines.set(tag, e); // нет языка: в следующий раз проверим снова, его могли поставить
    return e || null;
  } finally { s.end(); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function recognise(e, pixels, w, h, k) {
  const s = scope(), { P } = winrt();
  try {
    const buffer = s.keep(get(factory(s, "Windows.Storage.Streams.Buffer", IID.buffer), 6, P.at, "память", pixels.length));
    ok(invoke(buffer, 8, P.length, pixels.length), "память");
    const bytes = s.keep(get(buffer, 0, P.query, "память", IID.bytes)), at = get(bytes, 3, P.ptr, "память");
    rt.move(at, pixels, pixels.length);
    const bitmap = s.keep(get(factory(s, "Windows.Graphics.Imaging.SoftwareBitmap", IID.bitmap), 9, P.image, "картинка", buffer, 62, w, h)); // 62: серый
    const job = s.keep(get(e, 6, P.of, "чтение", bitmap)), info = s.keep(get(job, 0, P.query, "чтение", IID.async));
    for (const end = Date.now() + READ_LIMIT; ;) {
      const status = get(info, 7, P.num, "чтение");
      if (status === 1) break;
      if (status !== 0) throw new Error(`Windows не прочитала картинку (${status})`);
      if (Date.now() > end) { invoke(info, 9, P.none); throw new Error("Windows читает слишком долго"); }
      await sleep(10);
    }
    const result = s.keep(get(job, 8, P.ptr, "ответ")), lines = s.keep(get(result, 6, P.ptr, "строки")), out = [];
    for (let i = 0, n = get(lines, 7, P.num, "строки"); i < n; i++) {
      const line = s.keep(get(lines, 6, P.at, "строка", i)), words = s.keep(get(line, 6, P.ptr, "слова")), list = [];
      for (let j = 0, m = get(words, 7, P.num, "слова"); j < m; j++) {
        const word = s.keep(get(words, 6, P.at, "слово", j)), box = {};
        ok(invoke(word, 6, P.box, box), "место слова");
        list.push({ text: textOf(get(word, 7, P.ptr, "текст")), x: box.x / k, y: box.y / k, w: box.width / k, h: box.height / k });
      }
      if (list.length) out.push(list);
    }
    return out;
  } finally { s.end(); }
}
// Сначала быстро ищем список на целом кадре, потом только его место читаем крупно и дважды, светлым и тёмным: совпало, значит верно.
// Экран при этом снят один раз.
async function readImage({ w, h, bgra }, tag) {
  const e = engine(tag);
  if (!e) return { missing: tag };
  const whole = grey(bgra, w, h);
  let sum = 0, n = 0;
  for (let i = 0; i < whole.length; i += 97, n++) sum += whole[i];
  if (sum / n < 2) return { dark: true }; // вместо игры Windows отдала чёрный кадр
  const pass = async (src, W, H, k, at = { x: 0, y: 0 }) => (await recognise(e, enlarge(src, W, H, k), W * k, H * k, k)).map((l) => l.map((x) => ({ ...x, x: x.x + at.x, y: x.y + at.y })));
  const full = async (k) => {
    if (Math.max(w, h) <= most) return pass(whole, w, h, k);
    return (await pass(halve(whole, w, h), w >> 1, h >> 1, 1)).map((l) => l.map((x) => ({ text: x.text, x: x.x * 2, y: x.y * 2, w: x.w * 2, h: x.h * 2 })));
  };
  const quick = scaleOf(w, h, h, 1600, most), sharp = scaleOf(w, h, h, 2880, most);
  // Светлым и тёмным, крупно: два чтения одного места.
  const twice = async (b) => { const part = crop(whole, w, b), k = scaleOf(b.w, b.h, h, 2880, most); return [await pass(part, b.w, b.h, k, b), await pass(invert(part), b.w, b.h, k, b)]; };
  let first = await full(quick), panel = panelOf(first, w, h), box = !panel && region(first, w, h);
  if (!panel && !box?.sure && sharp > quick) { first = await full(sharp); panel = panelOf(first, w, h); box = region(first, w, h); }
  if (panel?.kind === "tree") return { panel: "tree" };
  if (panel) {
    const big = await twice(panel.box);
    // Строка с уровнем стоит рядом с портретом и на общем снимке теряется, поэтому читаем её ещё и отдельно.
    if (panel.kind === "hero") { const u = h / 1080, line = await twice({ x: Math.round(LEVEL.x * u), y: Math.round(LEVEL.y * u), w: Math.round(LEVEL.w * u), h: Math.round(LEVEL.h * u) }); line.forEach((l, i) => big[i].unshift(...l)); }
    return { panel: panel.kind, passes: [...big, first], h };
  }
  if (!box) return { passes: [first, first] };
  return { box, passes: [...(await twice(box)), first] };
}

// Снимок дерева ждёт здесь, пока окно пришлёт список узлов: второй раз экран не снимаем.
let held = null, drop = null;
const keep = (frame) => { held = frame; clearTimeout(drop); if (frame) { drop = setTimeout(() => { held = null; }, KEEP); drop.unref?.(); } };
async function handle(q) {
  if (q.cmd === "tree") { const frame = held; keep(null); return frame ? { tree: readTree(frame, q.nodes, q.have, q.last) } : { error: "снимка дерева уже нет" }; }
  if (q.cmd === "has") return { has: !!engine(q.tag) };
  const from = Date.now(), frame = q.image ? { ...q.image, bgra: Buffer.from(q.image.bgra) } : shot(q.any);
  if (!frame) return { away: true };
  send({ id: q.id, taken: true, rect: frame.rect }); // снимок сделан: окно может что-то показать, в кадр это не попадёт
  const taken = Date.now() - from, r = await readImage(frame, q.tag);
  keep(r.panel === "tree" ? frame : null);
  return { ...r, rect: frame.rect || { x: 0, y: 0, width: frame.w, height: frame.h }, ms: { taken, all: Date.now() - from } };
}
const port = process.parentPort;
const send = (m) => (port ? port.postMessage(m) : process.send?.(m));
const receive = async (q) => { let r; try { r = await handle(q); } catch (e) { r = { error: String(e.message || e) }; } send({ id: q.id, ...r }); };
if (port) port.on("message", (e) => receive(e.data));
else if (process.send) process.on("message", receive);
module.exports = { grey, enlarge, invert, scaleOf, halve, crop, guid };
