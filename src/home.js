"use strict";
// Главная, подбор и эндгейм. Крупно одно главное, остальное по нажатию. Данные собирают board.js и slots.js.
// Булавка нарисована здесь: в наборе значков её нет.
window.ICONS.pin = "M320 32l160 160-40 24-88 88v96l-40 40-104-104L80 480H32v-48l144-128L72 200l40-40h96l88-88z";
const two = (n, d = 2) => exactly(n, d);
const bonus = (n) => (n == null ? null : Math.round(Math.abs(n) * 10) ? fine(n) : "0%");
// Знак дублируем стрелкой: по одному цвету рост и потерю различит не каждый.
const shift = (name, n) => (n == null ? null : el("span", `shift ${tone(n)}`, null, name ? `${name} ` : "", el("b", "", bonus(n))));
const more = (title, ...kids) => folded(title, title, el("div", "inner", null, ...kids.filter(Boolean)));

// --- Главная ---
const pair = (name, value, note, warn) => (value == null ? null : el("div", "pair", null, el("span", "", name), el("b", warn ? "warn" : "", value, note ? el("small", "", ` ${note}`) : null)));
const sideOf = (kind, ic, title, ...rows) => (rows.some(Boolean) ? el("div", `side-of ${kind}`, null, el("h3", "", null, icon(ic), title), ...rows) : null);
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
  const act = n.act || {}, step = c.full?.steps?.[0], s = step && step.kind === act.kind ? planStep(c, step) : null, where = act.place ? placeName(act.slot, act.place) : "";
  const title = s ? s.title : act.kind === "find" && where ? `Ищи замену: ${where.toLowerCase()}` : n.title;
  const look = act.id != null ? button("Открыть вещь", () => open(act.slot, act.id), "btn main") : act.kind === "runes" ? button("Открыть руны", () => go("runes"), "btn main") : act.kind === "find" ? button("Что искать", () => { spotted = act.place; go("pick"); }, "btn main") : button("Открыть", () => go(act.tab || "plan"), "btn main");
  // Этап называем всегда: одна и та же руна бывает нужна только сейчас или только на картах.
  const soon = Math.abs(n.e?.life || 0) >= 0.5 || Math.abs(n.e?.damage || 0) >= 0.5, then = n.e?.later && Math.abs(n.e.later.life || 0) >= 0.5;
  const stage = c.profile.stage !== "leveling" ? "После кампании" : !n.e?.later ? "Сейчас, в кампании" : soon && then ? "И сейчас, и после кампании" : then ? "Пригодится после кампании" : "Только пока идёт кампания";
  const why = [...new Set([...(s?.more || []), ...(n.why || []).filter((t) => !s || !/^(Руны: |В «)/.test(t))].filter(Boolean).map(upper))];
  return box(el("p", "deedname", title), n.e ? el("div", "gains", null, ...[["Урон", n.e.damage], ["Живучесть", n.e.life]].filter((x) => tone(x[1]) !== "even").map((x) => shift(...x)), then && !soon ? shift("Живучесть", n.e.later.life) : null) : null, el("p", "stage", stage), el("div", "buttons", null, look, all), why.length ? more("Почему", ...why.map((t) => el("p", "", t))) : null);
}
const grew = el("input");
Object.assign(grew, { type: "number", min: 1, max: 100, step: 1, id: "levelNow" });
grew.addEventListener("change", () => { if (grew.reportValidity() && grew.value) save({ levelNow: grew.valueAsNumber }); });
function drawHome(c) {
  const s = c.sheet, n = s.now, auto = c.build && !c.profile.manual, dry = n.mana?.seconds != null;
  const big = el("div", "bigs", null, ...[["attack", "physical", "Урон", n.damage], ["attack", "accuracy", "По боссу", n.boss], ["defence", "life", "Здоровье", n.life], ["defence", "evasion", "Уклонение", n.evade, "%"]].filter((x) => x[3] != null).map(([kind, ic, name, v, unit = ""]) => el("div", kind, null, el("strong", "", number(v) + unit), el("span", "", null, icon(ic), name))));
  const sides = el("div", "sides", null, ...[
    sideOf("attack", "physical", "Атака", pair("Атак в секунду", n.rate ? two(n.rate) : null), pair("Снарядов", n.arrows ?? null), pair("Скорость снарядов", n.flight != null ? signed(n.flight) + "%" : null), pair("Пронзание", n.pierce != null ? number(n.pierce) : null)),
    sideOf("supply", "mana", "Ресурсы", pair("Мана", n.pool != null ? number(n.pool) : null, n.mana ? (dry ? `на ${n.mana.seconds} с` : "не кончается") : "", dry && n.mana.seconds < 30), pair("Возврат маны", n.manaRegen != null ? `${two(n.manaRegen, 1)} в с` : null), pair("Дух", n.spirit != null ? number(n.spirit) : null, n.spiritFree != null ? `свободно ${number(n.spiritFree)}` : ""), pair("Бег", n.run != null ? `+${n.run}%` : null))].filter(Boolean));
  const notes = auto && c.exact.damage ? more("Подробнее о числах", el("div", "facts", null, ...[["Сила", c.now.str], ["Ловкость", c.now.dex], ["Интеллект", c.now.int]].filter((x) => x[1] != null).map(([k, v]) => el("span", "", `${k} `, el("b", "", number(v))))), damageNote(c.exact)) : null;
  // Уровень в игре растёт раньше файла. Указать его можно тут же: вещи откроются, остальные числа обновит файл.
  if (document.activeElement !== grew) grew.value = c.now.level;
  const hand = auto && c.build.level < c.now.level, source = auto ? el("div", "source", null, el("label", "", "Уровень сейчас", grew), el("span", "", `${hand ? `В файле ${c.build.level}, остальные числа тоже` : "Числа"} из файла, ${when(c.sync?.changed || c.build.time)}.`), button("Обновить файл", () => go("sync"), "link")) : el("p", "source", "Числа вписаны вручную.");
  const typing = document.activeElement === grew, alerts = c.alerts, shown = (list) => list.map((a) => { const b = button(null, () => go(a.tab), `alert ${a.level === "bad" ? "bad" : ""}`); b.append(el("i", "", "!"), el("span", "", a.text, a.more ? el("small", "", a.more) : null)); return b; });
  $("page-home").replaceChildren(
    el("section", "self", null, ...[big.childElementCount ? big : null, sides.childElementCount ? sides : null, el("div", "shield defence side-of", null, el("h3", "", null, icon("evasion"), "Сопротивления"), orbs(s)), source, notes].filter(Boolean)),
    el("div", "todo", null, nextCard(c),
      el("section", "plate", null, el("h2", "", alerts.length ? "Требует внимания" : "Всё в порядке"), ...shown(alerts.slice(0, 3)), alerts.length > 3 ? folded("alerts", `Ещё ${alerts.length - 3}`, el("div", "", null, ...shown(alerts.slice(3)))) : null, alerts.length ? null : el("p", "", "Срочного ничего нет."))));
  if (typing) grew.focus({ preventScroll: true });
}

