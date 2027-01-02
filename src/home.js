"use strict";
// Главная, подбор и эндгейм. Крупно одно главное, остальное по нажатию. Данные собирает board.js.
const two = (n, d = 2) => exactly(n, d);
const bonus = (n) => (n == null ? null : Math.round(Math.abs(n) * 10) ? fine(n) : "0%");
// Знак дублируем стрелкой: по одному цвету рост и потерю различит не каждый.
const shift = (name, n) => (n == null ? null : el("span", `shift ${tone(n)}`, null, name ? `${name} ` : "", el("b", "", bonus(n))));
const more = (title, ...kids) => folded(title, title, el("div", "inner", null, ...kids.filter(Boolean)));

// --- Главная ---
function vital(name, value, note) { return value == null ? null : el("div", "vital", null, el("span", "", name), el("b", "", value), note ? el("small", "", note) : null); }
function orbs(sheet) {
  return el("div", "orbs", null, ...Object.entries(sheet.now.resists).map(([key, r]) => {
    const fill = el("i"), later = sheet.later?.resists?.[key];
    fill.style.height = `${Math.max(0, Math.min(100, (r.v / r.cap) * 100))}%`;
    const short = r.full < r.cap, tail = r.over ? `запас ${r.over}` : short ? `до предела ${r.cap - r.v}` : "ровно предел";
    return el("div", `${key} ${short ? (key === "chaos" || r.v >= 45 ? "warnish" : "low") : ""}`, null, el("div", "orb", null, fill, icon(key)), el("b", "", `${r.v}%`), el("span", "", RESIST[key]), el("small", "", tail), later && later.v < r.v ? el("small", "then", `потом ${later.v}%`) : null);
  }));
}
function nextCard(c) {
  const n = c.nextOne, box = (...kids) => el("section", "plate upnext", null, el("h2", "", "Следующее улучшение"), ...kids.filter(Boolean));
  const all = button("Весь план", () => go("plan"), "link");
  if (!n) {
    const calm = c.full && !c.full.error;
    return box(el("p", calm ? "calm" : "", calm ? "Сейчас менять нечего" : c.exact.on ? "Примеряю вещи, обычно до минуты…" : c.exact.busy ? "Запускаю расчёт…" : "Нужен персонаж из Path of Building"), el("div", "buttons", null, button("Что искать", () => go("pick"))));
  }
  const s = n.step ? planStep(c, n.step) : null, where = n.place ? placeName(n.slot, n.place) : "";
  const title = n.title || (s ? s.title : `Ищи замену: ${where.toLowerCase()}`);
  const look = n.id != null ? button("Открыть вещь", () => open(n.slot, n.id), "btn main") : n.kind === "runes" ? button("Открыть руны", () => go("runes"), "btn main") : n.kind === "find" ? button("Что искать", () => { spotted = n.place; go("pick"); }, "btn main") : button("Открыть", () => go(n.tab || "plan"), "btn main");
  // Этап называем всегда: одна и та же руна бывает нужна только сейчас или только на картах.
  const soon = Math.abs(n.e?.life || 0) >= 0.5 || Math.abs(n.e?.damage || 0) >= 0.5, then = n.e?.later && Math.abs(n.e.later.life || 0) >= 0.5;
  const stage = c.profile.stage !== "leveling" ? "После кампании" : !n.e?.later ? "Сейчас, в кампании" : soon && then ? "И сейчас, и после кампании" : then ? "Пригодится после кампании" : "Только пока идёт кампания";
  const why = [n.why, ...(s?.more || [])].filter(Boolean);
  return box(el("p", "deedname", title), n.e ? el("div", "gains", null, ...[["Урон", n.e.damage], ["Живучесть", n.e.life]].filter((x) => tone(x[1]) !== "even").map((x) => shift(...x)), then && !soon ? shift("Живучесть", n.e.later.life) : null) : null, el("p", "stage", stage), el("div", "buttons", null, look, all), why.length ? more("Почему", ...why.map((t) => el("p", "", t))) : null);
}
function drawHome(c) {
  const s = c.sheet, n = s.now, auto = c.build && !c.profile.manual;
  const mana = n.mana ? (n.mana.seconds == null ? "не кончается" : `на ${n.mana.seconds} с стрельбы`) : null;
  const big = el("div", "bigs", null, n.damage != null ? el("div", "", null, el("strong", "", number(n.damage)), el("span", "", "урон в секунду")) : null, n.life != null ? el("div", "", null, el("strong", "", number(n.life)), el("span", "", "здоровье")) : null);
  const row = el("div", "vitals", null, ...[vital("Уклонение", n.evade != null ? `${Math.round(n.evade)}%` : null), vital("Атак в секунду", n.rate ? two(n.rate) : null), vital("Снарядов", n.arrows ?? null), vital("Мана", n.pool != null ? number(n.pool) : null, mana), vital("Дух", n.spirit != null ? number(n.spirit) : null, n.spiritFree ? `свободно ${number(n.spiritFree)}` : null), vital("Скорость бега", n.run != null ? `+${n.run}%` : null)].filter(Boolean));
  const notes = auto && c.exact.damage ? more("Подробнее о числах", el("div", "facts", null, ...[["Сила", c.now.str], ["Ловкость", c.now.dex], ["Интеллект", c.now.int], ["Урон по боссу", n.boss]].filter((x) => x[1] != null).map(([k, v]) => el("span", "", `${k} `, el("b", "", number(v))))), damageNote(c.exact)) : null;
  const alerts = c.alerts, shown = (list) => list.map((a) => { const b = button(null, () => go(a.tab), `alert ${a.level === "bad" ? "bad" : ""}`); b.append(el("i", "", "!"), el("span", "", a.text, a.more ? el("small", "", a.more) : null)); return b; });
  $("page-home").replaceChildren(
    el("section", "self", null, big, row, orbs(s), notes),
    el("div", "todo", null, nextCard(c),
      el("section", "plate", null, el("h2", "", alerts.length ? "Требует внимания" : "Всё в порядке"), ...shown(alerts.slice(0, 3)), alerts.length > 3 ? folded("alerts", `Ещё ${alerts.length - 3}`, el("div", "", null, ...shown(alerts.slice(3)))) : null, alerts.length ? null : el("p", "", "Срочного ничего нет."))));
}

