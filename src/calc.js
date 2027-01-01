"use strict";
// Память расчётов между запусками. Это только кеш: испорченный файл выбрасываем и считаем заново.
const fs = require("fs");
const { createHash } = require("crypto");
const CALCS = 2, LATER = 3000;
const mark = (text) => createHash("sha1").update(text).digest("base64");

function openCalc(file, version, later = LATER) {
  let list = [], timer = null, last = Promise.resolve();
  // Сумма отличает наш файл от испорченного внутри: чужие числа в нём уронили бы запуск или дали бы неверный совет.
  try {
    const raw = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!Array.isArray(raw?.list) || raw.version !== version || raw.sum !== mark(JSON.stringify(raw.list))) throw new Error("не наш файл");
    list = raw.list;
  } catch (e) { if (e.code !== "ENOENT") try { fs.rmSync(file, { force: true }); } catch { /* перезапишем позже */ } }
  // Пишем рядом, дожидаемся диска и подменяем целиком: оборвётся запись, и останется прежний файл.
  async function save() {
    const next = `${file}.new`, text = JSON.stringify(list);
    try {
      const f = await fs.promises.open(next, "w");
      try { await f.writeFile(`{"version":${JSON.stringify(version)},"sum":"${mark(text)}","list":${text}}`); await f.sync(); } finally { await f.close(); }
      await fs.promises.rename(next, file);
    } catch (e) { console.error(e); }
  }
  return {
    get: (key) => list.find((x) => x.key === mark(key)) || null,
    put(key, data) {
      const k = mark(key);
      list = [{ key: k, ...data }, ...list.filter((x) => x.key !== k)].slice(0, CALCS);
      // Файл большой, поэтому пишем не сразу и не мешая карточке. Две записи сразу испортили бы друг друга, они идут по очереди.
      timer ||= setTimeout(() => { timer = null; last = last.then(save); }, later);
      timer.unref?.();
    },
  };
}
module.exports = { openCalc };
