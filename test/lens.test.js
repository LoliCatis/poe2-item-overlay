"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("events");
const { createLens, layout, SAY } = require("../src/lens");

const words = (text, y = 100) => text.split(" ").map((t, i) => ({ text: t, x: 100 + i * 120, y, w: 110, h: 20 }));
const rect = { x: 0, y: 0, width: 2560, height: 1440 };
const KEYS = { list: "F3", item: "F4" };
function lab(answer, more = {}) {
  const notes = [], sent = [], asked = [], logs = [], it = { notes, sent, asked, logs, on: true, key: 0, visible: false, bounds: null };
  const worker = () => Object.assign(new EventEmitter(), { postMessage(q) { assert.doesNotThrow(() => structuredClone(q)); asked.push(q); setImmediate(() => { if (answer === "exit") return this.emit("exit"); if (!answer.away) this.emit("message", { id: q.id, taken: true, rect }); this.emit("message", { id: q.id, ...answer }); }); }, kill() {} });
  it.lens = createLens({
    open: () => ({ setBounds: (b) => { it.bounds = b; }, webContents: { send: (_, d) => (d.note ? notes : sent).push(d.note || d) }, showInactive: () => { it.visible = true; }, hide: () => { it.visible = false; } }),
    spawn: worker, toDip: (r) => (r ? { ...r, width: r.width / 2, height: r.height / 2 } : { x: 0, y: 0, width: 1280, height: 720 }), active: () => it.on, pressed: (vk) => vk === it.key, log: (x) => logs.push(x.lens),
    market: { priceOf: () => ({ div: 1 }), rates: () => ({ exalted: 100 }), state: () => ({ off: false }), ...more.market }, show: more.show || 1e4, calm: more.calm ?? 0, panel: more.panel });
  return it;
}
const nap = (ms) => new Promise((r) => setTimeout(r, ms));

test("одно нажатие: один снимок и цены, второе их убирает и экран не читает", async () => {
  const t = lab({ passes: [[words("Сфера хаоса")], [words("Сфера хаоса")]], rect, ms: {} });
  await t.lens.press();
  assert.equal(t.visible, true); assert.equal(t.asked.length, 1); assert.equal(t.sent[0].rows[0].text, "1 дивайн");
  await t.lens.press();
  assert.equal(t.visible, false); assert.equal(t.asked.length, 1);
  t.lens.stop();
});
test("цены уходят сами: срок, Esc, другая программа", async () => {
  for (const [set, show] of [[() => {}, 50], [(t) => { t.key = 0x1b; }, 1e4], [(t) => { t.on = false; }, 1e4]]) {
    const t = lab({ passes: [[words("Сфера хаоса")], []], rect, ms: {} }, { show });
    await t.lens.press(); assert.equal(t.visible, true); set(t); await nap(250); assert.equal(t.visible, false); t.lens.stop();
  }
});
test("на каждое нажатие ответ на экране и строка в журнале", async () => {
  for (const [answer, id, more] of [[{ missing: "ru-RU" }, "missing"], [{ error: "x" }, "failed"], [{ dark: true }, "dark"], [{ away: true }, "away"], ["exit", "failed"], [{ passes: [[], []], rect }, "empty"], [{}, "prices", { market: { rates: () => null } }], [{}, "off", { market: { state: () => ({ off: true }) } }]]) {
    const t = lab(answer, more); await t.lens.press();
    assert.equal(t.notes.at(-1), SAY[id](KEYS)); assert.equal(t.visible, true); assert.equal(t.logs.length, 1); assert.equal(t.logs[0].said, id); assert.equal(t.sent.length, 0);
    assert.equal(t.asked.length, 1);
    t.lens.stop();
  }
});
test("сначала «Читаю», слова не уходят от щелчка, а новое нажатие читает заново", async () => {
  const t = lab({ passes: [[], []], rect }); await t.lens.press();
  assert.equal(t.notes[0], SAY.reading()); t.key = 1; await nap(250); assert.equal(t.visible, true);
  await t.lens.press(); assert.equal(t.asked.length, 2); t.key = 0x1b; await nap(250); assert.equal(t.visible, false); t.lens.stop();
  const p = lab({ passes: [[words("Сфера хаоса")], [words("Сфера хаоса")]], rect, ms: {} }); await p.lens.press(); assert.equal(p.logs[0].priced, 1); p.key = 1; await nap(250); assert.equal(p.visible, false); assert.equal(p.logs[1].hidden, "щелчок"); p.lens.stop();
  const q = lab({ passes: [[words("Сфера хаоса")], [words("Сфера хаоса")]], rect, ms: {} }, { calm: 1e4 }); q.key = 1; await q.lens.press(); await nap(250); assert.equal(q.visible, true); q.lens.stop();
});
test("окно только вокруг цен и в точках экрана с масштабом", () => {
  const r = layout([{ x: 1000, y: 200, w: 200, h: 20 }], rect, { x: 10, y: 20, width: 1280, height: 720 });
  assert.deepEqual(r.box, { x: 130, y: 88, width: 860, height: 74 }); assert.equal(r.rows[0].x, 380);
});
test("панель персонажа: цены не нужны, дерево снимаем один раз и досматриваем тот же кадр", async () => {
  const off = { market: { state: () => ({ off: true }) } }, a = lab({ panel: "hero", passes: [], rect }, { ...off, panel: async (r) => ({ said: "герой", text: `вижу ${r.panel}` }) });
  await a.lens.press(); assert.equal(a.notes.at(-1), "вижу hero"); assert.equal(a.logs.at(-1).said, "герой"); a.lens.stop();
  const b = lab({ panel: "tree", tree: { added: [] }, rect }, { ...off, panel: async (r, tree) => ({ said: "дерево", text: JSON.stringify((await tree({ nodes: [1] })).tree) }) });
  await b.lens.press(); assert.deepEqual(b.asked.map((q) => q.cmd), ["read", "tree"]); assert.deepEqual(b.asked[1].nodes, [1]); assert.equal(b.notes.at(-1), '{"added":[]}'); b.lens.stop();
});