// --- Подбор ---
let spotted = null;
const isDone = (s) => s.done ?? (!!s.gain && !["damage", "life", "boss", "hits", "run"].some((k) => s.gain[k] >= 0.5));
function pickDetail(c, s) {
  const name = placeName(s.slot, s.place), done = isDone(s), g = done ? null : s.gain, find = s.shop ? button(tries.get(s.place) ? shopWord(s.place) : "Найти на сайте", () => shop(s.place), "btn main") : null;
  const worn = s.worn && button("Что надето", () => { picked = cellAt(c, s.place); pickedId = null; go("hero"); });
  const cells = g ? [["Урон", g.damage], ["По боссу", g.boss], ["Живучесть", g.life], ["Крупный удар", g.hits], ["Скорость бега", g.run]].filter((x) => x[1] != null) : [];
  return el("section", "plate detail", null, el("h2", "", name), el("p", "", s.worn ? `Сейчас: ${s.worn.name}` : "Место свободно"),
    done ? el("p", "say", "Твоя вещь уже лучше нашего примера.") : s.use ? el("p", "say", `Ради чего: ${s.use}`) : null,
    s.main?.text ? el("p", `say ${s.main.tone || ""}`, s.main.text) : null,
    cells.length ? el("div", "cells", null, ...cells.map(([k, v]) => el("div", tone(v), null, el("span", "", k), el("b", "", bonus(v))))) : s.waiting ? el("p", "", "Считаю, что даст хорошая вещь…") : null,
    s.best ? el("p", "", null, "Уже найдена: ", button(s.best.name, () => open(s.slot, s.best.id), "link")) : null,
    el("div", "buttons", null, ...[find, worn].filter(Boolean)),
    s.why.length ? el("div", "", null, el("h3", "", done ? "Если искать ещё лучше" : "Искать свойства"), el("ul", "wants", null, ...s.why.map((t) => el("li", "", t)))) : null,
    s.about?.length || s.shop?.must?.length ? more("Что учесть", ...(s.about || []).map((t) => el("p", "", `${upper(t)}.`)), s.shop?.must?.length ? el("p", "", `Поиск требует: ${list_(s.shop.must)}.`) : null, s.shop?.lends?.length ? el("p", "", `Надетое даёт ${list_(s.shop.lends)}, без этого не надеть остальное.`) : null) : null);
}
// Цели: первые восемь на виду, «Стеклянная пушка» рядом со своей. Свои веса видны, только когда выбрано «Свой».
function aimBar(c) {
  const one = (a) => { const b = button(a.name, () => save({ aim: a.id }), "aim"); b.setAttribute("aria-pressed", String(a.id === c.profile.aim)); b.disabled = a.ready === false; if (a.about) b.title = a.about; return b; };
  const now = c.aims.find((a) => a.id === c.profile.aim), bar = el("div", "aims", null, ...c.aims.map(one));
  bar.setAttribute("role", "group"); bar.setAttribute("aria-label", "Цель");
  const axes = c.profile.aim === "custom" && c.axes?.length ? el("div", "axes", null, ...c.axes.map((x) => { const r = el("input"), v = c.profile.custom?.[x.id] ?? 0; Object.assign(r, { type: "range", min: 0, max: x.max, step: 1, value: v, id: `axis-${x.id}` }); r.addEventListener("change", () => save({ custom: { [x.id]: r.valueAsNumber } })); return el("label", "", x.name, el("output", "", ["не важно", "немного", "важно", "главное"][v] || v), r); })) : null;
  const blind = now?.blind?.length ? el("p", "blind", `В расчёт не входит: ${now.blind.join(", ")}.`) : null;
  return [bar, axes, blind];
}
// Условия покупки одной строкой, поля раскрываются.
const termsOf = (c) => `Покупаю ${c.profile.refit ? "весь набор заново" : "по одной вещи"}, ${c.profile.upto ? `уровень до ${c.profile.upto}` : "уровень любой"}, ${c.profile.budget ? `не дороже ${number(c.profile.budget)} ${c.profile.money === "div" ? "див." : "экз."}` : "без предела цены"}`;
function drawPick(c) {
  const list = c.slots, at = list.find((s) => s.place === spotted) || list[0];
  const row = (s) => {
    const b = button(null, () => { spotted = s.place; draw(last); }, "place"), done = isDone(s), g = done ? null : s.gain;
    b.setAttribute("aria-pressed", String(s === at));
    b.append(el("span", "n", s.n), icon(s.slot), el("strong", "", placeName(s.slot, s.place)), ...(done ? [el("span", "seek done", "твоя вещь уже лучше нашего примера")] : [el("span", "use", s.use || ""), el("span", "seek", s.seek.length ? s.seek.join(", ") : s.waiting ? "считаю…" : "пока нечего советовать")]),
      el("span", `num ${g ? tone(g.damage) : ""}`, g ? bonus(g.damage) : ""), el("span", `num ${g ? tone(g.life) : ""}`, g ? bonus(g.life) : ""));
    return b;
  };
  const typing = [purse, upto].find((x) => x === document.activeElement);
  $("page-pick").replaceChildren(...[el("h2", "ask", "Что хочешь улучшить?"), ...aimBar(c),
    el("div", "terms", null, folded("terms", termsOf(c), shopBar(c)), button("Прочитать скопированное", shopItem)),
    el("div", "picker", null, el("section", "places", null, el("div", "place head", null, el("span", "n"), el("span"), el("span", "", "Место"), el("span", "", "Ради чего"), el("span", "", "Что искать"), el("span", "num", "Урон"), el("span", "num", "Живучесть")), ...list.map(row)), at ? pickDetail(c, at) : null),
    c.small?.length ? el("div", "buttons extra", null, ...c.small.map((x) => button(x.name, async () => { const r = await window.api.shop(x.type, 0); $("state").textContent = r.error || "Поиск открыт в браузере"; }))) : null].filter(Boolean));
  if (typing) typing.focus({ preventScroll: true });
}

