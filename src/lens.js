"use strict";
// Цены по всему списку на экране: одно нажатие, один снимок окна игры, цены рядом со строками.
// Сами экран не перечитываем: правила игры разрешают одно чтение на одно нажатие (https://www.pathofexile.com/developer/docs).
const { priceList } = require("./lists");

const SHOW = 8e3; // дольше держать нельзя: список прокрутят, и цена встанет у чужой строки
const WAIT = 15e3, CALM = 1500, EDGE = 16, SIDE = 380, ESC = 0x1b, CLICK = 1;
const NOTE = 8e3, TREE = 40e3, LONG = 12e3, WIDE = 620, HIGH = 130;
const SAY = {
  reading: () => "Читаю экран…",
  away: () => "Окно игры было не активно. Нажми ещё раз",
  missing: () => "В Windows нет чтения русского текста. Как поставить, написано в настройках окна, раздел «Клавиши»",
  failed: ({ list }) => `Не смог прочитать экран. Нажми ${list} ещё раз`,
  dark: () => "Windows отдала чёрный снимок. Поставь в игре режим «Окно без рамки»",
  prices: () => "Цены ещё не загрузились. Нажми через минуту",
  off: () => "Цены из интернета выключены. Включить можно в меню значка у часов",
  empty: ({ list, item }) => `Наград на экране нет. Открой список наград у Реликта в экспедиции и нажми ${list}. Для вещи нажми ${item}. Персонаж обновится на панели героя, умений или на дереве талантов`,
};

// Окно занимает только место вокруг цен. f: сколько точек экрана в одной точке окна.
function layout(rows, rect, dip) {
  const f = dip.width / rect.width, at = rows.map((r) => ({ ...r, x: r.x * f, y: r.y * f, w: r.w * f, h: r.h * f }));
  const x0 = Math.max(0, Math.min(...at.map((r) => r.x)) - SIDE), x1 = Math.min(dip.width, Math.max(...at.map((r) => r.x + r.w)) + SIDE);
  const y0 = Math.max(0, Math.min(...at.map((r) => r.y)) - EDGE * 2), y1 = Math.min(dip.height, Math.max(...at.map((r) => r.y + r.h)) + EDGE * 2);
  const box = { x: Math.round(dip.x + x0), y: Math.round(dip.y + y0), width: Math.ceil(x1 - x0), height: Math.ceil(y1 - y0) };
  return { box, rows: at.map((r) => ({ ...r, x: r.x - x0, y: r.y - y0 })) };
}

// open: окно поверх игры, spawn: процесс чтения, toDip: точки экрана в точки окна, notice: строка у верхнего края игры.
// panel: что делать, если на экране не список, а панель персонажа. Ответ: { said, text, ...для журнала }.
function createLens({ panel = null, open, spawn, toDip, market, active, pressed, keys = () => ({ list: "F3", item: "F4" }), log = () => {}, tag = "ru-RU", show = SHOW, calm = CALM }) {
  let worker = null, next = 0, busy = false, window = null, timer = null, shown = false, words = false, since = 0;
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
      const limit = setTimeout(() => stop("чтение экрана зависло"), q.cmd === "tree" ? TREE : WAIT);
      waiting.set(id, (m) => { if (m.taken) return q.taken?.(m.rect); clearTimeout(limit); waiting.delete(id); done(m); });
      const { taken, ...data } = q;
      worker.postMessage({ ...data, id });
    });
  }
  // why: отчего цены ушли. Остаётся в журнале, чтобы потом не гадать.
  function hide(why) {
    if (shown && !words) log({ lens: { hidden: why || "другая клавиша", after: Date.now() - since } });
    clearInterval(timer);
    timer = null;
    if (!shown) return;
    shown = false;
    window.hide();
  }
  // Слова висят, пока их не прочитают: движение мыши и щелчок убирают только цены.
  async function put(box, data, ms, click) {
    window ||= open();
    await window.ready; // первый раз страница ещё грузится
    window.setBounds(box);
    window.webContents.send("lens", data);
    window.showInactive();
    shown = true;
    words = !click;
    const until = (since = Date.now()) + ms;
    clearInterval(timer);
    // Щелчок во время чтения и сразу после показа цен не убирает: он был не про них.
    timer = setInterval(() => {
      const why = Date.now() > until ? "время" : !active() ? "игра не активна" : pressed(ESC) ? "Esc" : click && Date.now() - since > calm && pressed(CLICK) ? "щелчок" : "";
      if (why) hide(why);
    }, 100);
  }
  function display(rows, rect) { const { box, rows: at } = layout(rows, rect, toDip(rect)); return put(box, { rows: at, width: box.width }, show, true); }
  function notice(text, rect, ms = NOTE) {
    const d = toDip(rect), width = Math.min(WIDE, d.width);
    return put({ x: Math.round(d.x + (d.width - width) / 2), y: Math.round(d.y + d.height * 0.14), width, height: HIGH }, { rows: [], note: text, width }, ms, false);
  }
  const money = () => { const s = market.state(); return s.off ? "off" : market.rates() ? "" : "prices"; };
  async function press() {
    if (busy) return;
    if (shown && !words) return hide("повторное нажатие"); // второе нажатие убирает цены, а слова не мешают попробовать снова
    busy = true;
    const from = Date.now();
    let rect = null, early = null;
    // Каждое нажатие заканчивается ответом на экране и строкой в журнале.
    const answer = async (id, more) => { log({ lens: { said: id, ...more, took: Date.now() - from } }); await early; await notice(SAY[id](keys()), rect); };
    try {
      if (shown) { hide(); await new Promise((r) => setTimeout(r, 80)); } // свои слова в снимок попасть не должны: ждём, пока Windows их уберёт
      const r = await ask({ cmd: "read", tag, taken: (at) => { rect = at || null; early = notice(SAY.reading(), rect, WAIT); } });
      rect = r.rect || rect;
      if (r.error) return await answer("failed", { error: r.error });
      if (r.missing) return await answer("missing", { tag: r.missing });
      if (r.away) return await answer("away");
      if (r.dark) return await answer("dark");
      if (r.panel) {
        if (!panel) return await answer("empty");
        const { said, text, ...more } = await panel(r, async (data) => { await early; await notice("Смотрю, какие таланты взяты…", rect, TREE); return ask({ ...data, cmd: "tree" }); });
        log({ lens: { said, panel: r.panel, ...more, ms: r.ms, took: Date.now() - from } });
        await early;
        return await notice(text, rect, LONG);
      }
      const no = money();
      if (no) return await answer(no);
      const rows = priceList(r.passes, { priceOf: market.priceOf, rates: market.rates(), box: r.box }), count = (kind) => rows.filter((x) => x.kind === kind).length;
      const more = { lines: r.passes.map((p) => p.length), box: r.box, ms: r.ms };
      if (!rows.length) return await answer("empty", more);
      await early;
      await display(rows, r.rect);
      log({ lens: { said: "prices", priced: count("price"), unsure: count("unsure"), none: count("none"), rumours: count("rumour"), ...more, took: Date.now() - from } });
    } catch (e) { log({ lens: { said: "сбой", error: String(e?.message || e) } }); hide(); await notice(SAY.failed(keys()), rect).catch(() => {}); }
    finally { busy = false; }
  }
  return { press, hide, ask, display, picture: () => window.webContents.capturePage(), shown: () => shown, stop: () => { hide(); stop("окно закрыто"); } };
}
module.exports = { createLens, layout, SAY };