// --- Подбор ---
let spotted = null;
const LEVELS = { high: "высокая", mid: "средняя", low: "низкая", trade: "спорно" };
// Пример слабее надетого не значит, что на рынке нет лучше: минусами не пугаем, но искать предлагаем.
const isDone = (s) => !!s.strong;
const plain = (v, unit) => (v == null ? "—" : typeof v === "number" ? `${two(v)}${unit || ""}` : v);
// Что даёт само свойство, без остальных: видно, ради чего его ищут.
function gives(r) {
  const g = r.gives, got = g ? [["урон", g.damage], ["живучесть", g.life]].filter((x) => x[1] >= 0.5) : [];
  if (!got.length) return null;
  const x = el("small", "", got.map(([k, v]) => `${k} ${bonus(v)}`).join(", ")); x.title = `Само свойство, если его ${plain(g.at, r.unit)}`; return x;
}
function reqTable(c, s, kind, title, rows) {
  if (!rows?.length) return null;
  const locks = c.profile.locks?.[s.place] || [], keep = kind === "keep";
  const full = locks.length >= 4, pin = (r) => { if (!r.lock && !r.pinned) return null; const b = button(null, () => save({ locks: { [s.place]: locks.includes(r.id) ? locks.filter((x) => x !== r.id) : [...locks, r.id] } }), "pin"); b.append(icon("pin")); b.disabled = full && !r.pinned; b.title = r.pinned ? "Открепить" : full ? "Закрепить можно четыре свойства" : "Закрепить: искать только с этим свойством"; b.setAttribute("aria-label", `${b.title}: ${r.name}`); b.setAttribute("aria-pressed", String(!!r.pinned)); return b; };
  return el("table", `req ${kind}`, null, el("caption", "", title), keep ? null : el("tr", "cap", null, el("th"), el("td", "", "Сейчас"), el("td", "", "Ищем"), el("td")),
    ...rows.map((r) => el("tr", "", null, el("th", "", upper(r.name), gives(r)), keep ? el("td") : null, el("td", keep ? "" : `now ${r.ok ? "ok" : ""}`, keep && r.now == null ? "" : plain(r.now, r.unit)), keep ? null : el("td", "", r.goal == null ? "—" : `${plain(r.goal, r.unit)}+`), el("td", "", null, ...[pin(r)].filter(Boolean)))));
}
function pickDetail(c, s) {
  const name = placeName(s.slot, s.place), done = isDone(s), q = s.req, find = s.shop ? button(tries.get(s.place) ? shopWord(s.place) : "Найти на сайте", () => shop(s.place), "btn main") : null;
  const worn = s.worn && button("Что надето", () => { picked = cellAt(c, s.place); pickedId = null; go("hero"); });
  const first = (rows) => { const open = rows?.slice(0, 5) || [], rest = rows?.slice(5) || []; return [open, rest]; }, [must, mustMore] = first(q?.must), [want, wantMore] = first(q?.want);
  const notes = [...s.why, s.shop?.must?.length && `Поиск требует: ${list_(s.shop.must)}.`, s.shop?.lends?.length && `Надетое даёт ${list_(s.shop.lends)}, без этого не надеть остальное.`].filter(Boolean);
  return el("section", "plate detail", null, el("div", "top", null, icon(s.slot), el("div", "", null, el("h2", "", name), el("p", "", s.worn ? s.worn.name : "Место свободно"))),
    done ? el("p", "say", "Наш пример слабее твоей вещи. На рынке бывает и лучше.") : s.main?.text ? el("p", "say", s.state === "set" ? `Закрыто ${s.main.text}` : s.main.text) : s.waiting ? el("p", "say", "Считаю, что даст хорошая вещь…") : null,
    s.best ? el("p", "say", null, "Уже найдена: ", button(s.best.name, () => open(s.slot, s.best.id), "link")) : null,
    el("div", "buttons", null, ...[find, worn].filter(Boolean)),
    reqTable(c, s, "must", c.goalNow ? `Обязательно, ${c.goalNow.name}` : "Обязательно", must), reqTable(c, s, "keep", "Не потерять", q?.keep), reqTable(c, s, "want", "Желательно", want),
    mustMore.length || wantMore.length ? more("Ещё свойства", reqTable(c, s, "must", "Обязательно", mustMore), reqTable(c, s, "want", "Желательно", wantMore)) : null,
    !q && s.why.length ? el("ul", "wants", null, ...s.why.map((t) => el("li", "", t))) : null,
    notes.length ? more("Откуда это", ...notes.map((t) => el("p", "", t))) : null);
}
// Цели: первые восемь на виду, «Стеклянная пушка» рядом со своей. Свои веса видны, только когда выбрано «Свой».
function aimBar(c) {
  const one = (a) => { const b = button(a.name, () => save({ aim: a.id }), "aim"); b.setAttribute("aria-pressed", String(a.id === c.profile.aim)); b.disabled = a.ready === false; if (a.about) b.title = a.about; return b; };
  const bar = el("div", "aims", null, ...c.aims.map(one));
  bar.setAttribute("role", "group"); bar.setAttribute("aria-label", "Цель");
  const axes = c.profile.aim === "custom" && c.axes?.length ? el("div", "axes", null, ...c.axes.map((x) => { const r = el("input"), v = c.profile.custom?.[x.id] ?? 0; Object.assign(r, { type: "range", min: 0, max: x.max, step: 1, value: v, id: `axis-${x.id}` }); r.addEventListener("change", () => save({ custom: { [x.id]: r.valueAsNumber } })); return el("label", "", x.name, el("output", "", ["не важно", "немного", "важно", "главное"][v] || v), r); })) : null;
  return [bar, axes];
}
// Столбцы у каждой цели свои. Пока своих нет, показываем урон и живучесть.
const BASIC = [{ id: "damage", name: "Урон" }, { id: "life", name: "Живучесть" }];
const cellOfSlot = (s, id) => s.cells ? s.cells[id] : s.gain?.[id] == null ? null : { text: bonus(s.gain[id]), tone: tone(s.gain[id]) };
function drawPick(c) {
  const list = c.slots, at = list.find((s) => s.place === spotted) || list[0], cols = (c.cols?.length ? c.cols : BASIC).slice(0, 4), levels = list.some((s) => s.level);
  const row = (s) => {
    const b = button(null, () => { spotted = s.place; draw(last); }, "place"), done = isDone(s), names = upper(s.seek.join(", "));
    b.setAttribute("aria-pressed", String(s === at));
    const seek = el("span", "seek", names || (s.waiting ? "считаю…" : "")); seek.title = names;
    b.append(el("span", "n", s.n), icon(s.slot), el("strong", "", placeName(s.slot, s.place)), seek,
      ...(done ? [el("span", "seek done", "наш пример слабее твоей")] : cols.map((k) => { const x = cellOfSlot(s, k.id), e = el("span", `num ${x ? x.tone || "even" : "even"} ${x?.blind ? "blind" : ""}`, x?.text || "—"); return e; })),
      ...(levels && !done ? [el("span", `level ${s.level || ""}`, LEVELS[s.level] || "")] : []));
    return b;
  };
  const typing = [purse, upto].find((x) => x === document.activeElement);
  const blind = c.aims.find((a) => a.id === c.profile.aim)?.blind;
  const places = el("section", "places", null, el("div", "place head", null, el("span", "n"), el("span"), el("span", "", "Место"), el("span", "", "Что искать"), ...cols.map((k) => el("span", "num", k.name)), ...(levels ? [el("span", "num", "Важность")] : [])), ...list.map(row),
    cols.some((k) => list.some((s) => s.cells?.[k.id]?.blind)) ? el("p", "blind", "* Path of Building этого не считает, сравнены сами строки вещей.") : null,
    c.rank?.busy ? el("p", "blind", "Считаю под эту цель…") : c.rank?.text ? el("p", "blind", `${c.rank.text}.`) : null, blind?.length ? el("p", "blind", `В расчёт не входит: ${blind.join(", ")}.`) : null);
  places.style.setProperty("--cols", cols.length); places.style.setProperty("--span", cols.length + (levels ? 1 : 0)); places.classList.toggle("bare", !levels); places.classList.toggle("stale", !!c.rank?.busy);
  $("page-pick").replaceChildren(...[el("h2", "ask", "Что хочешь улучшить?"), ...aimBar(c), shopBar(c), el("div", "picker", null, places, at ? pickDetail(c, at) : null),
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
