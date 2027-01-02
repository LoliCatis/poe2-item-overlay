"use strict";
// Цены по всему списку на экране: одно нажатие, один снимок окна игры, цены рядом со строками.
// Сами экран не перечитываем: правила игры разрешают одно чтение на одно нажатие (https://www.pathofexile.com/developer/docs).
const { priceList } = require("./lists");

const SHOW = 10e3; // дольше держать нельзя: список прокрутят, и цена встанет у чужой строки
const WAIT = 15e3, EDGE = 16, SIDE = 380, ESC = 0x1b, CLICK = 1;
const SAY = {
  away: "Окно игры сейчас не активно. Вернись в игру и нажми ещё раз",
  missing: "В Windows нет чтения русского текста. Как поставить, написано в настройках окна, раздел «Клавиши»",
  failed: "Не смог прочитать экран. Нажми ещё раз",
  prices: "Цены ещё не загрузились. Нажми через минуту",
  off: "Цены из интернета выключены. Включить можно в меню значка у часов",
  empty: "Не вижу здесь валюты, рун или камней. Открой список целиком и нажми ещё раз",
};

// Окно занимает только место вокруг цен. f: сколько точек экрана в одной точке окна.
function layout(rows, rect, dip) {
  const f = dip.width / rect.width, at = rows.map((r) => ({ ...r, x: r.x * f, y: r.y * f, w: r.w * f, h: r.h * f }));
  const x0 = Math.max(0, Math.min(...at.map((r) => r.x)) - SIDE), x1 = Math.min(dip.width, Math.max(...at.map((r) => r.x + r.w)) + SIDE);
  const y0 = Math.max(0, Math.min(...at.map((r) => r.y)) - EDGE * 2), y1 = Math.min(dip.height, Math.max(...at.map((r) => r.y + r.h)) + EDGE * 2);
  const box = { x: Math.round(dip.x + x0), y: Math.round(dip.y + y0), width: Math.ceil(x1 - x0), height: Math.ceil(y1 - y0) };
  return { box, rows: at.map((r) => ({ ...r, x: r.x - x0, y: r.y - y0 })) };
}

// open: окно поверх игры, spawn: процесс чтения, toDip: точки экрана в точки окна, say: карточка со словами.
function createLens({ open, spawn, toDip, market, active, pressed, say, log = () => {}, tag = "ru-RU", show = SHOW }) {
  let worker = null, next = 0, busy = false, window = null, timer = null, shown = false;
  const waiting = new Map();
  function stop(why) {
    const w = worker;
    worker = null;
    for (const f of [...waiting.values()]) f({ error: why });
    w?.kill();
  }
  function ask(q) {
    if (!worker) {
      const w = worker = spawn();
      w.on("message", (m) => waiting.get(m.id)?.(m));
      w.on("exit", () => { if (worker === w) stop("чтение экрана закрылось"); });
    }
    const id = ++next;
    return new Promise((done) => {
      const limit = setTimeout(() => stop("чтение экрана зависло"), WAIT);
      waiting.set(id, (m) => { if (m.taken) return; clearTimeout(limit); waiting.delete(id); done(m); });
      worker.postMessage({ ...q, id });
    });
  }
  function hide() {
    clearInterval(timer);
    timer = null;
    if (!shown) return;
    shown = false;
    window.hide();
  }
  async function display(rows, rect) {
    window ||= open();
    await window.ready; // первый раз страница ещё грузится
    const { box, rows: at } = layout(rows, rect, toDip(rect)), until = Date.now() + show;
    window.setBounds(box);
    window.webContents.send("lens", { rows: at, width: box.width });
    window.showInactive();
    shown = true;
    clearInterval(timer);
    timer = setInterval(() => { if (Date.now() > until || !active() || pressed(ESC) || pressed(CLICK)) hide(); }, 100);
  }
  const money = () => { const s = market.state(); return s.off ? SAY.off : market.rates() ? "" : SAY.prices; };
  async function press() {
    if (busy) return;
    if (shown) return hide(); // второе нажатие убирает цены
    const no = money();
    if (no) return say(no);
    busy = true;
    try {
      const r = await ask({ cmd: "read", tag });
      log({ lens: r.error || (r.away ? "away" : r.missing ? `нет языка ${r.missing}` : { lines: r.passes.map((p) => p.length), ms: r.ms }) });
      if (r.error || r.missing) return say(r.error ? SAY.failed : SAY.missing);
      if (r.away || !active()) return;
      const rows = priceList(r.passes, { priceOf: market.priceOf, rates: market.rates() });
      if (!rows.length) return say(SAY.empty);
      await display(rows, r.rect);
    } finally { busy = false; }
  }
  return { press, hide, ask, display, picture: () => window.webContents.capturePage(), shown: () => shown, stop: () => { hide(); stop("окно закрыто"); } };
}
module.exports = { createLens, layout, SAY };
