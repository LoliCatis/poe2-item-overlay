"use strict";
// Какую вещь со страницы торговли брать. Сравниваем только то, что можно купить: вещи этой страницы в пределах бюджета.
// Дорогая, прошлая или просмотренная в игре вещь забрала бы совет «Надень» себе, и победитель остался бы без него.
const { gain } = require("./exact");
const { COMFORT } = require("./build");
const { russian } = require("./item");

const { bar } = require("./advice");
const NEAR = ["Спорная замена", "Недостаточно данных"];
const PAYS = 1; // меньше процента пользы: надеть такую можно, а платить за неё незачем
// goods: [{ s: запись, cost: цена в экзальтах или null }], judge: оценка списка записей как единственных просмотренных.
function pickBest(goods, { limit = null, judge, focus = "even", forSet = () => null }) {
  if (!goods.length) return null;
  // Предел есть, а цену в экзальтах не знаем: подходящей такую вещь не считаем.
  const fits = limit ? goods.filter((g) => g.cost != null && g.cost <= limit) : goods, rest = goods.filter((g) => !fits.includes(g));
  const look = (list) => {
    const all = judge(list.map((g) => g.s)), done = all.filter((x) => x.compare?.exact).map((x) => ({ ...x, gain: gain(x.compare.exact, focus), cost: list.find((g) => g.s.id === x.id).cost })).sort((a, b) => b.gain - a.gain);
    for (const x of done) x.set = forSet(x);
    // Весь набор меняется: решает сумма целей. Чего персонаж надеть не сможет, того не предлагаем.
    if (done.some((x) => x.set != null)) {
      const able = done.filter((x) => x.set > 0 && !x.need).sort((a, b) => b.set - a.set);
      return { waiting: all.filter((x) => x.waiting).length, done: done.length, best: able[0] || null, sure: !!able.length };
    }
    const good = done.find((x) => x.advice.go && x.gain >= PAYS), near = good ? null : done.find((x) => x.gain >= PAYS && NEAR.includes(x.advice.label) && !Object.values(bar(x.compare?.exact)).some(Boolean));
    return { waiting: all.filter((x) => x.waiting).length, done: done.length, best: good || near || null, sure: !!good };
  };
  const a = look(fits), out = { all: goods.length, fits: fits.length, ...a, dear: rest.filter((g) => g.cost != null).length, unpriced: rest.filter((g) => g.cost == null).length, beyond: null };
  if (rest.length && !a.best) { const b = look(goods); out.waiting = b.waiting; if (b.sure) out.beyond = b.best; }
  return out;
}

// Свойства надетой вещи, которые не попадают в числа персонажа. Остальное о потере скажут сами числа.
const SEEN = /Attribute Requirements|Resistance|maximum (Life|Mana)\b|Attributes|Strength|Dexterity|Intelligence|Spirit|Evasion|Armour|Energy Shield|Attack Speed|Movement Speed|Accuracy|Critical|Charm Slot|Damage(?!.* as (Life|Mana))/i;
const COVERED = new Set(COMFORT.flatMap((c) => c.refs));
function hiddenLosses(old, item) {
  const sum = (x, ref) => x.mods.filter((m) => m.ref === ref && !m.rune).reduce((n, m) => n + Math.abs(m.value), 0), refs = [...new Set((old?.mods || []).filter((m) => !m.rune).map((m) => m.ref))];
  return refs.filter((ref) => !SEEN.test(ref) && !COVERED.has(ref) && sum(item, ref) < sum(old, ref)).map((ref) => {
    const m = old.mods.find((x) => x.ref === ref && !x.rune), text = m.values?.length ? russian(ref, m.values) || m.text : m.text, left = sum(item, ref);
    return left ? `${text} (на новой ${String(left).replace(".", ",")})` : text;
  });
}
module.exports = { pickBest, hiddenLosses };
