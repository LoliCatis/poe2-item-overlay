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
// Чем персонаж держится, кроме здоровья: у каждого класса своё.
function guardOf(n) {
  if (n.evade >= 20) return ["defence", "evasion", "Уклонение", n.evade, "%"];
  if (n.es > 0 && n.es >= (n.life || 0) * 0.25) return ["defence", "es", "Энергощит", n.es];
  return n.armour > 0 ? ["defence", "armour", "Броня", n.armour] : ["defence", "evasion", "Уклонение", n.evade, "%"];
}
// --- Первый запуск: один шаг, одна главная кнопка ---
const pobKey = (text) => el("span", "pobkey", text);
const PICTURE = [["Слева вверху", "Import/Export Build"], ["Вход в игру в браузере", "Authorize with Path of Exile"], ["Появится выбор персонажа", "Start"], ["Дерево", "Passive Tree and Jewels"], ["Вещи и умения", "Items and Skills"], ["Сохрани под любым именем", "Ctrl + S"]];
const heroLine = (h) => [CLASS_NAMES[h.className] || h.className, h.level && `${h.level} уровень`].filter(Boolean).join(", ");
const told = (r) => { if (r?.error) $("state").textContent = r.error; };
function drawStart(c) {
  const s = c.start, b = c.build, box = (n, title, ...kids) => el("section", "plate start", null, n ? el("p", "stepno", `Шаг ${n} из 3`) : null, el("h2", "", title), ...kids.filter(Boolean));
  const others = (list, pick) => el("div", "heroes", null, ...list.map((h) => { const x = button(null, () => pick(h), "hero-pick"); x.append(el("b", "", h.name), el("small", "", heroLine(h))); return x; }));
  const folderLink = button("Персонаж сохранён в другой папке", () => window.api.folder(), "link");
  const page = s.step === "pob" ? box(1, "Поставь Path of Building", el("p", "", s.have ? "Персонажа вижу, а считать урон пока нечем. Это бесплатная программа, окно берёт расчёт у неё." : "Это бесплатная программа, которая считает урон. Дальше окно всё найдёт само."),
      el("div", "buttons", null, button("Скачать", () => window.api.pobApp(true), "btn main"), button("Уже стоит, показать папку", async () => told(await window.api.pobApp()))), el("p", "dim", "На странице возьми файл со словом Setup, установи и вернись сюда. Окно заметит само."))
    : s.step === "hero" ? box(2, "Загрузи своего персонажа", el("p", "", s.bare ? `В файле «${s.bare}» нет вещей. Нажми в Path of Building и Items and Skills.` : "Нажми в Path of Building эти кнопки по порядку. Окно подхватит персонажа само."),
      el("ol", "picture", null, ...PICTURE.map(([note, key]) => el("li", "", null, pobKey(key), el("small", "", note)))),
      el("div", "buttons", null, s.pob ? button("Открыть Path of Building", () => window.api.openPob(), "btn main") : null, folderLink),
      s.lone ? el("p", "dim", null, `Нашёл билд «${s.lone}», но он не из игры. `, button("Это мой, взять", () => { const f = c.builds.find((x) => x.name === s.lone); if (f) save({ pobFile: f.file }); }, "link")) : null)
    : box(3, "Это твой персонаж?", el("div", "me", null, el("b", "", b.name), el("span", "", heroLine(b))), el("div", "buttons", null, button("Да, это я", () => save({ met: true }), "btn main")),
      c.heroes.length > 1 ? el("div", "", null, el("p", "", "Или другой:"), others(c.heroes.filter((h) => !h.on), (h) => save({ pobFile: h.file, met: true }))) : folderLink);
  $("page-home").replaceChildren(page);
}
function drawHome(c) {
  $("page-home").classList.toggle("first", !!c.start);
  if (c.start) return drawStart(c);
  const s = c.sheet, n = s.now, auto = c.build && !c.profile.manual, dry = n.mana?.seconds != null;
  const big = el("div", "bigs", null, ...[["attack", "physical", "Урон", n.damage], ["attack", "accuracy", "По боссу", n.boss], ["defence", "life", "Здоровье", n.life], guardOf(n)].filter((x) => x[3] != null).map(([kind, ic, name, v, unit = ""]) => el("div", kind, null, el("strong", "", number(v) + unit), el("span", "", null, icon(ic), name))));
  const sides = el("div", "sides", null, ...[
    sideOf("attack", "physical", "Атака", pair(["wand", "staff", "sceptre"].includes(c.worn.find((w) => w.place === "Weapon 1")?.slot) ? "Применений в секунду" : "Атак в секунду", n.rate ? two(n.rate) : null), pair("Снарядов", n.arrows ?? null), pair("Скорость снарядов", n.flight != null ? signed(n.flight) + "%" : null), pair("Пронзание", n.pierce != null ? number(n.pierce) : null)),
    sideOf("supply", "mana", "Ресурсы", pair("Мана", n.pool != null ? number(n.pool) : null, n.mana ? (dry ? `на ${n.mana.seconds} с` : "не кончается") : "", dry && n.mana.seconds < 30), pair("Возврат маны", n.manaRegen != null ? `${two(n.manaRegen, 1)} в с` : null), pair("Дух", n.spirit != null ? number(n.spirit) : null, n.spiritFree != null ? `свободно ${number(n.spiritFree)}` : ""), pair("Бег", n.run != null ? `${n.run < 0 ? "−" : "+"}${Math.abs(n.run)}%` : null))].filter(Boolean));
  const notes = auto && c.exact.damage ? more("Подробнее о числах", el("div", "facts", null, ...[["Сила", c.now.str], ["Ловкость", c.now.dex], ["Интеллект", c.now.int]].filter((x) => x[1] != null).map(([k, v]) => el("span", "", `${k} `, el("b", "", number(v))))), damageNote(c.exact)) : null;
  // Уровень в игре растёт раньше файла. Указать его можно тут же: вещи откроются, остальные числа обновит файл.
  if (document.activeElement !== grew) grew.value = c.now.level;
  const hand = auto && c.build.level < c.now.level, source = auto ? el("div", "source", null, el("label", "", "Уровень сейчас", grew), el("span", "", `${hand ? `${c.sync?.log?.level === c.now.level ? "Уровень из журнала игры. " : ""}В файле ${c.build.level}, остальные числа тоже` : "Числа"} из файла, ${when(c.sync?.changed || c.build.time)}.`), button("Обновить файл", () => go("sync"), "link")) : el("p", "source", "Числа вписаны вручную.");
  const typing = document.activeElement === grew, alerts = c.alerts, shown = (list) => list.map((a) => { const b = button(null, () => go(a.tab), `alert ${a.level === "bad" ? "bad" : ""}`); b.append(el("i", "", "!"), el("span", "", a.text, a.more ? el("small", "", a.more) : null)); return b; });
  $("page-home").replaceChildren(
    el("section", "self", null, ...[big.childElementCount ? big : null, sides.childElementCount ? sides : null, el("div", "shield defence side-of", null, el("h3", "", null, icon("evasion"), "Сопротивления"), orbs(s)), source, notes].filter(Boolean)),
    el("div", "todo", null, nextCard(c),
      el("section", "plate", null, el("h2", "", alerts.length ? "Требует внимания" : "Всё в порядке"), ...shown(alerts.slice(0, 3)), alerts.length > 3 ? folded("alerts", `Ещё ${alerts.length - 3}`, el("div", "", null, ...shown(alerts.slice(3)))) : null, alerts.length ? null : el("p", "", "Срочного ничего нет.")),
      el("section", "plate", null, el("h2", "", "Награды у Реликта"), relic(c))));
  if (typing) grew.focus({ preventScroll: true });
}

