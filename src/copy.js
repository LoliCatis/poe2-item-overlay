"use strict";
// Одно нажатие игрока: одно Ctrl+C и ожидание, пока игра допишет вещь в буфер.
const { isItem, looksLikeItem } = require("./item");

const LIMIT = 1000, STEP = 20, SETTLE = 80;

// Правила игры: «Reading from the screen or clipboard may only be performed once per manual key press».
// Номер буфера растёт уже при очистке, до записи текста. Поэтому сначала, не заглядывая внутрь,
// ждём, пока номер перестанет меняться и в буфере появится текст, и читаем его один раз.
// Ещё раз пробуем только тогда, когда буфер был занят и прочитать ничего не удалось.
async function copyItem({ press, stamp, hasText, read, sleep }) {
  const log = { changes: 0, reads: 0, length: 0, header: false, ms: 0 };
  const first = stamp();
  let last = first, calm = 0, text = "";
  press();
  while (log.ms < LIMIT && !text) {
    await sleep(STEP);
    log.ms += STEP;
    const now = stamp();
    if (now !== last) { last = now; calm = 0; log.changes++; continue; }
    calm += STEP;
    if (now === first || calm < SETTLE || !hasText()) continue;
    log.reads++;
    try { text = (await read()) || ""; } catch { text = ""; }
  }
  log.length = text.length;
  log.header = isItem(text);
  const reason = log.header ? "item" : !log.changes ? "silent" : !text ? "empty" : looksLikeItem(text) ? "unknown" : "foreign";
  return { text, reason, log };
}

const ERRORS = {
  silent: "Игра не скопировала вещь. Наведи курсор на вещь, дождись описания и нажми ещё раз",
  empty: "Буфер обмена занят другой программой. Нажми ещё раз",
  foreign: "Игра не скопировала вещь: в буфере другой текст. Наведи курсор на вещь и нажми ещё раз",
  unknown: "Вещь скопировалась, но её текст я не узнал. Сохранил его в last-item.txt рядом с программой",
};

module.exports = { copyItem, ERRORS };
