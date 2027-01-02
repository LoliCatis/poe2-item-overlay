"use strict";
// Цены из официальной почасовой выгрузки обмена: https://www.pathofexile.com/developer/docs/reference, раздел «Currency Exchange».
// Это состоявшиеся сделки, а не объявления. Здесь только счёт, загрузка в market.js.
const C = "Metadata/Items/Currency/", DIV = `${C}CurrencyModValues`, EX = `${C}CurrencyAddModToRare`, CHAOS = `${C}CurrencyRerollRare`;
const FEW = 100; // меньше стольких проданных штук: цена есть, но верить ей рано
const SIDE = /^(HC |Hardcore|Standard|Early Access|SSF |Solo )/i;

// Игрок почти наверняка в самой живой временной лиге: её в ответе больше всего.
function busiest(digests) {
  const n = new Map();
  for (const d of digests) for (const m of d.markets || []) if (typeof m.league === "string") n.set(m.league, (n.get(m.league) || 0) + 1);
  const list = [...n].sort((a, b) => b[1] - a[1]).map(([l]) => l);
  return list.find((l) => !SIDE.test(l)) || list[0] || "";
}
// Цена, дешевле которой продана такая доля штук. points: [цена, сколько штук], по возрастанию цены.
function share(points, part) {
  const half = points.reduce((n, p) => n + p[1], 0) * part;
  let run = 0;
  for (const [price, n] of points) { run += n; if (run >= half) return price; }
  return points.at(-1)[0];
}
// digests: ответы за последние закрытые часы. Возвращает { rates: { exalted, chaos }, goods: { номер: { div, low, high, sold } } }.
function prices(digests, league) {
  const points = new Map(), totals = { [EX]: [0, 0], [CHAOS]: [0, 0] };
  for (const d of digests) for (const m of d.markets || []) {
    if (m.league !== league || m.market_pair?.length !== 2) continue;
    const [a, b] = m.market_pair, va = m.volume_traded?.[a], vb = m.volume_traded?.[b];
    if (!(va > 0 && vb > 0)) continue;
    for (const [x, y, vx, vy] of [[a, b, va, vb], [b, a, vb, va]]) {
      if (!points.has(x)) points.set(x, []);
      points.get(x).push([y, vx, vy]);
      if (y === DIV && totals[x]) { totals[x][0] += vx; totals[x][1] += vy; }
    }
  }
  // Курс валюты берём из пары с божественной сферой: оборот там на порядки больше, чем у любого товара.
  if (!totals[EX][0] || !totals[CHAOS][0]) return null;
  const unit = { [DIV]: 1, [EX]: totals[EX][1] / totals[EX][0], [CHAOS]: totals[CHAOS][1] / totals[CHAOS][0] };
  const goods = {};
  for (const [id, list] of points) {
    const own = unit[id];
    // Точка это час и валюта. Берём середину по проданным штукам: среднее портит одна дикая сделка.
    const at = list.filter(([y]) => unit[y] && y !== id).map(([y, n, paid]) => [(paid * unit[y]) / n, n]).sort((x, y) => x[0] - y[0]);
    if (!at.length) continue;
    const sold = at.reduce((n, p) => n + p[1], 0);
    goods[id] = own ? { div: own, low: own, high: own, sold } : { div: share(at, 0.5), low: share(at, 0.25), high: share(at, 0.75), sold };
  }
  return { rates: { exalted: 1 / unit[EX], chaos: 1 / unit[CHAOS] }, goods };
}
module.exports = { prices, busiest, FEW, DIV, EX, CHAOS };