// --- Пример для F3: своя нарисованная панель. Игру не трогаем, клавиш не жмём. ---
const MARKS = ["M4 12a8 8 0 1 0 16 0a8 8 0 1 0-16 0M12 9v6", "M12 4v16M5 8l14 4M6 18l6-3", "M5 5l14 14M19 5L5 19M12 3v6", "M6 20V9a6 6 0 0 1 12 0v11M3 14h18"];
let sample = null; // null: закрыт, { reading } или готовые строки
function rune(d) { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS("http://www.w3.org/2000/svg", "path"); s.setAttribute("viewBox", "0 0 24 24"); p.setAttribute("d", d); s.append(p); return s; }
async function playSample() {
  if (sample) { sample = null; return draw(last); }
  const mine = sample = { ...(await window.api.example()), reading: true };
  draw(last);
  setTimeout(() => { if (sample === mine) { mine.reading = false; draw(last); } }, 900);
}
function relic(c) {
  const key = c.profile.listKey, box = el("div", "relic", null, el("p", "", `В экспедиции открой список наград у Реликта и нажми ${key}: рядом с каждой появится цена.`), el("div", "buttons", null, button(sample ? "Убрать пример" : "Показать пример", playSample)));
  if (!sample) return box;
  box.append(el("div", "slab", null, el("h3", "", "Рунотворческие комбинации"), ...sample.rows.map((r, i) => el("div", `reward ${!sample.reading && r.best ? "best" : ""}`, null,
    el("div", "stone", null, el("span", "marks", null, ...MARKS.slice(0, 4 - i % 3).map(rune)), el("span", "", r.name)), sample.reading ? el("div", "cost wait", "…") : el("div", "cost", null, el("b", "", r.text), r.sub ? el("small", "", r.sub) : null)))),
    el("p", "blind", sample.reading ? `Нажата ${key}, читаю…` : `Это рисунок, не игра. ${sample.live ? "Цены настоящие, сейчас с обмена" : "Цены выдуманы"}. Зелёная самая дорогая.`));
  return box;
}