// --- Эндгейм ---
const BLOWS = [["physical", "Физический"], ["fire", "Огонь"], ["cold", "Холод"], ["lightning", "Молния"], ["chaos", "Хаос"]];
function drawEnd(c) {
  const n = c.sheet.now, h = n.hits, top = h && Math.max(...Object.values(h).filter(Number.isFinite)), rows = h ? BLOWS.filter(([k]) => Number.isFinite(h[k])) : [], low = rows.length && rows.reduce((a, b) => (h[b[0]] < h[a[0]] ? b : a))[0];
  $("blows").hidden = !rows.length;
  $("blows").replaceChildren(el("h2", "", "Какой удар переживёшь"), ...rows.map(([k, name]) => { const bar = el("i"); bar.style.width = `${Math.max(3, h[k] / top * 100)}%`; return el("div", `blow ${k} ${k === low ? "low" : ""}`, null, icon(k), el("span", "", name, k === low ? el("small", "", "слабое место") : null), el("div", "meter", null, bar), el("b", "", number(h[k]))); }),
    n.boss != null ? el("p", "", "Урон по боссу ", el("b", "", number(n.boss)), " в секунду") : "", el("p", "", "Один удар с полного здоровья, без уклонения."));
  drawDeath(c);
  drawMaps();
}
