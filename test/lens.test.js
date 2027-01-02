"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("events");
const { createLens, layout, SAY } = require("../src/lens");

const words = (text, y = 100) => text.split(" ").map((t, i) => ({ text: t, x: 100 + i * 120, y, w: 110, h: 20 }));
const rect = { x: 0, y: 0, width: 2560, height: 1440 };
function lab(answer, more = {}) {
  const said = [], sent = [], asked = [], it = { said, sent, asked, on: true, key: 0, visible: false, bounds: null };
  const worker = () => Object.assign(new EventEmitter(), { postMessage(q) { asked.push(q); setImmediate(() => { if (answer === "exit") return this.emit("exit"); this.emit("message", { id: q.id, taken: true }); this.emit("message", { id: q.id, ...answer }); }); }, kill() {} });
  it.lens = createLens({
    open: () => ({ setBounds: (b) => { it.bounds = b; }, webContents: { send: (_, d) => sent.push(d) }, showInactive: () => { it.visible = true; }, hide: () => { it.visible = false; } }),
    spawn: worker, toDip: (r) => ({ ...r, width: r.width / 2, height: r.height / 2 }), active: () => it.on, pressed: (vk) => vk === it.key, say: (t) => said.push(t),
    market: { priceOf: () => ({ div: 1 }), rates: () => ({ exalted: 100 }), state: () => ({ off: false }), ...more.market }, show: more.show || 1e4 });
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
test("на каждую неудачу своё слово, без цен экран не читаем", async () => {
  for (const [answer, word, more] of [[{ missing: "ru-RU" }, SAY.missing], [{ error: "x" }, SAY.failed], ["exit", SAY.failed], [{ passes: [[], []], rect }, SAY.empty], [{}, SAY.prices, { market: { rates: () => null } }], [{}, SAY.off, { market: { state: () => ({ off: true }) } }]]) {
    const t = lab(answer, more); await t.lens.press(); assert.deepEqual(t.said, [word]); assert.equal(t.visible, false);
    if (more) assert.equal(t.asked.length, 0);
    t.lens.stop();
  }
  const away = lab({ away: true }); await away.lens.press(); assert.deepEqual(away.said, []); away.lens.stop();
});
test("окно только вокруг цен и в точках экрана с масштабом", () => {
  const r = layout([{ x: 1000, y: 200, w: 200, h: 20 }], rect, { x: 10, y: 20, width: 1280, height: 720 });
  assert.deepEqual(r.box, { x: 130, y: 88, width: 860, height: 74 }); assert.equal(r.rows[0].x, 380);
});
