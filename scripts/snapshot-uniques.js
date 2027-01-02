"use strict";
// Снимок цен уникальных вещей с poe.ninja: один запрос в час на всех игроков, как просит сайт (https://poe.ninja/docs/api).
// Запуск: node scripts/snapshot-uniques.js <куда записать>
const fs = require("fs");
const API = "https://poe.ninja/poe2/api/economy", TYPES = ["UniqueWeapons", "UniqueArmours", "UniqueAccessories", "UniqueFlasks", "UniqueCharms", "UniqueJewels"];
const load = async (url) => {
  const r = await fetch(url, { headers: { "User-Agent": "poe2-item-overlay-snapshot/1 (hourly, one request per category)" }, signal: AbortSignal.timeout(30e3) });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
};
(async () => {
  // Первой в списке сайт ставит текущую временную лигу.
  const league = (await load(`${API}/leagues`))[0].id, items = {};
  let rates = null, count = 0;
  for (const type of TYPES) {
    const d = await load(`${API}/stash/current/item/overview?league=${encodeURIComponent(league)}&type=${type}`);
    if (d.core?.primary !== "divine") throw new Error(`цены ${type} не в divine`);
    rates ||= { exalted: d.core.rates.exalted, chaos: d.core.rates.chaos };
    for (const l of d.lines) {
      // Осквернённая вещь это отдельный товар со своей ценой, в общую её не мешаем.
      if (l.corrupted || !(l.primaryValue > 0)) continue;
      (items[l.name] ||= []).push([l.baseType, l.primaryValue, l.listingCount]);
      count++;
    }
  }
  if (count < 200) throw new Error(`слишком мало цен: ${count}`);
  fs.writeFileSync(process.argv[2], `${JSON.stringify({ v: 1, at: Date.now(), source: "poe.ninja", league, rates, items })}\n`);
  console.log(league, count);
})().catch((e) => { console.error(e); process.exit(1); });
