"use strict";
// Одно нажатие игрока: одно Ctrl+C и ожидание, пока игра допишет вещь в буфер.
const { isItem, looksLikeItem } = require("./item");

const LIMIT = 1000, STEP = 20, SETTLE = 80;

// Правила игры: «Reading from the screen or clipboard may only be performed once per manual key press».
// Номер буфера растёт уже при очистке, до записи текста. Поэтому сначала, не заглядывая внутрь,
// ждём, пока номер перестанет меняться и в буфере появится текст, и читаем его один раз. Пауза SETTLE отсчитывается
// от последней перемены номера. Короче её не делать: иначе чаще прочитаем прошлую вещь, которая записалась с опозданием.
// Не вышло, значит просим нажать ещё раз: сами чтение не повторяем.
async function copyItem({ active, press, stamp, hasText, read, sleep }) {
  const log = { changes: 0, reads: 0, length: 0, header: false, ms: 0 };
  // Ctrl+C уходит в активное окно, поэтому проверяем игру прямо перед нажатием.
  if (!active()) return { text: "", reason: "away", log };
  const first = stamp();
  let last = first, calm = 0, text = "";
  press();
  while (log.ms < LIMIT && !log.reads) {
    await sleep(STEP);
    log.ms += STEP;
    const now = stamp();
    if (now !== last) { last = now; calm = 0; log.changes++; continue; }
    calm += STEP;
    if (now === first || calm < SETTLE || !hasText()) continue;
    // Игрок успел уйти в другую программу: в буфере может быть уже её текст, не читаем.
    if (!active()) return { text: "", reason: "away", log };
    log.reads++;
    try { text = (await read()) || ""; } catch { text = ""; }
  }
  log.length = text.length;
  log.header = isItem(text);
  const reason = log.header ? "item" : !log.changes ? "silent" : !text ? "empty" : looksLikeItem(text) ? "unknown" : "foreign";
  return { text, reason, log };
}

const ERRORS = {
  away: "Окно игры сейчас не активно. Вернись в игру и нажми ещё раз",
  silent: "Игра не скопировала вещь. Наведи курсор на вещь, дождись описания и нажми ещё раз",
  empty: "Не смог прочитать вещь: буфер пуст или занят другой программой. Нажми ещё раз",
  foreign: "Игра не скопировала вещь: в буфере другой текст. Наведи курсор на вещь и нажми ещё раз",
  unknown: "Вещь скопировалась, но её текст я не узнал. Чтобы прислать его на разбор, включи сохранение в настройках и нажми ещё раз",
};

module.exports = { copyItem, ERRORS };