// --- Подбор ---
let spotted = null, wished = null;
const LEVELS = { high: "высокая", mid: "средняя", low: "низкая", trade: "спорно" };
// Пример слабее надетого не значит, что на рынке нет лучше: минусами не пугаем, но искать предлагаем.
const isDone = (s) => !!s.strong;
const plain = (v, unit) => (v == null ? "—" : typeof v === "number" ? `${two(v)}${unit || ""}` : v);
// Что даёт само свойство, без остальных: видно, ради чего его ищут.
function gives(r) {
  const g = r.gives, got = g ? [["урон", g.damage], ["живучесть", g.life]].filter((x) => x[1] >= 0.5).sort((a, b) => b[1] - a[1])[0] : null, x = el("td", "gives", got ? `${got[0]} ${bonus(got[1])}` : "");
  if (got) x.title = `Само свойство, если его ${plain(g.at, r.unit)}`;
  return x;
}
// Три вида одного места: надетое рядом с тем, что ищем, образец гайда и лучшая возможная. Строки у всех одни, меняется только последний столбец.
const VIEWS = [["mine", "Моя вещь"], ["guide", "По гайду"], ["ideal", "Идеальная"]];
let view = null;
function pickTable(c, s, rows) {
  const locks = c.profile.locks?.[s.place] || [], full = locks.length >= 4;
  const pin = (r) => {
    const x = el("td", "pins");
    if (!r.lock && !r.pinned) return x;
    const b = button(null, () => save({ locks: { [s.place]: locks.includes(r.id) ? locks.filter((y) => y !== r.id) : [...locks, r.id] } }), "pin");
    b.append(icon("pin")); b.disabled = full && !r.pinned; b.title = r.pinned ? "Открепить" : full ? "Закрепить можно четыре свойства" : "Закрепить: искать только с этим свойством";
    b.setAttribute("aria-label", `${b.title}: ${r.name}`); b.setAttribute("aria-pressed", String(!!r.pinned)); x.append(b); return x;
  };
  const one = (r) => { const h = el("th", "", upper(r.name)), g = gives(r); if (!g.textContent) h.colSpan = 2; return el("tr", r.kind, null, ...(g.textContent ? [h, g] : [h]), el("td", `now ${r.ok ? "ok" : ""}`, r.kind === "keep" && r.now == null ? "" : plain(r.now, r.unit)), el("td", "aimed", r.kind === "keep" || r.goal === undefined ? "" : r.goal == null ? "—" : `${plain(r.goal, r.unit)}${r.exact ? "" : "+"}`), pin(r)); };
  return rows.map(one);
}
function pickRows(c, s) {
  const q = s.req, kinds = [["must", "Обязательно"], ["keep", "Не потерять"], ["want", "Желательно"]], by = new Map(kinds.flatMap(([k]) => (q?.[k] || []).map((r) => [r.id, r])));
  const has = VIEWS.filter(([id]) => s.views?.[id]), now = has.find(([id]) => id === view)?.[0] || has[0]?.[0];
  const bar = has.length > 1 ? el("div", "views", null, ...has.map(([id, name]) => { const b = button(name, () => { view = id; draw(last); }); b.setAttribute("aria-pressed", String(id === now)); return b; })) : null;
  bar?.setAttribute("role", "group"); bar?.setAttribute("aria-label", "С чем сравнить");
  const mine = new Map((s.views?.mine?.rows || []).map((r) => [r.id, r.v]));
  // Без видов показываем условия поиска: сколько сейчас и сколько ищем.
  const goals = now ? s.views[now].rows.map((r) => ({ ...by.get(r.id), id: r.id, name: r.name, unit: r.unit, gives: r.gives ?? by.get(r.id)?.gives, kind: r.must ? "must" : "want", now: mine.get(r.id) ?? null, goal: now === "mine" ? by.get(r.id)?.goal : r.v, exact: now !== "mine", ok: by.get(r.id)?.ok ?? false })) : [...(q?.must || []).map((r) => ({ ...r, kind: "must" })), ...(q?.want || []).map((r) => ({ ...r, kind: "want" }))];
  const keep = (q?.keep || []).map((r) => ({ ...r, kind: "keep" })), must = goals.filter((r) => r.kind === "must"), want = goals.filter((r) => r.kind === "want"), fit = Math.max(3, 6 - must.length - keep.length), shown = want.length === fit + 1 ? fit + 1 : fit;
  const target = { guide: "Гайд", ideal: "Идеал" }[now] ?? "Ищем";
  // Слова над числами пишем один раз, в первой же строке с названием.
  const group = (title, rows, kind) => (rows.length ? [[title, kind], ...pickTable(c, s, rows)] : []);
  const table = (...rows) => el("table", "req", null, ...rows.map((r, i) => { if (!Array.isArray(r)) return r; const h = el("th", "", r[0]); h.colSpan = 2; return el("tr", `cap ${r[1]}`, null, h, el("td", "", i ? "" : "Сейчас"), el("td", "", i ? "" : target), el("td")); }));
  if (!goals.length && !keep.length) return [];
  return [bar, now === "ideal" ? el("p", "note", "Это расчёт, а не товар: есть ли такая на рынке, не знаем.") : null, table(...group(c.goalNow && !c.wish ? `Обязательно, ${c.goalNow.name}` : "Обязательно", must, "must"), ...group("Не потерять", keep, "keep"), ...group("Желательно", want.slice(0, shown), "want")),
    want.length > shown ? more(`Ещё желательные: ${want.length - shown}`, table(...pickTable(c, s, want.slice(shown)))) : null].filter(Boolean);
}
// Из чего сложилось число в столбце и какие цели набора уже закрыты.
function pickWhy(c, s) {
  const list = (names) => names.join(", "), way = c.cols?.some((k) => k.id === "done"), all = (s.parts || []).filter((x) => x.v);
  const parts = !all.length ? null : way ? `До гайда не хватает: ${list(all.map((x) => `${x.name} ${two(x.v)}%`))}.` : `Польза ${s.cells?.score?.text || ""} сложилась так: ${list(all.map((x) => `${x.name} ${x.v > 0 ? "+" : "−"}${two(Math.abs(x.v))}`))}. Это прогноз по примеру хорошей находки, а не по настоящей вещи.`;
  const { done = [], left = [] } = s.closed || {};
  return [done.length ? `Закрыто: ${list(done)}.` : null, left.length ? `Осталось: ${list(left)}.` : null, parts].filter(Boolean).map((t) => el("p", "", t));
}
function pickDetail(c, s) {
  const name = placeName(s.slot, s.place), done = isDone(s), q = s.req, find = s.shop ? button(tries.get(s.place) ? shopWord(s.place) : "Найти на сайте", () => shop(s.place), "btn main") : null;
  const worn = s.worn && button("Что надето", () => { picked = cellAt(c, s.place); pickedId = null; go("hero"); }), why = pickWhy(c, s);
  const beat = done && s.beat?.length ? `Твоя крепкая. Ищи вещь не хуже по свойствам: ${s.beat.map((x) => `${x.name} ${plain(x.goal, x.unit)}`).join(", ")}. Обойдёт ли она твою, точно скажет F4.` : null;
  const notes = [...s.why.filter((t) => !q || !/^(Ищи:|столько дала бы)/.test(t)).map(upper), s.views?.ideal?.note && `Идеальная: ${s.views.ideal.note}`, s.shop?.must?.length && `Поиск требует: ${list_(s.shop.must)}.`, s.shop?.lends?.length && `Надетое даёт ${list_(s.shop.lends)}, без этого не надеть остальное.`].filter(Boolean);
  const say = done ? beat || "Наш пример слабее твоей вещи. На рынке бывает и лучше." : s.main?.text ? (s.state === "set" ? `Закрыто ${s.main.text}` : s.main.text) : s.waiting ? "Считаю, что даст хорошая вещь…" : "";
  return el("section", "plate detail", null, el("div", "top", null, icon(s.slot), el("div", "", null, el("h2", "", name), el("p", "", s.worn ? s.worn.name : "Место свободно"))),
    say ? (why.length && !done ? folded(`why${s.place}`, say, el("div", "inner", null, ...why)) : el("p", "say", say)) : null,
    s.best ? el("p", "say", null, "Уже найдена: ", button(s.best.name, () => open(s.slot, s.best.id), "link")) : null,
    s.reach && s.reach.id !== s.best?.id ? el("p", "say", null, "Видели у торговца: ", button(s.reach.name, () => open(s.slot, s.reach.id), "link"), `, ${two(s.reach.cost)} экз.`) : null,
    el("div", "buttons", null, ...[find, worn].filter(Boolean)), ...pickRows(c, s),
    !q && s.why.length ? el("ul", "wants", null, ...s.why.map((t) => el("li", "", t))) : null,
    notes.length ? more("Откуда это", ...notes.map((t) => el("p", "", t))) : null);
}
// Своя цель: наборы ползунков от 0 до 100. Записываем, когда ползунок отпустили.
let sure = null; // что игрок собрался удалить: спрашиваем один раз тут же, на кнопке
const twice = (key, text, act) => { const b = button(sure === key ? "Точно удалить?" : text, () => { if (sure === key) { sure = null; act(); } else { sure = key; draw(last); } }, `link ${sure === key ? "warn" : ""}`); b.addEventListener("blur", () => { if (sure === key) { sure = null; b.textContent = text; b.classList.remove("warn"); } }); return b; };
function mixPlate(c) {
  const { list, at, most, empty } = c.mixes, now = list.find((m) => m.id === at), mix = (op) => save({ mix: op }), tabs = el("div", "mixes", null, ...list.map((m) => { const b = button(m.name, () => mix({ id: m.id }), "aim"); b.setAttribute("aria-pressed", String(m.id === at)); return b; }), list.length < most ? button("Добавить", () => mix({ add: true }), "link") : null);
  const name = el("input"); Object.assign(name, { id: "mixName", value: now.name, maxLength: 30 }); name.setAttribute("aria-label", "Название цели"); name.addEventListener("change", () => mix({ name: name.value }));
  const bars = el("div", "axes", null, ...c.axes.map((x) => {
    const r = el("input"), out = el("output", "", now.w[x.id] ?? 0); Object.assign(r, { type: "range", min: 0, max: 100, step: 1, value: now.w[x.id] ?? 0, id: `axis-${x.id}` });
    r.addEventListener("input", () => { out.textContent = r.value; }); r.addEventListener("change", () => mix({ w: { [x.id]: r.valueAsNumber } }));
    const line = el("label", now.w[x.id] ? "" : "off", x.name, out, r); if (x.inside) line.title = "Уже внутри урона: ведёт поиск, но в «Пользу» второй раз не идёт"; return line;
  }));
  return el("section", "plate mix", null, el("div", "mixhead", null, tabs, name, list.length > 1 ? twice(`mix${at}`, "Удалить", () => mix({ id: at, remove: true })) : null), bars,
    empty ? el("p", "warn", "Подними урон или живучесть: без них сравнить вещи нечем, пока считаю по начальным.") : el("p", "blind", "0 значит не важно. Чего нельзя терять ни за что, отметь в условиях «Комплекта» или закрепи булавкой."));
}
// «Хочу больше…»: одна характеристика и места, где её выгоднее взять. Нажал на место, справа открылось, что искать.
function wishPlate(c) {
  const x = c.wish;
  if (!x) return null;
  const row = (r, i) => {
    const b = button(null, () => { spotted = r.place; draw(last); }, "wishrow"), prop = r.prop && r.prop.toLowerCase() !== x.name.toLowerCase() && x.id === "mana" ? r.prop : null;
    b.setAttribute("aria-pressed", String(r.place === spotted));
    b.append(icon(r.slot), el("span", "", null, el("b", "", `${i + 1}. ${placeName(r.slot, r.place)}`), el("span", "num", null, prop ? `${prop} ` : "", `${plain(r.now ?? 0, r.unit)} → `, el("b", "up", plain(r.can, r.unit))), el("small", r.loss && !r.strong ? "loss" : "", r.strong ? "твой сейчас сильнее" : r.loss || "войдёт без потерь")));
    return b;
  };
  const tiles = (list, from) => el("div", "wishrows", null, ...list.map((r, i) => row(r, i + from))), rest = x.rows.slice(4);
  return el("section", "plate wishes", null, el("h2", "", `${upper(x.name)}: где взять`), x.rows.length ? tiles(x.rows.slice(0, 4), 0) : null, rest.length ? folded("wishmore", `Ещё места: ${rest.length}`, tiles(rest, 4)) : null, x.note ? el("p", "blind", `${x.note}.`) : x.rows.length ? null : el("p", "", "На вещах это не взять."));
}
// Цели: первые восемь на виду, «Стеклянная пушка» рядом со своей. Свои веса видны, только когда выбрано «Свой».
function aimBar(c) {
  const one = (a) => { const b = button(a.name, () => save({ aim: a.id }), "aim"); b.setAttribute("aria-pressed", String(a.id === c.profile.aim)); b.disabled = a.ready === false; if (a.about) b.title = a.about; return b; };
  const bar = el("div", "aims", null, el("h2", "ask", "Цель"), ...c.aims.filter((a) => a.ready || a.id === c.profile.aim).map(one));
  bar.setAttribute("role", "group"); bar.setAttribute("aria-label", "Цель");
  if (c.wishes?.length) { const box = el("select"); box.id = "wish"; box.append(new Option("не выбрано", ""), ...c.wishes.map((x) => new Option(x.name, x.id))); box.value = c.profile.wish || ""; box.addEventListener("change", () => save({ wish: box.value })); bar.append(el("label", "wish", "Хочу больше", box)); }
  const axes = c.profile.aim === "custom" && c.mixes ? mixPlate(c) : null;
  return [bar, axes, wishPlate(c)];
}
// --- Сравнение сборок ---
let looked = false;
function lookSnaps(on) { if (looked !== on) { looked = on; window.api.snap({ look: on }); } }
async function snapDo(op, done) { const r = await window.api.snap(op); $("state").textContent = r.ok ? done || "" : `Не вышло: ${r.error}`; }
const saveSnap = (c) => { const b = button("Сохранить текущую сборку", () => { const name = $("page-compare").querySelector("#snapName")?.value || ""; const box = $("page-compare").querySelector("#snapName"); if (box) box.value = ""; snapDo({ name }, "Сборка сохранена"); }, "btn main"); b.disabled = !c.snaps.can || c.snaps.list.length >= c.snaps.most; return b; };
function drawCompare(c) {
  lookSnaps(true);
  const { list, open: o, most, can } = c.snaps, box = el("input"); Object.assign(box, { id: "snapName", maxLength: 40, placeholder: "например, до нового лука" }); box.setAttribute("aria-label", "Название сборки");
  const full = list.length >= most, keep = el("section", "plate", null, el("h2", "", "Сохранить"), el("p", "", "Запомню всё, что на тебе сейчас. После переодевания покажу, что стало лучше, а что хуже."), el("label", "snapname", "Название", box), el("div", "buttons", null, saveSnap(c)),
    !can ? el("p", "warn", "Нужен персонаж из Path of Building.") : full ? el("p", "warn", `Сохранено уже ${most}. Удали лишнюю, чтобы добавить новую.`) : null);
  const titled = (s) => s.name || when(s.at), rows = el("section", "plate", null, el("h2", "", "Сохранённые"), list.length ? el("div", "snaps", null, ...[...list].reverse().map((s) => { const b = button(null, () => snapDo({ open: s.id }), "snap"); b.append(el("b", "", titled(s)), el("small", "", [s.name && when(s.at), s.level && `${s.level} уровень`].filter(Boolean).join(", "))); b.setAttribute("aria-pressed", String(s.id === o?.id)); return el("div", "", null, b, twice(`snap${s.id}`, "Удалить", () => snapDo({ remove: s.id }, "Удалено"))); })) : el("p", "", "Пока пусто."));
  const at = o && list.find((s) => s.id === o.id), name = (x) => (x ? x.name : "пусто"), e = o?.e;
  const result = !o ? el("section", "plate", null, el("h2", "", "Было и стало"), el("p", "", "Сохрани сборку сейчас, потом переоденься и загляни сюда."))
    : el("section", "plate next", null, el("h2", "", `${titled(at)} и сейчас`), !o.rows.length ? el("p", "calm", "С тех пор вещи не менялись.") : null,
      o.rows.length ? el("div", "swapped", null, el("h3", "", MANY(o.rows.length, "вещь сменилась", "вещи сменились", "вещей сменилось")), ...o.rows.map((r) => el("div", "swapline", null, icon(r.slot), el("span", "", null, el("small", "", placeName(r.slot, r.place)), el("span", "", null, name(r.was), " → ", el("b", "", name(r.now))))))) : null,
      e ? el("div", "", null, hero(e), ...changeTables({ past: true, exact: e, resists: Object.keys(RESIST).map((key) => ({ key, from: Math.round(e.was[key]), to: Math.round(e.now[key]) })).filter((x) => x.from !== x.to), extra: [["speed", "rate", ""], ["run", "run", "%"], ["arrows", "arrows", ""], ["rarity", "loot", "%"]].map(([id, k, unit]) => ({ id, unit, from: e.was[k], to: e.now[k] })).filter((x) => x.from != null && x.to != null) }), folded("snapall", e.later ? "Все числа, сейчас и после кампании" : "Все числа", stageTable(e, !!e.later))) : o.failed ? el("p", "warn", "Прежнюю сборку посчитать не вышло.") : !c.exact.on ? el("p", "", c.exact.busy ? "Запускаю расчёт…" : "Нужен расчёт Path of Building.") : o.waiting ? el("p", "", "Примеряю прежние вещи…") : null,
      o.rows.some((r) => !r.counted) ? el("p", "blind", `Не вошли в расчёт: ${o.rows.filter((r) => !r.counted).map((r) => placeName(r.slot, r.place).toLowerCase()).join(", ")}.`) : null,
      e ? el("p", "blind", "Обе сборки на твоём нынешнем уровне, дереве и камнях: разница только в вещах.") : null,
      o.all && [["damage"], ["life"]].some(([k]) => Math.abs((o.all[k] || 0) - (e?.[k] || 0)) >= 1) ? el("p", "", `С того дня вместе с уровнем, деревом и камнями: урон ${fine(o.all.damage)}, по боссу ${fine(o.all.boss)}, живучесть ${fine(o.all.life)}.`) : null);
  const typed = document.activeElement?.id === "snapName" ? { v: document.activeElement.value, at: document.activeElement.selectionStart } : null, kept = $("page-compare").querySelector("#snapName")?.value;
  if (kept) box.value = kept;
  $("page-compare").replaceChildren(el("div", "plan", null, el("div", "stack", null, result), el("div", "stack", null, keep, rows)));
  if (typed) { box.focus(); box.setSelectionRange(typed.at, typed.at); }
}
// Столбцы у каждой цели свои. Пока своих нет, показываем урон и живучесть.
const BASIC = [{ id: "damage", name: "Урон" }, { id: "life", name: "Живучесть" }];
const cellOfSlot = (s, id) => s.cells ? s.cells[id] : s.gain?.[id] == null ? null : { text: bonus(s.gain[id]), tone: tone(s.gain[id]) };
function drawPick(c) {
  // Выбрал новое «Хочу больше»: сразу открываем лучшее для него место.
  if ((c.wish?.id || "") !== wished && (c.wish?.rows.length || !c.wish)) { if (wished !== null && c.wish) spotted = c.wish.rows[0].place; wished = c.wish?.id || ""; }
  const list = c.slots, at = list.find((s) => s.place === spotted) || list[0], cols = (c.cols?.length ? c.cols : BASIC).slice(0, 4), levels = list.some((s) => s.level);
  const row = (s) => {
    const b = button(null, () => { spotted = s.place; draw(last); }, "place"), done = isDone(s), names = upper(s.seek.join(", "));
    b.setAttribute("aria-pressed", String(s === at));
    const seek = el("span", "seek", names || (s.waiting ? "считаю…" : "")); seek.title = names;
    b.append(el("span", "n", s.n), icon(s.slot), el("strong", "", placeName(s.slot, s.place)), seek,
      ...(done ? [el("span", "seek done", "наш пример слабее твоей")] : cols.map((k) => { const x = cellOfSlot(s, k.id), e = el("span", `num ${x ? x.tone || "even" : "even"} ${x?.blind ? "blind" : ""}`, x?.text || "—"); if (["score", "done"].includes(k.id)) e.title = pickWhy(c, s).map((p) => p.textContent).join("\n"); return e; })),
      ...(levels && !done ? [el("span", `level ${s.level || ""}`, LEVELS[s.level] || "")] : []));
    return b;
  };
  const typing = [purse, upto].find((x) => x === document.activeElement);
  const blind = c.aims.find((a) => a.id === c.profile.aim)?.blind;
  const places = el("section", "places", null, el("div", "place head", null, el("span", "n"), el("span"), el("span", "", "Место"), el("span", "", "Что искать"), ...cols.map((k) => el("span", "num", k.name)), ...(levels ? [el("span", "num", "Важность")] : [])), ...list.map(row),
    cols.some((k) => list.some((s) => s.cells?.[k.id]?.blind)) ? el("p", "blind", "* Path of Building этого не считает, сравнены сами строки вещей.") : null,
    c.rank?.busy ? el("p", "blind", "Считаю под эту цель…") : c.rank?.text ? el("p", "blind", `${c.rank.text}.`) : null, blind?.length ? el("p", "blind", `В расчёт не входит: ${blind.join(", ")}.`) : null);
  places.style.setProperty("--cols", cols.length); places.style.setProperty("--span", cols.length + (levels ? 1 : 0)); places.classList.toggle("bare", !levels); places.classList.toggle("stale", !!c.rank?.busy);
  $("page-pick").replaceChildren(...[...aimBar(c), shopBar(c), el("div", "picker", null, places, at ? pickDetail(c, at) : null),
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
