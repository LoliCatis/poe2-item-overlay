"use strict";
const $ = (id) => document.getElementById(id);
const FIELDS = { level: "Уровень", str: "Сила", dex: "Ловкость", int: "Интеллект", fire: "Огонь, %", cold: "Холод, %", lightning: "Молния, %", chaos: "Хаос, %" };
// Ячейка -> [что лежит, место в файле PoB]
const CELLS = {
  main: ["weapon", "Weapon 1"], helmet: ["helmet"], amulet: ["amulet"], off: ["weapon", "Weapon 2"],
  r1: ["ring", "Ring 1"], body: ["body_armour"], r2: ["ring", "Ring 2"], r3: ["ring", "Ring 3"],
  gloves: ["gloves"], belt: ["belt"], boots: ["boots"], jewel: ["jewel"],
  f1: ["life_flask", "Flask 1"], c1: ["charm", "Charm 1"], c2: ["charm", "Charm 2"], c3: ["charm", "Charm 3"], f2: ["mana_flask", "Flask 2"],
};
const FLASKS = { life_flask: "flask", mana_flask: "flask", charm: "other" };
// Шесть разделов. Внутри раздела свои страницы, «Обновление» открывает кнопка сверху.
const SECTIONS = [["Главная", [["home", "Главная"]]], ["Экипировка", [["pick", "Подбор"], ["hero", "Вещи"], ["plan", "План"], ["sets", "Комплект"], ["compare", "Сравнение"], ["runes", "Руны"], ["history", "История"]]], ["Развитие", [["builds", "Билды"], ["gems", "Умения"], ["tree", "Дерево"], ["rewards", "Награды"]]],
  ["Рынок", [["market", "Рынок"]]], ["Эндгейм", [["end", "Эндгейм"]]], ["Настройки", [["settings", "Настройки"]]]];
const PAGES = [...SECTIONS.flatMap(([, list]) => list.map(([id]) => id)), "sync"];
const sectionOf = (id) => SECTIONS.find(([, list]) => list.some(([x]) => x === id));
const lately = {}; // в каждом разделе помним последнюю страницу
const FIRST = 3; // столько мест помечаем цифрами на снаряжении
let last = null, tab = "home", picked = null, pickedId = null, whyOpen = false, hopes = {};
const filter = { slot: "", kind: "", have: "" };

for (const [id, name] of Object.entries(FIELDS)) {
  const input = el("input");
  input.id = `f-${id}`;
  input.type = "number";
  input.required = true;
  $("fields").append(el("label", "", name, input));
}
const when = (time) => new Date(time).toLocaleString("ru", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
function button(text, onClick, cls = "btn") {
  const b = el("button", cls, text);
  b.type = "button";
  b.addEventListener("click", onClick);
  return b;
}
// Руки узнаём по месту: вид оружия у каждого персонажа свой.
const isHand = (cell) => CELLS[cell][0] === "weapon";
const wornIn = (c, cell) => c.worn.find((w) => (isHand(cell) || w.slot === CELLS[cell][0]) && (!CELLS[cell][1] || w.place === CELLS[cell][1]));
const fitsCell = (cell, x) => (isHand(cell) ? HANDS.includes(x.slot) && (x.at?.length ? x.at : [OFFHAND.includes(x.slot) ? "Weapon 2" : "Weapon 1"]).includes(CELLS[cell][1]) : x.slot === CELLS[cell][0]);
const seenIn = (c, cell) => c.seen.filter((s) => fitsCell(cell, s));
const cellOf = (c, slot, id) => { const x = (id != null && c.seen.find((s) => s.id === id)) || { slot }, all = Object.keys(CELLS).filter((k) => fitsCell(k, x)); return all.find((k) => wornIn(c, k)) || all[0]; };
const cellName = (c, cell) => (isHand(cell) ? PLACES[wornIn(c, cell)?.slot] || (cell === "main" ? "Оружие" : "Вторая рука") : PLACES[CELLS[cell][0]]);
const cellAt = (c, place) => Object.keys(CELLS).find((k) => wornIn(c, k)?.place === place);
function go(to) { tab = to; const s = sectionOf(to); if (s) lately[s[0]] = to; $("state").textContent = ""; draw(last); steady.reset(); }
// В слоте сразу открываем то, что стоит надеть, а если такого нет, надетое.
function choose(cell, id) {
  picked = cell;
  const w = last && CELLS[cell] && wornIn(last, cell);
  window.api.look(!CELLS[cell] ? "" : isHand(cell) ? w?.slot || last?.seen.find((s) => fitsCell(cell, s))?.slot || "" : CELLS[cell][0]);
  pickedId = id ?? (last && seenIn(last, cell).find(puts)?.id) ?? null;
}
const open = (slot, id) => { choose(cellOf(last, slot, id), id); go("hero"); };

// --- Персонаж ---
function drawDoll(c) {
  const focused = document.activeElement?.dataset?.place;
  const order = (c.room || []).filter((r) => r.gain >= 2).slice(0, FIRST).map((r) => cellAt(c, r.place));
  const cells = Object.entries(CELLS).map(([cell, [slot, place]]) => {
    const w = wornIn(c, cell), name = cellName(c, cell), full = cell === "off" && !w && TWOHAND.includes(wornIn(c, "main")?.slot);
    if (cell === "r3" && !w) { const cat = el("img", "crest"); cat.src = "cat.svg"; cat.alt = ""; cat.width = 72; return cat; }
    const mine = seenIn(c, cell), up = !full && mine.some(puts), live = w || (mine.length && !full), n = order.indexOf(cell) + 1;
    const b = el(live ? "button" : "div", `cell ${w ? `has ${w.grade}` : live ? "has unknown" : ""}`, null, icon(w?.icon || FLASKS[slot] || (isHand(cell) ? w?.slot || (cell === "main" ? "weapon" : "shield") : slot)), full ? el("span", "", "занята двуручным") : w?.short ? el("span", "", w.short) : w && slot !== "jewel" ? pips(w.grade) : el("span", "", name));
    if (slot === "jewel" && w) b.append(el("span", "", `вставлено: ${c.worn.filter((x) => x.slot === slot).length}`));
    if (up) b.append(el("span", "better", slot === "jewel" ? "есть что вставить" : "есть лучше"));
    if (n) b.append(el("span", "first", n));
    b.style.gridArea = cell;
    b.dataset.place = cell;
    if (live) {
      b.type = "button";
      b.title = w ? `${name}: ${w.name}` : name;
      b.setAttribute("aria-label", `${name}${w ? ` ${w.name}: ${w.advice.label}` : ""}${up ? ", есть лучше" : ""}${n ? `, менять ${n}-м` : ""}`);
      b.setAttribute("aria-pressed", String(cell === picked));
      b.addEventListener("click", () => { choose(cell); draw(last); });
    }
    return b;
  });
  $("doll").replaceChildren(...cells);
  $("legend")?.remove();
  if (order.length) $("doll").after(Object.assign(el("p", "legend", "Ромбы показывают, насколько хороши статы вещи, цифры: что менять в первую очередь."), { id: "legend" }));
  if (focused) $("doll").querySelector(`[data-place=${focused}]`)?.focus({ preventScroll: true });
}
// Что входит в урон: число из окна умения в игре, потолок со всеми эффектами и отдельная часть, которую с ним не складываем.
const PART = { Beam: "Луч" };
function damageNote({ damage, detail, skillName }) {
  const d = detail || {}, name = skillName || "главное умение", beam = d.parts?.find((p) => PART[p.name]);
  const line = (title, n, text) => el("div", "", null, el("span", "", title), el("b", "", number(n)), el("small", "", text));
  const apart = d.sheet && d.effects?.length && damage > d.sheet * 1.2;
  return el("div", "damage", null,
    apart ? el("p", "", `Оба числа верные. Окно игры показывает урон без них, ${number(d.sheet)}. ${number(damage)} выходит, когда одновременно действуют временные эффекты из списка ниже, в окне игры их нет.`) : null,
    d.sheet ? line("Без временных эффектов, урон в секунду", d.sheet, `${name}. Это число сверяй с окном умения в игре`) : null,
    line(d.effects?.length ? "Со всеми эффектами, урон в секунду" : "Урон в секунду", damage, `${d.effects?.length ? `Потолок, когда сработало всё: ${d.effects.map((e) => `«${e.name}» ${percent(e.more)}`).join(", ")}. ` : `${name}. `}Обычный враг`),
    beam ? line(`${PART[beam.name]}, урон за раз`, beam.hit, `Бьёт ${beam.chain ? `ещё до ${beam.chain} целей` : "другие цели"}, в урон выше не входит`) : null);
}
// «Отчего умер»: игрок выбирает, чем убило, ответ тут же.
function drawDeath(c) {
  const d = c.death, t = d?.told;
  if (!d) return;
  const go = (x) => { const b = button(null, () => open(x.slot, x.id), "swap"); b.append(icon(x.slot), el("span", "", null, el("b", "", x.name), el("small", "", upper(x.text)), x.rank ? el("small", "", x.rank === 2 ? [x.stall ? "У торговца" : "На сайте", x.price && `за ${asked(x.price).replace("сфера", "сферу")}`].filter(Boolean).join(" ") : "Видел её раньше, есть ли она у тебя, не отмечено") : null)); return el("li", "", null, b); };
  const said = !t ? [el("p", "", "Посмотри в игре итог смерти и выбери, чем убило.")] : t.waiting ? [el("p", "", "Считаю персонажа, ответ будет через несколько секунд.")]
    : [t.often ? el("p", "warn", t.often) : null, ...t.weak.map((x) => el("p", "", x)), t.charm?.state === "have" ? el("p", "", `${t.charm.text}: `, button(`«${t.charm.name}»`, () => open("charm", t.charm.id), "link")) : t.charm ? el("p", "", t.charm.text) : null,
      t.list.length ? el("b", "", "Что поменять") : el("p", "", t.find), t.list.length ? el("ul", "swaps", null, ...t.list.map(go)) : null, t.tip ? el("p", "", t.tip) : null, el("small", "", `Отмечено ${when(d.at)}. Сколько бил враг, не знаю, поэтому пережить его не обещаю.`), el("div", "buttons", null, button("Убрать отметку", () => window.api.died(null)))];
  $("death").replaceChildren(...[el("h2", "", "Отчего умер"), el("div", "ways", null, ...d.causes.map((x) => { const b = button(x.name, () => window.api.died(x.id), `btn ${t?.cause === x.id ? "on" : ""}`); b.setAttribute("aria-pressed", String(t?.cause === x.id)); return b; })), ...said].filter(Boolean));
}
// Строка поиска для тайника: прячет путевые камни со свойствами, которые опасны этому персонажу.
let mapGroup = null, mapSeen = "";
async function drawMaps(copied) {
  const r = await window.api.mapSearch(mapGroup), now = JSON.stringify([r, copied]);
  if (now === mapSeen || (!copied && $("maps").contains(document.activeElement) && document.activeElement.tagName === "SELECT")) return;
  mapSeen = now;
  const open = $("maps").querySelector("details")?.open, pick = el("select", "", null, ...r.groups.map((name, i) => Object.assign(el("option", "", name), { value: i, selected: i === r.group }))), copy = button(copied ? "Скопировано" : "Скопировать строку", async () => { await window.api.mapSearch(r.group, true); drawMaps(true); });
  pick.addEventListener("change", () => { mapGroup = Number(pick.value); pick.blur(); drawMaps(); });
  $("maps").replaceChildren(el("h2", "", "Путевые камни"), el("label", "", "Уровень камней", pick),
    ...(r.line ? [el("div", "buttons", null, copy), el("p", "", "Вставь в поиск тайника: камни с опасными для тебя свойствами погаснут. В русской игре ещё не проверено."),
      el("details", "", null, el("summary", "", `Что спрячет: ${r.list.length}`), el("ul", "", null, ...r.list.map((x) => el("li", "", x.text, el("small", "", upper(x.use))))))]
      : [el("p", "", "Ни одно свойство само по себе для тебя не опасно. Каждый камень проверяй в игре, вместе они складываются.")]));
  if (open && r.line) $("maps").querySelector("details").open = true;
}
// Подробно о том, как улучшить выбранную вещь. Ответ приходит отдельно и перерисовывает окно.
function hope(x) {
  if (!x.id || x.waiting) return null;
  const k = `${x.id}:${x.time}`, p = hopes[k]; // номера после «Забыть» повторяются
  window.api.upgrade(x.id).then((next) => {
    if (JSON.stringify(next) === JSON.stringify(hopes[k] ?? null)) return;
    hopes[k] = next;
    draw(last);
  });
  if (!p) return null;
  const box = el("div", `block hope ${p.tone}`, null, el("b", "", p.label), p.steps.length ? null : el("span", "", upper(p.why)));
  if (p.steps.length) box.append(el("ul", "", null, ...p.steps.map((s) => el("li", "", s.gives ? `${s.name}. ${upper(s.gives)}` : s.name, s.note ? el("small", "", s.note) : null))));
  if (p.best.length) box.append(el("small", "", `Лучшее, что может выпасть: ${p.best.map((b) => `${b.text} (${b.gives})`).join("; ")}. Что выпадет, случайно, шансы игра не раскрывает.`));
  return box;
}
// Почему такой совет: всё, на чём он стоит.
function why(c, x) {
  const rows = [x.compare, x.compare?.exact ? null : x.compare?.other].filter(Boolean).flatMap(changes), g = c.guide, e = x.compare?.exact;
  const part = (list) => list.map((r) => `${r.name.toLowerCase()} ${r.by}`).join(", ");
  const plus = [e?.damage >= 0.5 && `урон ${percent(e.damage)}`, e?.life >= 0.5 && `живучесть ${percent(e.life)}`, part(rows.filter((r) => r.good > 0))].filter(Boolean).join(", ");
  const minus = [e?.damage <= -0.5 && `урон ${percent(e.damage)}`, e?.life <= -0.5 && `живучесть ${percent(e.life)}`, part(rows.filter((r) => r.good < 0)), ...(x.compare?.special || [])].filter(Boolean).join(", ");
  const notes = [x.compare?.weak, ...(e?.warn || []), g.borrowed && BORROWED, x.need].filter(Boolean);
  const box = el("details", "block why-box", null, el("summary", "", "Почему такой совет?"), el("dl", "", null, ...[
    ["Совет", `${x.advice.label}. ${upper(x.advice.why)}`], ["Билд", byWhom(g)], ["Где ты", g.stage.toLowerCase()], ["Умение", g.skill || "не определено"], ["Важнее", g.focus.toLowerCase()],
    ["За", plus], ["Против", minus], ["Учти", notes.join(". ")], ["Точность", x.sure && `${SURE[x.sure.level][0].replace("Точность ", "")}, ${x.sure.text}`],
  ].filter((r) => r[1]).flatMap(([k, v]) => [el("dt", "", k), el("dd", "", v)])));
  box.open = whyOpen;
  box.addEventListener("toggle", () => { whyOpen = box.open; });
  return box;
}
// Две вещи рядом: одинаковые свойства стоят в одной строке.
function sideBySide(now, next) {
  const key = (s) => s.ref || s.text, all = [...new Set([...next.stats.filter((s) => s.weight), ...now.stats.filter((s) => s.weight), ...next.stats, ...now.stats].map(key))];
  const cell = (list, k) => {
    const s = list.find((x) => key(x) === k);
    return s ? el("td", s.weight ? "" : "junk-row", null, s.text, s.weight ? el("span", `mark ${s.grade}`, null, el("b", "", markOf(s)), s.tier ? `T${s.tier}` : "") : null) : el("td", "none", "нет");
  };
  return el("table", "side", null, el("thead", "", null, el("tr", "", null, el("th", "", null, el("small", "", "На тебе"), now.name), el("th", "", null, el("small", "", "Найдена"), next.name))),
    el("tbody", "", null, ...all.map((k) => el("tr", "", null, cell(now.stats, k), cell(next.stats, k)))));
}
// Чья вещь и за сколько: чтобы в списке просмотренных было видно, что ещё надо купить.
const seller = (s) => (s.have === "shop" ? `${s.stall ? "У торговца" : "На сайте"}${s.price ? ` за ${asked(s.price).replace("сфера", "сферу")}` : ""}` : s.price ? `Твоя цена ${asked(s.price)}` : "");
// «Не согласен»: причина в одно нажатие, отчёт сразу в буфере и виден целиком. Сам он никуда не уходит.
let report = null;
function disagree(c, x) {
  const said = report?.id === x.id ? report : null;
  const pick = ([id, name]) => button(name, async () => {
    if (id === "gone") { report = null; return window.api.have([x.id], "gone"); }
    const text = await window.api.disagree(x.id, id);
    if (text) { report = { id: x.id, reason: id, text }; unfolded.add("disagree"); draw(last); }
  }, `btn ${said?.reason === id ? "on" : ""}`);
  return el("div", "block disagree", null, folded("disagree", "Не согласен", el("div", "", null, el("div", "ways", null, ...Object.entries(c.reasons).map(pick)),
    said ? el("p", "", "Отчёт скопирован, вставь его в чат с Claude. Имени, путей и почты в нём нет.") : null, said ? folded("disagree-text", "Что в отчёте", el("pre", "", said.text)) : null)));
}
function drawItem(c) {
  if (boxOpen) return;
  if (!picked) return $("item").replaceChildren(el("div", "block", last?.worn.length ? "Нажми на вещь слева или оцени любую в игре." : `Здесь пока пусто. Наведи в игре курсор на надетую вещь и нажми ${c.profile.wearKey}, или загрузи персонажа из Path of Building на вкладке «Настройки».`));
  const slot = CELLS[picked][0], w = wornIn(c, picked), seen = seenIn(c, picked);
  const cand = seen.find((s) => s.id === pickedId);
  // Самоцветов вставлено несколько, а ячейка одна: выбранный помним по гнезду.
  const gems = slot === "jewel" ? c.worn.filter((x) => x.slot === slot) : [];
  const x = cand || gems.find((g) => g.place === pickedId) || w || seen[0];
  const scroll = $("item").querySelector(".list")?.scrollTop || 0;
  const row = (r, mark, tone, text, onPick) => {
    const b = button(null, () => { onPick(); draw(last); }, `row-item ${tone}`);
    b.append(el("span", "", r.name, text ? el("small", "", text) : null), el("b", "", mark));
    b.setAttribute("aria-pressed", String(r === x));
    return b;
  };
  const rows = seen.map((s) => [s.order, row(s, s.advice.label, s.advice.tone, [seller(s), upper(s.advice.why)].filter(Boolean).join(". "), () => { pickedId = s.id; })]);
  // Надетые стоят между теми, что лучше, и остальными.
  const at = rows.filter(([o]) => o < 1).length;
  const worn = gems.length ? gems.map((g) => [0, row(g, "Вставлен", "worn", "", () => { pickedId = g.place; })])
    : Object.keys(CELLS).filter((k) => (isHand(picked) ? k === picked : CELLS[k][0] === slot) && wornIn(c, k)).map((k) => [0, row(wornIn(c, k), "На тебе", "worn", wornIn(c, k).advice.label, () => { picked = k; pickedId = null; })]);
  rows.splice(at, 0, ...worn);

  const parts = [], title = el("div", "title", null, el("h2", "", cellName(c, picked)));
  // Для колец кнопка на каждую руку: сразу видно, какое ты снял.
  const hands = ["Ring 1", "Ring 2"].map((p) => c.worn.find((g) => g.place === p));
  const put = (place) => () => { pickedId = null; window.api.wear(x.id, place); };
  const two = slot === "ring" && hands.every(Boolean);
  if (x.id) title.append(...(two || (slot === "jewel" && (!x.compare?.place || x.compare.points)) ? [] : [button(slot === "jewel" ? "Вставил" : "Надел, это на мне", put(slot === "jewel" ? x.compare?.place : undefined))]), haveBox(c, x), button("Убрать", () => { pickedId = null; window.api.forget(x.id); }));
  parts.push(title);
  if (rows.length > 1) parts.push(el("div", "list", null, ...rows.map((r) => r[1])));
  if (x.id && two) parts.push(el("div", "hands", null, el("span", "", "Надел? Какое кольцо снял:"), ...hands.map((h) => button(h.name, put(h.place)))));
  parts.push(verdict(x, x.id ? null : el("span", "why-not", x.name)));
  if (x.id) parts.push(disagree(c, x));
  if (x.id && seller(x)) parts.push(el("p", "price", `${seller(x)}${x.price?.at ? `, видел ${when(x.price.at)}` : ""}`));
  if (x.id) {
    // Оба кольца рядом: что будет, если снять каждое из них.
    for (const v of [x.compare, x.compare?.other].filter(Boolean)) {
      const body = [v.where || x.compare.other ? el("h3", "", v.where || `Вместо «${v.name}»`) : null, ...changeTables(v), ...warnings(v)].filter(Boolean);
      if (v.exact) parts.push(v === x.compare ? hero(v.exact) : null);
      if (v !== x.compare && v.exact) body.splice(1, 0, hero(v.exact, true));
      if (body.length) parts.push(el("div", "block", null, ...body));
    }
    if (x.meters) parts.push(meterBlock(x.meters), x.facts.length ? factList(x) : null, x.next ? nextBlock(x) : null);
    else parts.push(othersOf(x), why(c, x), hope(x));
    const old = slot !== "jewel" && c.worn.find((g) => g.place === x.compare?.place);
    parts.push(...(old ? [sideBySide(old, x)] : x.meters ? statLines(x.stats) : statList(x.stats)));
  } else {
    const n = (c.room || []).findIndex((r) => r.place === x.place), r = c.room?.[n];
    if (r && r.gain >= 2 && r.shop) parts.push(shopBlock(r));
    if (r && r.gain >= 2) parts.push(el("div", "block", null, el("h3", "", n < FIRST ? `Менять ${n + 1}-й по счёту` : "Запас для роста"), el("span", "", `${say(r)}. ${r.about.map(upper).join(". ")}.`)));
    if (x.meters) parts.push(meterBlock(x.meters), x.facts.length ? factList(x) : null, x.next ? nextBlock(x) : null);
    if (x.sure) parts.push(el("div", "block", null, sureLine(x.sure)));
    if (c.charm?.place === x.place) parts.push(el("div", "block", null, el("h3", "", "Что взять вместо него"), el("span", "", c.charm.text)));
    parts.push(...(x.meters ? statLines(x.stats) : statList(x.stats, false)));
    if (!seen.length) parts.push(el("p", "junk", `Нажми ${c.profile.hotkey} на другой вещи в игре, и она появится здесь для сравнения.`));
    if (c.marked.includes(x.place)) {
      const other = { "Ring 1": "Ring 2", "Ring 2": "Ring 1" }[x.place];
      parts.push(el("div", "block buttons", null, button("Отменить отметку", () => window.api.unwear(x.place)),
        other && c.worn.some((g) => g.place === other) ? button("Снял не это кольцо, а другое", () => window.api.switchRing(x.place)) : null));
    }
  }
  $("item").replaceChildren(...parts.filter(Boolean));
  const list = $("item").querySelector(".list");
  if (list) list.scrollTop = scroll;
}

// --- Торговля ---
// Программа сайт не читает: открывает готовый поиск в твоём браузере и разбирает вещь, которую ты скопировал сам.
// Нашлось ли что-нибудь, окно не узнает. Поэтому после первого поиска кнопка предлагает следующую ступень, мягче прежней.
const tries = new Map(), SOFTER = ["Найти", "Пусто? Мягче", "Ещё мягче", "Самый мягкий", "Найти заново"];
async function shop(place) {
  const step = (tries.get(place) || 0) % 4, r = await window.api.shop(place, step);
  if (!r.error) tries.set(place, step + 1);
  $("state").textContent = r.error || ["Поиск открыт в браузере. Если там пусто, нажми ещё раз, условия станут мягче", last?.refit ? "Открыл поиск мягче: требую меньше" : "Открыл поиск мягче: сопротивления надетой вещи больше не требую", "Открыл ещё мягче: хватит и небольшой прибавки", "Открыл самый мягкий поиск: всё, что хоть немного лучше, и не только мгновенный выкуп, но и продавцы в сети"][step];
  draw(last);
}
const shopWord = (place) => SOFTER[tries.get(place) || 0];
async function shopItem() {
  const r = await window.api.shopItem();
  if (r.error) { $("state").textContent = r.error; return; }
  fresh = r.ids;
  go("market");
  const note = [r.read > 1 && `Прочитал вещей: ${r.read}`, r.left && `примеряю ${r.read - r.left} лучших по сумме, остальные ${r.left} пропустил`, r.skipped && `не для твоего персонажа: ${r.skipped}`, r.mine && `уже надето на тебе: ${r.mine}`].filter(Boolean).join(", ");
  if (note) $("state").textContent = upper(note);
}
const list_ = (a) => (a.length > 1 ? `${a.slice(0, -1).join(", ")} и ${a.at(-1)}` : a[0]);
function shopBlock(r) {
  if (!r?.shop) return null;
  const { must, lends, fresh } = { ...r.shop, fresh: r.shop.full }, why = fresh ? `Новый набор, старые вещи не считаю.${must.length ? ` Требую: ${list_(must)}.` : ""}` : [must.length && `Сначала требую ${list_(must)}, иначе потеряешь то, что держит эта вещь.`, lends.length && `Надетое даёт ${list_(lends)}: без этого не надеть остальное, поэтому поиск требует сам.`].filter(Boolean).join(" ");
  return el("div", "block", null, el("h3", "", "Замена на торговле"),
    el("div", "buttons", null, button(tries.get(r.place) ? shopWord(r.place) : "Найти замену", () => shop(r.place))), why ? folded("shopwhy", "Что ищу", el("p", "", why)) : null);
}
// Поле живёт между перерисовками, иначе цифры пропадали бы прямо под пальцами.
const purse = el("input");
Object.assign(purse, { type: "number", min: 0, step: "any", placeholder: "любой", id: "budget" });
purse.addEventListener("change", () => { tries.clear(); save({ budget: purse.value === "" ? 0 : Number(purse.value) }); });
const upto = el("input");
Object.assign(upto, { type: "number", min: 0, max: 100, step: 1, placeholder: "любой", id: "upto" });
upto.addEventListener("change", () => { tries.clear(); save({ upto: upto.value === "" ? 0 : Number(upto.value) }); });
function shopBar(c) {
  if (document.activeElement !== purse) purse.value = c.profile.budget || "";
  const money = el("select");
  money.append(new Option("экзальтов", "exalted"), new Option("дивайнов", "div"));
  money.value = c.profile.money;
  money.setAttribute("aria-label", "Валюта");
  money.addEventListener("change", () => { tries.clear(); save({ money: money.value }); });
  const choose = (name, list, value, done) => { const s = el("select"); s.append(...list.map(([v, t]) => new Option(t, v))); s.value = value; s.addEventListener("change", () => { tries.clear(); done(s.value); }); return el("label", "", name, s); };
  const how = c.refits ? choose("Покупаю", [["farmer", `весь набор: ${c.refits}`], ["", "по одной вещи"]], c.profile.refit, (v) => save({ refit: v })) : null;
  if (document.activeElement !== upto) upto.value = c.profile.upto === null ? c.now.level : c.profile.upto || "";
  const level = el("label", "", "Уровень до", upto);
  return el("div", "purse", null, el("label", "", "Бюджет", purse), money, button("Вставить результаты торговли", shopItem), el("div", "purse-more", null, how, level, c.refit ? button("Начать набор заново", () => { tries.clear(); save({ refitAt: Date.now() }); $("state").textContent = "Всё, что надето сейчас, считаю старым. Новое отмечай F5"; }) : null), el("p", "", `На сайте нажми Ctrl+A, Ctrl+C и ${c.profile.hotkey}: скажу, что купить.`));
}

// Вещи с сайта рядом: сколько каждая даёт тебе и во что это обходится.
let fresh = [], order = "gain";
const TOP = 5; // дальше пятой вещи список читать незачем, остальное под складкой
// Ответ о последней странице. Слова те же, что на карточке поверх сайта (pageAnswer в src/ui.js).
function pageBest(c) {
  const a = pageAnswer(c.pick, c.exact), { best } = a, s = el("section", `plate winner ${a.tone}`, null, el("h2", "", a.title), ...pageLines(a));
  const runes = best && c.next.some((x) => x.kind === "runes") ? el("p", "", "Сначала вставь ", button("руны", () => go("runes"), "link"), ": с ними ответ может стать другим.") : null;
  if (a.more.length || best) s.append(folded("best", "Подробности", el("div", "", null, ...a.more.map((t) => el("p", "", t)), runes, best ? el("div", "buttons", null, button("Открыть вещь", () => open(best.slot, best.id))) : null)));
  s.setAttribute("aria-live", "polite");
  return s;
}
const goodsList = (s) => el("ul", "swaps", null, ...s.items.map((i) => { const b = button(null, () => open(i.slot, i.id), "swap"); b.append(icon(i.slot), el("span", "", null, el("b", "", i.name), el("small", "", i.mine ? "уже есть у тебя" : `${i.ask ? asked(i.ask) : ""}${i.stall ? `, у торговца в игре${i.ask?.at ? `, видел ${when(i.ask.at)}` : ""}` : i.ask?.seller ? `, продавец ${i.ask.seller}` : ""}`), i.level ? el("small", "", `наденешь с ${i.level} уровня`) : "")); return el("li", "", null, b); }));
// Несколько мест сразу: что купить вместе, чтобы хватило денег. Движок примеряет набор целиком, проценты не складываем.
function buysPlate(c) {
  const r = c.buys;
  if (!r) return null;
  const box = (...kids) => el("section", "plate buys", null, el("h2", "", "Что купить вместе"), ...kids), sum = (n) => `${short(n)} экз.`;
  if (c.exact.on) window.api.buys();
  if (r.error) return box(el("p", "", "Посчитать не вышло. Причина записана в log.txt рядом с программой."));
  if (r.waiting) return box(el("p", "", "Подбираю…"));
  if (!r.list.length) return box(el("p", "", r.why ? `Пока ничего не бери. ${r.why}.` : "Ничего: твои вещи не хуже."));
  if (r.set) {
    const [s] = r.list, holes = s.lacks.map((x) => (x.need ? `${x.name} ${x.have} из ${x.need}%` : x.name));
    return box(el("p", "sum", null, el("strong", "", `${sum(s.cost)}${r.budget == null ? "" : ` из ${sum(r.budget)}`}`), ` ${upper(say(s.e))}`), goodsList(s),
      el("p", holes.length ? "warn" : "", holes.length ? `Ещё не хватает: ${holes.join(", ")}` : "Сопротивления и характеристики закрыты."));
  }
  const deal = (s) => el("div", "block", null,
    el("h3", "", `${s.modes[0]}: ${sum(s.cost)}${r.budget == null ? "" : ` из ${sum(r.budget)}`}`), el("p", "sum", upper(say(s.e))),
    goodsList(s),
    s.price?.length ? el("p", "price", `Чем платишь: ${s.price.join(", ")}`) : null,
    s.resists.length ? folded(`deal${s.modes[0]}`, "Сопротивления", el("p", "", `${s.resists.map((x) => `${DROPS[x.key]} ${Math.round(x.from)} → ${Math.round(x.to)}%`).join(", ")}.`)) : null);
  const [first, ...others] = r.list.slice(0, 3);
  return box(deal(first), el("p", "", "Бери всё сразу: по одной могут сделать хуже."), others.length ? folded("deals", `Другие варианты: ${others.length}`, el("div", "", null, ...others.map(deal))) : null);
}
function drawMarket(c) {
  const rows = c.shop.map((s) => ({ ...s, x: c.seen.find((v) => v.id === s.id) })).filter((r) => r.x).map((r) => {
    const e = r.x.compare?.exact, { gain } = r;
    return { ...r, e, rate: gain >= 1 && r.cost > 0 ? r.cost / gain : null, over: c.limit && r.cost > c.limit };
  });
  // Без ответа движка и без цены вещь не прячем, но вперёд не ставим.
  const by = { gain: (a, b) => (b.gain ?? -1e9) - (a.gain ?? -1e9), rate: (a, b) => (a.rate ?? 1e9) - (b.rate ?? 1e9) || (b.gain ?? -1e9) - (a.gain ?? -1e9), cost: (a, b) => (a.cost ?? 1e9) - (b.cost ?? 1e9) }[order];
  rows.sort((a, b) => !!a.over - !!b.over || by(a, b));
  const sort = el("div", "choice", null, ...[["gain", "Больше пользы"], ["rate", "Выгоднее за цену"], ["cost", "Дешевле"]].map(([id, t]) => { const b = button(t, () => { order = id; draw(last); }); b.setAttribute("aria-pressed", String(order === id)); return b; }));
  const line = (r) => el("div", `log goods ${r.x.advice.tone}${fresh.includes(r.id) ? " fresh" : ""}`, null, icon(r.x.slot),
    el("div", "", null, button(r.x.name, () => open(r.x.slot, r.id), "open"), el("small", "", [placeName(r.x.slot, r.x.compare?.place), r.stall ? "у торговца в игре" : r.ask?.seller && `продавец ${r.ask.seller}`, when(r.ask?.at || r.x.time)].filter(Boolean).join(", "))),
    el("div", "", null, el("b", "", r.x.advice.label), el("small", "", r.e ? say(r.e) : upper(r.x.advice.why))),
    el("div", "cost", null, el("strong", "", r.ask ? asked(r.ask) : "цены нет"), el("small", "", r.over ? "дороже твоего предела" : r.rate ? `${short(r.rate)} экз. за 1% пользы` : !r.ask ? "продавец её не указал" : r.ask.firm ? "" : "можно торговаться")),
    el("div", "buttons", null, button("Купил", () => window.api.have([r.id], "yes")), button("Убрать", () => window.api.forget(r.id))));
  const typing = [purse, upto].find((x) => x === document.activeElement);
  $("page-market").replaceChildren(...(c.pick ? [pageBest(c)] : []), ...[buysPlate(c)].filter(Boolean), el("section", "plate", null, el("h2", "", "Вещи с сайта"), shopBar(c), rows.length > 1 ? sort : null),
    el("div", "plate", null, ...(rows.length ? rows.slice(0, TOP).map(line) : [el("div", "block", null, "Пока пусто. ", button("Открыть подбор", () => go("pick"), "link"))]), rows.length > TOP ? folded("goods", `Остальные: ${rows.length - TOP}`, el("div", "", null, ...rows.slice(TOP).map(line))) : null));
  if (typing) typing.focus({ preventScroll: true });
}

// --- Что менять ---
// Из чего советовать замены: из отмеченного или из всего, что ты смотрел.
const fromPool = (c) => c.own || c.seen;
function poolBar(c) {
  const n = c.stock.have + c.stock.stash + c.stock.later, on = (id, text) => { const b = button(text, () => save({ pool: id })); b.setAttribute("aria-pressed", String(c.profile.pool === id)); return b; };
  return el("section", "plate pool", null, el("div", "choice", null, on("own", `Из того, что есть (${n})`), on("all", `Из всего просмотренного (${c.stock.all - c.stock.lost})`)),
    c.stock.unknown ? el("p", "", `Наличие не отмечено: ${c.stock.unknown}. `, button("Разобрать список", () => { Object.assign(filter, { slot: "", kind: "", have: "none" }); go("history"); }, "link")) : null);
}
const NOTHING = (c) => `Здесь только то, что ты отметил. Нажми ${c.profile.haveKey} на своей вещи в игре или разбери список в «Истории».`;
// Короткий список дел. Каждое ведёт туда, где о нём сказано подробно.
// Один план: сначала общий итог, потом шаги. Подробности шага по нажатию, раскрытые помним: окно перерисовывается.
const unfolded = new Set();
const ONTO = { "Body Armour": "нагрудник", Helmet: "шлем", Gloves: "перчатки", Boots: "сапоги", "Weapon 1": "лук" };
// Порядок переодевания: чего не хватит на время и чего не хватает, чтобы надеть.
const onTime = (off) => off?.length && `На время не хватит ${off.join(" и ")}, следующие вещи это вернут`;
const notYet = (lack) => `Пока не надеть${lack?.length ? `: не хватает ${lack.join(" и ")}` : ""}`;
// Строка говорит, что сделать. Почему, цена и оговорки по нажатию.
function planStep(c, x) {
  const where = placeName(x.slot, x.place).toLowerCase(), price = x.cost != null ? `Руны стоят около ${String(Math.round(x.cost * 10) / 10).replace(".", ",")} сферы возвышения` : "";
  const runes = [...(x.put || []).map((r) => `${r.n > 1 ? `${r.n} × ` : ""}«${r.name}»`), ...(x.over || []).map((o) => `«${o.to}»`)].join(", "), over = (x.over || []).map((o) => `«${o.to}» встанет поверх «${o.from}», прежняя пропадёт`);
  const t = x.kind === "wear" ? { title: `Надень «${x.name}»${runes ? `, руны: ${runes}` : ""}`, more: [x.old ? `Вместо «${x.old}»` : `Место свободно: ${where}`, x.lost && upper(x.lost), x.have === "shop" ? `Её ещё надо купить${x.ask ? ` за ${asked(x.ask)}` : ""}` : !["yes", "stash", "later"].includes(x.have) && "Есть ли она у тебя, не отмечено", price], act: ["Открыть вещь", () => open(x.slot, x.id)] }
    : x.kind === "runes" ? { title: `В ${ONTO[x.place] || where}: ${runes}`, more: [x.name && `Это «${x.name}»`, ...over, price, "Вынуть руну нельзя, только заменить другой"], act: ["Открыть «Руны»", () => go("runes")] }
    : { title: `Поддержка «${x.name}» вместо «${x.old}»`, more: ["Проверь, что камень у тебя есть"], act: ["Открыть «Умения»", () => go("gems")] };
  return { key: `${x.kind}${x.place || ""}`, e: x.e, ...t, more: [onTime(x.off), ...t.more] };
}
const gainsOf = (e, whole) => e && el("span", "gains", null, ...[["урон", e.damage], ["живучесть", e.life], ...(e.later && (whole || Math.abs(e.life) < 1) ? [["после кампании живучесть", e.later.life]] : [])].filter((x) => Math.round((x[1] || 0) * 10)).map(([n, v]) => el("span", tone(v), null, `${n} `, el("b", "", fine(v)))));
function fold({ key, title, e, more, act }) {
  const d = el("details", "deed"), s = el("summary", "", null, el("b", "", title), gainsOf(e) || "");
  d.open = unfolded.has(key);
  d.addEventListener("toggle", () => (d.open ? unfolded.add(key) : unfolded.delete(key)));
  const now = e?.now, was = e?.was, res = now && was ? [["огонь", "fire"], ["холод", "cold"], ["молния", "lightning"], ["хаос", "chaos"]].filter(([, k]) => Math.round(was[k]) !== Math.round(now[k])).map(([n, k]) => `${n} ${Math.round(was[k])} → ${Math.round(now[k])}%`) : [];
  if (now && Math.round(was.life) !== Math.round(now.life)) res.unshift(`здоровье ${Math.round(was.life)} → ${Math.round(now.life)}`);
  d.append(s, el("div", "inside", null, ...[res.length && upper(res.join(", ")), e?.later && `После кампании этот шаг даст живучести ${fine(e.later.life)}`, ...more].filter(Boolean).map((t) => el("p", "", t)), act ? button(act[0], act[1], "btn") : ""));
  return el("li", "", null, d);
}
function folded(key, title, body) {
  const d = el("details", "", null, el("summary", "", title), body);
  d.open = unfolded.has(key);
  d.addEventListener("toggle", () => (d.open ? unfolded.add(key) : unfolded.delete(key)));
  return d;
}
// Первые три на виду, остальное по нажатию.
const topFew = (list, cls, rest) => [el("div", cls, null, ...list.slice(0, 3)), list.length > 3 ? folded(rest, `${rest}: ${list.length - 3}`, el("div", cls, null, ...list.slice(3))) : null].filter(Boolean);
// Переход на Farmer: чего ещё не хватает, по строке на пункт.
function farmerPlate(c) {
  const f = c.farmer;
  if (!f) return null;
  if (!f.on) return el("section", "plate pool", null, el("p", "", "Собираешься в Lightning Arrow Farmer? ", button("Вести по этому билду", () => save({ goal: "farmer", route: "farmer" }), "link")));
  return el("section", "plate next", null, el("h2", "", f.list.length ? "Чего не хватает для Farmer" : "К Farmer готово"), f.list.length ? el("ol", "deeds", null, ...f.list.map((x) => fold({ key: `farmer${x.key}`, title: x.title, e: null, more: [x.more] }))) : null,
    f.left ? el("p", "", `До ${f.level} уровня дерево не сбрасывай, бери таланты по плану.`) : null);
}
function nextPlate(c) {
  if (c.exact.on) { window.api.runes(); if (c.settled) { if (c.room && (!c.way?.ready || c.way.old)) window.api.way(); window.api.gems(); window.api.full(); } }
  const r = c.full, glass = c.profile.aim === "glass", s = r?.sum, busy = c.exact.on ? !r : c.exact.busy;
  const modes = el("p", "", null, "Цель: ", button(c.aims.find((a) => a.id === c.profile.aim)?.name || "", () => go("pick"), "link"));
  const steps = (r?.steps || []).map((x) => planStep(c, x));
  const total = s && el("div", "total", null, el("small", "", steps.length > 1 ? "Всё вместе" : "Итог"), gainsOf(s, true));
  // Цена режима: сколько живучести ты не получишь или потеряешь по сравнению с обычным планом.
  const price = glass && r?.price, lost = price && Math.round(price.life) < 0 ? el("p", "warn", `Живучесть на ${Math.abs(Math.round(price.life))}% ниже обычного плана${price.later < -1 ? `, после кампании на ${Math.abs(Math.round(price.later))}%` : ""}. На любителя.`) : null;
  // Ближайшие таланты меряем поверх всего плана. Флаконы и обереги движок в урон и живучесть не переводит.
  const talents = (r?.later || []).filter((t) => t.name).map((t, i) => fold({ key: `talent${t.id}`, title: `Талант «${t.name}»`, e: t.e, more: [t.stats.join("; "), t.goal && `Через него путь к «${t.goal}»`], act: ["Открыть «Дерево»", () => go("tree")] }));
  // В игре талант берут раньше, чем обновят файл персонажа: ближайший отмечаем прямо здесь.
  const first = (r?.later || []).find((t) => t.name);
  if (first) talents[0].append(el("div", "got", null, ...gotIt(first)));
  const flasks = fromPool(c).filter((x) => /_flask$|^charm$/.test(x.slot) && puts(x)).slice(0, 2).map((x) => fold({ key: `flask${x.id}`, title: `${x.advice.label} «${x.name}»`, e: null, more: [upper(x.advice.why)], act: ["Открыть", () => open(x.slot, x.id)] }));
  const rest = c.next.filter((x) => !["wear", "runes", "talent"].includes(x.kind)).map((x) => fold({ key: x.kind, title: x.kind === "find" ? `Ищи замену: ${placeName(x.slot, x.place).toLowerCase()}` : x.title, e: null, more: [upper(x.why[0]), x.kind === "find" && x.e && `Дала бы около: урон ${fine(x.e.damage)}, живучесть ${fine(x.e.life)}`, ...x.why.slice(1).map(upper)], act: x.kind === "find" ? ["Открыть место", () => { picked = cellAt(c, x.place); pickedId = null; go("hero"); }] : x.tab && x.tab !== "plan" ? ["Открыть", () => go(x.tab)] : null }));
  const part = (name, list) => (list.length ? [el("h3", "", name), el("ol", "deeds", null, ...list)] : []);
  return el("section", "plate next", null, el("h2", "", "План улучшений"), modes, lost,
    c.runes.twoStages && c.runes.soon ? el("p", "", "Кампания пройдена? ", button("Считать как после неё", () => save({ stage: "farmer" }), "link")) : null,
    r?.error ? el("p", "", "План посчитать не вышло, подробности в журнале.") : busy ? el("p", "", "Примеряю вещи вместе с рунами, обычно до минуты…") : !c.exact.on ? el("p", "", "Сначала загрузи персонажа: на Главной показано, как.") : steps.length ? null : el("p", "", "Сейчас менять нечего: из того, что есть, лучше не станет."),
    total, steps.length ? el("ol", "deeds", null, ...steps.map(fold)) : null,
    ...(r?.stuck || []).slice(0, 2).map((x) => el("p", "warn", null, `${notYet(x.lack)}. `, button(`«${x.name}»`, () => open(x.slot, x.id), "link"))),
    ...part("С новым уровнем", talents), ...part("Флаконы и обереги", flasks), ...part("Искать", rest));
}
function drawPlan(c) {
  const wait = el("p", "", c.exact.on ? "Считаю…" : c.exact.busy ? "Запускаю расчёт…" : "Сначала загрузи персонажа: на Главной показано, как.");
  const list = fromPool(c), ready = list.filter(puts), doubt = list.filter((s) => s.advice.label === "Спорная замена");
  const row = (s) => { const b = button(null, () => open(s.slot, s.id), `row-item ${s.advice.tone}`); b.append(el("span", "", s.name, el("small", "", `${PLACES[s.slot]}. ${upper(s.advice.why)}${s.compare?.exact?.now?.spirit < s.compare?.exact?.was?.spirit ? `. Дух ${Math.round(s.compare.exact.was.spirit)} → ${Math.round(s.compare.exact.now.spirit)}` : ""}`)), el("b", "", s.advice.label)); return b; };
  const finds = el("section", "plate", null, el("h2", "", "Из твоих находок"), ready.length || doubt.length ? el("div", "", null, ready.length ? el("div", "finds", null, ...ready.map(row)) : null, doubt.length ? folded("doubt", `Спорные замены: ${doubt.length}`, el("div", "finds", null, ...doubt.map(row))) : null) : el("p", "", c.own ? (c.own.length ? "Среди отмеченных вещей нет ничего лучше надетого." : NOTHING(c)) : "Среди просмотренных вещей нет ничего лучше надетого."),
    el("p", "", null, button("Подобрать комплект", () => go("sets"), "link")));

  const low = ["fire", "cold", "lightning"].map((key) => ({ key, v: Math.round(c.now[key]) })).sort((a, b) => a.v - b.v)[0];
  const help = list.map((s) => ({ s, r: s.compare?.resists?.find((x) => x.key === low.key) })).filter((x) => x.r && x.r.to - x.r.from >= 5 && x.s.advice.label !== "Не надевай").sort((a, b) => b.r.to - a.r.to || a.s.order - b.s.order).slice(0, 3);
  // Руны закроют дыру раньше, чем найдётся вещь: посылать на поиски тогда рано.
  const lift = Math.round(c.full?.sum?.now?.full?.[low.key] ?? c.next.find((x) => x.kind === "runes")?.e?.now?.full?.[low.key] ?? low.v), runed = lift > low.v;
  const weak = low.v >= 75 || lift >= 75 ? null : el("section", `plate ${low.key}`, null, el("div", "weak", null, icon(low.key), el("h2", "", `Слабое место: ${RESIST[low.key].toLowerCase()} ${low.v}%${runed ? `, с планом ${lift}%` : ""}`)),
    help.length && !runed ? el("div", "finds", null, ...help.map(({ s, r }) => { const b = row(s); b.querySelector("small").textContent = `${PLACES[s.slot]}. ${RESIST[low.key]} ${r.from} → ${r.to}%${s.compare.exact ? `, ${say(s.compare.exact)}` : ""}`; return b; })) : null);
  const charm = c.charm ? el("section", "plate", null, folded("charm", "Поменяй оберег", el("p", "", c.charm.text))) : null;

  const half = [weak, charm, finds];
  $("page-plan").replaceChildren(el("div", "plan", null, el("div", "stack", null, nextPlate(c)), el("div", "stack", null, poolBar(c), ...half, farmerPlate(c))));
}

// --- Комплект ---
// Отметки списком. Список перерисовывается вместе с окном, поэтому возвращаем фокус на ту же отметку.
function ticks(list, on, change) {
  return list.map((k) => {
    const box = el("input");
    box.type = "checkbox";
    box.dataset.tick = k.id;
    box.checked = on.includes(k.id);
    box.addEventListener("change", () => change(list.map((x) => x.id).filter((id) => (id === k.id ? box.checked : on.includes(id)))));
    return el("label", "check", null, box, k.name);
  });
}
// Новый набор: что на каждом месте и что выходит вместе. Пустое место занимает надетая вещь.
const DRAFT = [["weapon", "Weapon 1"], ["weapon", "Weapon 2"], ["helmet", "Helmet"], ["body_armour", "Body Armour"], ["gloves", "Gloves"], ["boots", "Boots"], ["belt", "Belt"], ["amulet", "Amulet"], ["ring", "Ring 1"], ["ring", "Ring 2"]];
function draftPlate(c) {
  const d = c.draft, hint = el("p", "", `Нажми ${c.profile.haveKey} на вещи в игре, и она встанет в набор. Уровень не важен.`);
  const rows = DRAFT.map(([slot, place]) => {
    const box = el("select"), mine = d.list.find((x) => x.place === place), on = c.worn.find((w) => w.place === place)?.name;
    box.id = `draft-${place}`;
    box.append(new Option(on ? `На мне: ${on}` : "Пусто", ""), ...d.options.filter((o) => (slot === "weapon" ? (o.at || []).includes(place) : o.slot === slot) && (o.id === mine?.id || !d.list.some((x) => x.id === o.id))).map((o) => new Option(`${o.name}${o.ask ? `, ${asked(o.ask)}` : ""}${o.level > c.now.level ? `, с ${o.level} ур.` : ""}`, o.id)));
    box.value = mine ? String(mine.id) : "";
    box.addEventListener("change", () => window.api.draft(place, box.value ? Number(box.value) : null));
    return el("label", mine ? "fresh" : "", null, el("span", "", slot === "weapon" ? PLACES[c.worn.find((w) => w.place === place)?.slot] || placeName(slot, place) : placeName(slot, place)), box);
  });
  const lack = d.lacks?.map((x) => (x.need ? `${x.name} ${x.have} из ${x.need}%` : x.name)).join(", ");
  const dress = d.stuck?.length || d.order?.length > 1 ? folded("draft-order", d.stuck.length ? "Не всё получится надеть" : "В каком порядке надевать", el("ol", "dress", null, ...[...d.order, ...d.stuck].map((x, n) => { const i = d.list.find((y) => y.place === x.place), note = x.lack ? notYet(x.lack) : onTime(x.off); return el("li", "", null, el("b", "", `${x.lack ? "" : `${n + 1}. `}${i?.name || ""}`), el("small", note ? "warn" : "", note || placeName(i?.slot, x.place))); }))) : null;
  return el("section", "plate next draft", null, el("h2", "", "Новый набор"), d.list.length ? null : hint,
    !d.list.length ? null : d.failed ? el("p", "warn", "Этот набор посчитать не вышло.") : !d.sum ? el("p", "", c.exact.on || c.exact.busy ? "Считаю набор…" : "Сначала загрузи персонажа: на Главной показано, как.") : el("div", "", null,
      el("p", lack ? "warn" : "", lack ? `Не хватает${d.sum.later ? " после кампании" : ""}: ${lack}` : "Сопротивления и характеристики закрыты"), dress, hero(d.sum), d.level > c.now.level ? el("p", "", `Целиком надевается с ${d.level} уровня.`) : null, stageTable(d.sum, !!d.sum.later)),
    el("div", "places", null, ...rows), d.list.length ? el("div", "buttons", null, button("Очистить набор", () => window.api.draft())) : null);
}
function drawSets(c) {
  const r = c.sets, had = document.activeElement?.dataset?.tick, list = (x) => x.toLowerCase();
  if (c.exact.on) window.api.sets();
  const say = (text) => [el("section", "plate", null, el("h2", "", "Лучший комплект"), el("p", "", text))];
  const one = (s) => el("section", "plate set", null, el("h2", "", s.faint ? "Небольшой выигрыш вместе" : s.modes[0]), s.faint ? el("p", "", "По одной эти вещи сделали бы хуже, вместе чуть лучше. Спешить с ними незачем.") : null, s.modes.length > 1 ? el("p", "", `Он же лучший по целям: ${s.modes.slice(1).map(list).join(", ")}.`) : null,
    Math.min(s.e.damage, s.e.life) <= -c.profile.min ? el("p", "warn", `Это размен: ${s.e.damage < 0 ? "урона станет меньше, зато труднее умереть" : "умереть станет легче, зато больше урона"}.`) : null,
    el("ol", "swaps", null, ...s.items.map((i, n) => { const b = button(null, () => open(i.slot, i.id), "swap"); b.append(icon(i.slot), el("span", "", null, el("b", "", i.lack ? i.name : `${n + 1}. ${i.name}`), el("small", "", `${placeName(i.slot, i.place)}, вместо «${c.worn.find((w) => w.place === i.place)?.name || i.old}»${i.off?.length ? `. ${onTime(i.off)}` : i.lack ? `. ${notYet(i.lack)}` : ""}`))); return el("li", "", null, b); })),
    hero(s.e), s.sure.level === "high" ? null : el("div", "block", null, sureLine(s.sure)), s.price?.length ? el("p", "price", `Цена: ${s.price.join(", ")}`) : null, el("div", "block", null, ...changeTables({ ...s, exact: s.e }), ...warnings({ ...s, exact: s.e })));
  const found = !c.exact.on ? say(c.exact.busy ? "Запускаю расчёт…" : "Сначала загрузи персонажа: на Главной показано, как.")
    : !r ? say(c.choice.left ? `Сначала считаю сами вещи: осталось ${c.choice.left} из ${c.choice.all}.` : "Примеряю твои находки вместе, это несколько секунд…") : r.error ? say("Посчитать не вышло. Причина записана в log.txt рядом с программой.")
    : !r.list.length ? say(c.own && !c.own.length ? NOTHING(c) : "При этих условиях лучше того, что на тебе, ничего не нашлось. Сними часть условий или посмотри в игре новые вещи.") : r.list.map(one);
  const note = r && !r.error ? [`${c.profile.pool === "own" ? "Отмечено как твои" : "Просмотрено"}, кроме надетого: ${c.choice.all}. В подбор вошли лучшие из них: ${r.from}.`, `${MANY(r.checked, "комплект посчитан", "комплекта посчитано", "комплектов посчитано")} целиком. Это лучшие находки на каждое место, а не все возможные сочетания.`,
    r.list.length && r.none.length && `Ничего достойного не нашлось для целей: ${r.none.map(list).join(", ")}.`, r.skipped && `${MANY(r.skipped, "вещь не участвует", "вещи не участвуют", "вещей не участвуют")}: свойства поняты не полностью.`, r.early && `${MANY(r.early, "вещь не участвует", "вещи не участвуют", "вещей не участвуют")}: не хватает уровня.`, c.profile.hold.includes("resists") && "С условием «Не опускать сопротивления» пропадают и комплекты, где огонь, холод или молния падают хотя бы на 1%."].filter(Boolean) : [];
  const places = Object.keys(CELLS).filter((k) => k !== "jewel" && !/^[fc]\d$/.test(k)).map((k) => wornIn(c, k)).filter(Boolean).map((w) => ({ id: w.place, name: placeName(w.slot, w.place) }));
  const group = (title, ...kids) => el("fieldset", "", null, el("legend", "", title), ...kids);
  const rules = el("section", "plate rules", null, el("h2", "", "Условия"),
    group("Общие", ...ticks(c.holds, c.profile.hold, (hold) => save({ hold }))),
    group("Не хочу терять", ...ticks(c.comforts, c.profile.keep, (keep) => save({ keep }))),
    group("Эти вещи не менять", ...ticks(places, c.profile.pins, (pins) => save({ pins }))));
  $("page-sets").replaceChildren(el("div", "plan", null, el("div", "stack", null, draftPlate(c), poolBar(c), ...found), el("div", "stack", null, rules,
    el("section", "plate", null, el("h2", "", "Как читать"), el("p", "", "Надевай по порядку и весь комплект сразу: по одной эти вещи могут сделать хуже. Надел, нажми на каждой " + c.profile.wearKey + "."), ...note.map((n) => el("p", "", n))))));
  if (had) $("page-sets").querySelector(`[data-tick="${had}"]`)?.focus({ preventScroll: true });
}


const KINDS = { "": "Все советы", go: "Стоит надеть", doubt: "Спорные и отложенные", no: "Не нужны" };
const kindOf = (s) => (puts(s) ? "go" : s.advice.tone === "trash" ? "no" : "doubt");
const since = (at) => { const day = (t) => new Date(t).setHours(0, 0, 0, 0), n = Math.round((day(Date.now()) - day(at)) / 864e5); return n <= 0 ? "сегодня" : n === 1 ? "вчера" : `${MANY(n, "день", "дня", "дней")} назад`; };
// Где вещь сейчас. Окно перерисовывается, пока движок считает, и раскрытый список закрылся бы под рукой: ждём, пока выберут.
let boxOpen = false;
function haveBox(c, x) {
  const box = el("select", "have");
  box.dataset.have = x.id;
  box.setAttribute("aria-label", `Наличие: ${x.name}`);
  box.append(new Option("Не отмечено", ""), ...Object.entries(c.have).map(([v, t]) => new Option(t, v)));
  box.value = x.have || "";
  box.addEventListener("pointerdown", () => { boxOpen = true; });
  box.addEventListener("blur", () => { if (boxOpen) { boxOpen = false; draw(last); } });
  box.addEventListener("change", () => { boxOpen = false; window.api.have([x.id], box.value); });
  return box;
}
function drawHistory(c) {
  const pick = (id, name, options) => {
    const box = el("select");
    box.append(...options.map(([v, t]) => new Option(t, v)));
    box.value = filter[id];
    box.addEventListener("change", () => { filter[id] = box.value; draw(last); });
    return el("label", "", name, box);
  };
  if (boxOpen) return;
  const held = document.activeElement?.dataset?.have;
  const all = [...c.seen, ...c.lost.map((s) => ({ ...s, order: 9, advice: { label: c.have[s.have], why: "в советах не участвует", tone: "unknown" } }))];
  const has = (s) => !filter.have || (filter.have === "none" ? !s.have : filter.have === "own" ? ["yes", "stash", "later"].includes(s.have) : s.have === filter.have);
  const list = all.filter((s) => (!filter.slot || s.slot === filter.slot) && (!filter.kind || (c.seen.includes(s) && kindOf(s) === filter.kind)) && has(s)).sort((a, b) => (b.time || 0) - (a.time || 0) || b.id - a.id);
  const name = (s) => (c.seen.includes(s) ? button(s.name, () => open(s.slot, s.id), "open") : el("span", "", s.name));
  const mass = list.length > 1 ? el("div", "mass", null, el("span", "", `Отметить все показанные (${list.length}):`), ...Object.entries(c.have).map(([v, t]) => button(t, () => window.api.have(list.map((s) => s.id), v)))) : null;
  // Похожая запись старше: сферой, которая меняет все числа, или это другая вещь с тем же именем, знает только игрок.
  const twin = (s) => { const o = c.twins[s.id] && all.find((x) => x.id === c.twins[s.id]); return o ? el("p", "twin", "Есть запись с тем же именем и другими числами. Если это одна перекованная вещь, ", button("оставь только эту", () => window.api.mergeItems(s.id, o.id), "link")) : null; };
  const back = c.undo ? el("div", "mass", null, el("span", "", `Отмечено: ${c.undo}.`), button("Вернуть как было", () => window.api.undoHave())) : null;
  $("page-history").replaceChildren(...[el("div", "filters", null, pick("slot", "Слот", [["", "Все слоты"], ...Object.entries(PLACES).filter(([id]) => id === filter.slot || all.some((s) => s.slot === id))]), pick("kind", "Совет", Object.entries(KINDS)), pick("have", "Наличие", [["", "Любое"], ["none", "Не отмечено"], ["own", "Всё, что есть"], ...Object.entries(c.have)]), el("p", "", `Показано ${list.length} из ${all.length}`)), mass, back,
    el("div", "plate", null, ...(list.length ? list.map((s) => el("div", `log ${s.advice.tone}`, null, icon(s.slot), el("div", "", null, name(s), el("small", "", [PLACES[s.slot], seller(s).toLowerCase(), s.time && when(s.time)].filter(Boolean).join(", "))),
      el("div", "why", null, el("b", "", s.advice.label), el("small", "", upper(s.advice.why))), haveBox(c, s), button("Убрать", () => window.api.forget(s.id)), twin(s))) : [el("div", "block", all.length ? "Под такие условия ничего не подходит." : `Здесь появятся вещи, которые ты оценишь клавишей ${c.profile.hotkey}.`)]))].filter(Boolean));
  if (held) $("page-history").querySelector(`[data-have="${held}"]`)?.focus({ preventScroll: true });
}

// --- Дерево: слева то, что даёт больше всего на одно очко, справа взятое без заметной пользы ---
const points = (n) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? "очко" : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? "очка" : "очков"}`;
const fine = (n) => { const v = Math.round((n || 0) * 10) / 10; return v ? `${v > 0 ? "+" : "−"}${String(Math.abs(v)).replace(".", ",")}%` : "без изменений"; };
const tone = (n) => (Math.round((n || 0) * 10) > 0 ? "up" : Math.round((n || 0) * 10) < 0 ? "down" : "even");
const WHICH = [[1, "Сила"], [2, "Ловкость"], [3, "Интеллект"]];
// Узел с характеристикой отмечаем сразу с выбором: от него зависят требования вещей.
const gotIt = (x, cls) => (x.any ? WHICH.map(([n, name]) => button(`Взято: ${name.toLowerCase()}`, () => window.api.talent(x.id, n), cls)) : [button("Взято", () => window.api.talent(x.id, 0), cls)]);
let treeOpen = false, chartAsked = -1;
function drawTree(c) {
  const page = $("page-tree"), tell = (text) => page.replaceChildren(el("div", "stack", null, el("section", "plate", null, el("h2", "", "Дерево"), el("p", "", text))));
  const w = c.way;
  if (!c.exact.on && !w?.ready) return tell(c.exact.busy ? "Запускаю расчёт…" : "Сначала загрузи персонажа: на Главной показано, как.");
  if (w.error) return tell("План прокачки посчитать не вышло. Причина записана в log.txt рядом с программой.");
  if (c.exact.on && (!w.ready || w.old)) window.api.way();
  const ways = el("div", "ways", null, ...w.ways.map((x) => { const b = button(x.name, () => window.api.way(x.id), `btn ${x.id === w.way ? "on" : ""}`); b.setAttribute("aria-pressed", x.id === w.way); return b; }));
  ways.setAttribute("role", "group"); ways.setAttribute("aria-label", "Что прокачиваем");
  const wait = w.progress && w.progress[1] > 30 ? `Считаю таланты рядом с твоими: ${w.progress[0]} из ${w.progress[1]}.` : "Считаю таланты рядом с твоими…";
  // Что не меняется, не пишем: глазам хватает того, что растёт.
  const gain = (name, n) => (n == null || !Math.round(n * 10) ? null : el("span", tone(n), null, `${name} `, el("b", "", fine(n))));
  const next = w.steps[0], end = w.steps.at(-1);
  const head = el("section", "plate nextone", null, ways);
  if (!w.ready) head.append(el("h2", "", "Ищу следующий талант"), el("p", "", `${wait} Обычно хватает минуты, вкладку можно закрыть.`));
  else if (!next) head.append(el("h2", "", w.old ? "Ищу, что дальше" : "Полезного рядом нет"), el("p", "", w.old ? wait : "В восьми шагах от твоего дерева нет талантов, которые заметно помогли бы в этом направлении. Попробуй другое."));
  else {
    head.append(el("p", "kick", "Следующим бери"),
      el("h2", "", next.name),
      el("p", "what", next.stats.join("; ")),
      el("div", "gains", null, gain("урон", next.add.damage), gain("по боссу", next.add.boss), gain("живучесть", next.add.life)),
      ...[next.goal ? el("p", "", `Сам он почти ничего не даёт, но через него путь к «${next.goal}».`) : null,
        next.when ? el("p", "warn", `${upper(next.when)}.`) : null, next.odd ? el("p", "warn", "Часть свойств расчёт не понял.") : null,
        next.any ? el("p", "", "Выбери ту характеристику, которой не хватает вещам или камням.") : null].filter(Boolean),
      el("div", "buttons", null, ...gotIt(next, "btn main")),
      el("p", "", next.small ? "На рисунке он под цифрой 1. Возьмёшь его в игре, нажми «Взято», и покажу следующий." : `На рисунке он под цифрой 1, на дереве в игре его найдёт поиск по слову «${next.name}». Возьмёшь его, нажми «Взято», и покажу следующий.`));
    if (w.old) head.append(el("p", "", `Пересчитываю план с новым талантом. ${w.progress ? wait : ""}`));
  }
  const step = (x) => el("li", "", null, el("div", "talent", null, el("b", "", x.name)), el("small", "", x.stats.join("; ")),
    el("div", "gains", null, gain("всего урон", x.sum.damage), gain("по боссу", x.sum.boss), gain("живучесть", x.sum.life)), x.goal ? el("small", "", `По пути к «${x.goal}»`) : null, x.when ? el("small", "warn", upper(x.when)) : null);
  const later = w.steps.length > 1 ? el("section", "plate", null, el("h2", "", "Что дальше"),
    el("p", "", `Если взять все ${w.steps.length}: ${[["урон", end.sum.damage], ["по боссу", end.sum.boss], ["живучесть", end.sum.life]].filter((x) => Math.round(x[1] * 10)).map(([n, v]) => `${n} ${fine(v)}`).join(", ")}.`),
    (() => { const list = el("ol", "talents ahead", null, ...w.steps.slice(1).map(step)); list.start = 2; return list; })(),
    el("p", "", `Это расчёт Path of Building, с игрой он не сверен.`)) : null;
  const marks = w.marks.length ? el("section", "plate", null, el("h2", "", "Отмечено тобой"), el("p", "", "Этого ещё нет в файле персонажа. После нового импорта в Path of Building отметки уйдут сами, дважды ничего не посчитается."),
    el("ul", "talents", null, ...w.marks.map((m) => el("li", "", null, el("div", "talent", null, el("b", "", m.name + (m.pick ? `: ${m.pick.toLowerCase()}` : "")), button("Отменить", () => window.api.talent(m.id, null))), m.lost ? el("small", "warn", "С твоим деревом он не соединён, поэтому в расчёт не идёт. Отметь таланты по пути к нему.") : null)))) : null;
  const more = el("details", "", null, el("summary", "", "Все полезные таланты рядом и что взято зря"));
  more.open = treeOpen;
  more.addEventListener("toggle", () => { treeOpen = more.open; if (treeOpen) drawTree(last); });
  if (treeOpen) more.append(allTalents(c));
  page.replaceChildren(el("div", "plan route", null, el("div", "stack", null, head, later, marks), el("div", "stack", null, drawChart(c))), more);
  if (chart.svg && w.ready) { const key = JSON.stringify([w.chart && chart.id, w.steps[0]?.id, w.way]); if (key !== chart.key) { chart.key = key; aim(chart.view, w.steps); } }
}
function drawChart(c) {
  const w = c.way, box = el("section", "plate map", null);
  if (w.chart && chart.id !== w.chart && chartAsked !== w.chart && w.ready && !w.old) {
    chartAsked = w.chart;
    window.api.chart().then((data) => { if (!data) { chartAsked = -1; return; } chart.id = w.chart; chart.data = data; chart.key = ""; chart.svg = buildChart(data, (n) => { chart.picked = n.id; drawTree(last); }); if (tab === "tree") drawTree(last); });
  }
  if (!chart.svg) { box.append(el("p", "", w.ready ? "Рисую дерево…" : "Здесь появится рисунок дерева: твоё и путь дальше.")); return box; }
  const seg = (id, text) => button(text, () => { aim(id, last.way.steps); drawTree(last); }, `btn ${chart.view === id ? "on" : ""}`);
  paint(w.steps, w.marks);
  const n = chart.data.nodes.find((x) => x.id === chart.picked), mark = n && w.marks.find((m) => m.id === n.id), linked = n && !n.taken && !mark && n.type !== "Keystone" && (n.next || chart.data.lines.some(([a, b]) => [[a, b], [b, a]].some(([i, j]) => chart.data.nodes[i].id === n.id && w.marks.some((m) => m.id === chart.data.nodes[j].id))));
  box.append(el("div", "ways", null, seg("near", "Следующий"), seg("all", "Весь план")), chart.svg,
    el("p", "legend", null, el("i", "taken"), "взято", el("i", "next"), "следующий", el("i", "ahead"), "дальше по плану"));
  if (n) box.append(el("div", "node", null, el("b", "", n.name), el("p", "what", n.stats.join("; ")),
    n.taken || mark ? el("p", "", mark ? "Отмечен тобой." : "Уже взят.") : n.type === "Keystone" ? el("p", "", "Ключевой талант меняет правила игры для персонажа, поэтому сам его не советую.")
      : n.alone ? el("p", "", `Сам по себе: урон ${fine(n.alone.damage)}, по боссу ${fine(n.alone.boss)}, живучесть ${fine(n.alone.life)}.`) : null,
    linked ? el("div", "buttons", null, ...gotIt(n)) : null));
  else box.append(el("p", "", "Нажми на любой узел, чтобы узнать, что он даёт. В игре взято не то, что в плане? Найди этот узел здесь и нажми «Взято». Колёсико приближает, мышью можно двигать."));
  return box;
}
// Прежние списки: лучшие крупные таланты рядом и взятые, от которых мало толку.
function allTalents(c) {
  const t = c.tree, note = (text) => el("p", "", text);
  if (!t) { if (c.exact.on) window.api.tree(); return note("Считаю таланты рядом с твоими, это несколько секунд…"); }
  if (t.error) return note("Посчитать не вышло. Причина записана в log.txt рядом с программой.");
  const part = (name, n) => (n == null ? null : el("span", trend(n), null, `${name} `, el("b", "", percent(n))));
  const row = (x, full) => el("li", "", null, el("div", "talent", null, el("b", "", x.name), el("span", "", points(x.points))),
    full ? el("div", "gains", null, part("урон", x.damage), splits(x) ? part("без временных эффектов", x.hit) : null, part("по боссу", x.boss), part("живучесть", x.life)) : null,
    x.after ? el("small", "", `Дальше по пути за «${x.after}», посчитано сверх него`) : null, x.when ? el("small", "warn", upper(x.when)) : null,
    el("small", "", x.stats.join("; ")), x.odd ? el("small", "warn", "Часть свойств движок не понял, польза может быть больше") : null);
  return el("div", "plan", null,
    el("div", "stack", null, el("section", "plate", null, el("h2", "", "Куда вложить очки"),
      t.total ? el("p", "", `Занято ${t.used} из ${t.total}${t.free ? `, свободно ${t.free}` : ""}. Всего считаю по уровню и всем наградам за задания.`) : null,
      el("p", "", "Сверху самое выгодное на одно очко. Очки и прибавка посчитаны вместе с путём. Название можно вбить в поиск на дереве в игре."),
      t.take.length ? el("ol", "talents", null, ...t.take.map((x) => row(x, true))) : el("p", "", "Рядом нет талантов, которые заметно прибавят урон или живучесть."))),
    el("div", "stack", null, el("section", "plate", null, el("h2", "", "Взято, но почти не помогает"),
      t.weak.length ? el("p", "", "Если снять, урон по обычному врагу, урон по боссу и живучесть изменятся меньше чем на полпроцента.") : el("p", "", "Бесполезных крупных талантов среди взятых не нашёл."),
      t.weak.length ? el("ul", "talents", null, ...t.weak.map((x) => row(x, false))) : null,
      t.unknown.length ? el("p", "", `Не могу судить, они работают по условию или движок понял не всё: ${t.unknown.join(", ")}.`) : null),
    el("section", "plate", null, el("h2", "", "Насколько это свежее"), el("p", "", `Дерево из файла от ${when(c.build.time)}. Взял новые очки после этого, импортируй персонажа в Path of Building ещё раз. Смену правил и таланты восхождения не советую, их решай сам.`))));
}

// --- Умения и поддержки ---
let gemOpen = false;
function drawGems(c) {
  const page = $("page-gems"), tell = (text) => page.replaceChildren(el("div", "stack", null, el("section", "plate", null, el("h2", "", "Умения"), el("p", "", text))));
  if (!c.exact.on) return tell(c.exact.busy ? "Запускаю расчёт…" : "Сначала загрузи персонажа: на Главной показано, как.");
  const r = c.gems;
  if (!r) { window.api.gems(); return tell("Пробую подходящие поддержки по одной, обычно это секунд десять…"); }
  if (r.error) return tell("Поддержки посчитать не вышло. Причина записана в log.txt рядом с программой.");
  if (!r.groups.length) return tell("В файле персонажа нет умений с поддержками.");
  const two = (x) => percent(x.all) + (Math.abs(x.all - x.hit) >= 1.5 ? `, без временных эффектов ${percent(x.hit)}` : "");
  const top = Math.max(1, ...r.groups.flatMap((g) => g.held.map((h) => h.all || h.best || 0)));
  const held = (h, judged) => {
    const bar = el("i", h.all == null ? "maybe" : ""), what = h.all != null ? two(h) : h.best ? `до ${percent(h.best)}, когда срабатывает` : judged ? "в уроне не видно" : "";
    bar.style.width = `${Math.max(0, h.all ?? h.best ?? 0) / top * 100}%`;
    return el("li", "", null, el("div", "talent", null, el("b", "", h.name), el("span", h.all > 0 ? "up" : "", what)), judged ? el("div", "bar", null, bar) : null, judged && h.all != null ? null : el("small", "", `${h.text}${judged && h.all == null && !h.best ? " Это не значит, что камень бесполезен: урон считается по одному врагу, а пользу против толпы и удобство расчёт не видит." : ""}`));
  };
  const option = (o) => el("li", "", null, el("div", "talent", null, el("b", "", o.name), el("span", "up", o.best && Math.round(o.sure) < Math.round(o.gain) ? `урон от ${percent(o.sure)} до ${percent(o.gain)}` : `урон ${two(o)}`)),
    el("small", "", `Вместо «${o.instead}». Нужен камень поддержки уровня ${o.tier}.`),
    o.costs.length ? el("small", "warn", `Цена: ${o.costs.join("; ")}.`) : null,
    o.best ? el("small", "warn", `«${o.instead}» само даёт до ${percent(o.best)}, когда срабатывает. Тогда выигрыш всего около ${percent(o.sure)}.`) : null,
    ...o.broken.filter((b) => b.best).map((b) => el("small", "warn", `Сейчас «${b.name}» даёт до ${percent(b.best)}, когда срабатывает. С учётом этого выигрыш может быть всего около ${percent(o.sure)}.`)),
    el("small", "", `${o.when ? "Работает по условию. " : ""}${o.text}`));
  const blind = (o) => el("li", "", null, el("div", "talent", null, el("b", "", `${o.name} вместо «${o.instead}»`)),
    el("small", "", `${o.limited ? `Расчёт даёт ${two(o)}, но ${o.limited}.` : `По одному врагу расчёт даёт ${two(o)}, но что потеряешь без «${o.instead}», он не видит.`} Нужен камень поддержки уровня ${o.tier}.`),
    o.costs.length ? el("small", "warn", `Цена: ${o.costs.join("; ")}.`) : null,
    el("small", "", `${o.when ? "Работает по условию. " : ""}${o.text}`));
  const card = (g) => el("section", `plate gem ${g.verdict.tone}`, null,
    el("h2", "", g.name), el("p", "", `${g.main ? "Главное умение, уровень" : "Уровень"} ${g.shown}${g.shown !== g.level ? `: сам камень ${g.level}, остальное от вещей и талантов` : ""}`),
    el("p", "say", g.verdict.text),
    el("h3", "", g.judged ? "Что дают поддержки" : "Поддержки"), el("ul", "talents", null, ...g.held.map((h) => held(h, g.judged))),
    g.options.length ? el("h3", "", "На что заменить") : null, g.options.length ? el("ul", "talents", null, ...g.options.map(option)) : null,
    g.blind.length ? el("h3", "", "Сравнить нельзя") : null, g.blind.length ? el("ul", "talents", null, ...g.blind.map(blind)) : null);
  const judged = r.groups.filter((g) => g.judged), rest = r.groups.filter((g) => !g.judged), more = el("details", "", null, el("summary", "", `Без советов: ${rest.map((g) => g.name).join(", ")}`), el("div", "stack", null, ...rest.map(card)));
  more.open = gemOpen;
  more.addEventListener("toggle", () => { gemOpen = more.open; });
  page.replaceChildren(el("div", "plan", null, el("div", "stack", null, ...judged.slice(0, 1).map(card),
    el("section", "plate", null, el("h2", "", "Как читать"), el("p", "", "Процент показывает, насколько поддержка поднимает урон этого умения по одному врагу. Пользу против толпы, длительность и удобство он не учитывает."),
      el("p", "", "Сколько у камня гнёзд и какие камни у тебя есть, в файле не записано, поэтому предлагаю только замену. Поддержки рода не предлагаю: их не сделать из неогранённого камня."))),
  el("div", "stack", null, ...judged.slice(1).map(card), rest.length ? more : null)));
}

// --- Руны ---
// Одна табличка на все случаи: было и стало сейчас и после кампании. Запас это то, что выше предела.
function stageTable(e, twoStages) {
  const part = (x) => (x ? [x] : []), sides = [e, ...(twoStages ? part(e.later) : [])];
  const resist = (n, k) => el("span", n.full[k] < n.cap[k] ? "low" : "", `${Math.round(Math.min(n.full[k], n.cap[k]))}%`), spare = (n, k) => Math.round(n.full[k] - n.cap[k]);
  const line = (name, ic, cell) => el("tr", "", null, el("th", "", null, icon(ic), name), ...sides.map((x) => { const td = el("td", ""); td.append(...cell(x)); return td; }));
  const moved = (from, to) => (from.textContent === to.textContent ? [to] : [from, " → ", to]);
  const share = (n) => el("b", trend(n), percent(n)), dark = sides.some((x) => Math.round(x.was.spirit) !== Math.round(x.now.spirit));
  return el("table", "stages", null, el("tr", "", null, el("td"), ...[last.runes.stage, "После кампании"].slice(0, sides.length).map((t) => el("td", "when", t))),
    line("Живучесть", "life", (x) => [share(x.life)]), line("Урон", "physical", (x) => [share(x.damage)]),
    line("Здоровье", "life", (x) => moved(whole(x.was.life), whole(x.now.life))),
    ...(e.now.hits ? [line("Переживёшь физический удар", "physical", (x) => moved(whole(x.was.hits.physical), whole(x.now.hits.physical))), line("Переживёшь удар слабейшей стихией", "life", (x) => moved(whole(weakest(x.was)), whole(weakest(x.now))))] : []),
    Number.isFinite(e.now.evade) ? line("Уклонение", "evasion", (x) => moved(whole(`${Math.round(x.was.evade)}%`), whole(`${Math.round(x.now.evade)}%`))) : null,
    ...["fire", "cold", "lightning"].map((k) => line(RESIST[k], k, (x) => [...moved(resist(x.was, k), resist(x.now, k)), spare(x.now, k) > 0 ? el("small", "", `запас ${spare(x.now, k)}`) : ""])),
    dark ? line("Дух", "spirit", (x) => [`${Math.round(x.was.spirit)} → `, el("span", x.now.spirit < x.was.spirit ? "low" : "", Math.round(x.now.spirit))]) : null);
}
const whole = (n) => el("span", "", typeof n === "number" ? Math.round(n).toLocaleString("ru") : n), weakest = (n) => Math.min(n.hits.fire, n.hits.cold, n.hits.lightning);
const runeList = (places) => el("ul", "talents rewards", null, ...places.map((p) => el("li", "", null, el("div", "talent", null, el("b", "", placeName(last.runes.list.find((x) => x.place === p.place)?.slot, p.place)), el("span", "bonus", p.runes.map((r) => (r.n > 1 ? `${r.n} × ${r.name}` : r.name)).join(", "))))));
// Что отнимет замена сверх запаса. Запас общий: прошлые замены плана его уже потратили.
function overspent(e, twoStages) {
  const out = [];
  for (const k of ["fire", "cold", "lightning"]) {
    const bad = [[e, last.runes.stage.toLowerCase()], ...(twoStages && e.later ? [[e.later, "после кампании"]] : [])].filter(([x]) => x.now.full[k] < x.was.full[k] && x.now.full[k] < x.now.cap[k]);
    if (bad.length) out.push(`${RESIST[k]}: ${bad.map(([x, when]) => `${when} ${Math.round(x.now.full[k])}%`).join(", ")}`);
  }
  return out;
}
function drawRunes(c) {
  const page = $("page-runes"), q = c.runes, r = q.result;
  if (c.exact.on) window.api.runes();
  const open = q.list.filter((x) => x.empty > 0), unknown = q.list.filter((x) => x.empty == null && !x.unread), unread = q.list.filter((x) => x.empty == null && x.unread), altered = q.list.filter((x) => x.altered), quote = (list) => list.map((x) => `«${x.name}»`).join(", "), act = (x) => window.api.runePlan(x);
  const spirit = (e) => (e.now.spirit < e.was.spirit ? el("small", "warn", `Дух ${Math.round(e.was.spirit)} → ${Math.round(e.now.spirit)}`) : null);
  const debts = (e) => overspent(e, q.twoStages).map((t) => el("small", "warn", `Запаса не хватит. ${t}`));
  const gains = (e) => el("span", "bonus", null, `живучесть ${percent(e.life)}`, e.later && Math.round(e.later.life) !== Math.round(e.life) ? `, после кампании ${percent(e.later.life)}` : "", Math.round(e.damage) ? `, урон ${percent(e.damage)}` : "");
  const swap = (x, ...more) => el("li", "", null, el("div", "talent", null, el("b", "", x.name), gains(x.e)), el("small", "", `${placeName(x.slot, x.place)}, вместо «${c.worn.find((w) => w.place === x.place)?.name || x.old}»`), spirit(x.e), ...debts(x.e),
    x.owed?.length ? el("small", "warn", upper(x.owed.join(", "))) : null, x.contest ? el("small", "warn", upper(x.contest)) : null, x.loses ? el("small", "warn", "Руны, выбранные для снятой вещи, здесь не посчитаны: в неё их не вставляй") : null, el("div", "buttons", null, ...more));
  const tiers = el("select"); tiers.id = "runeTier"; tiers.append(...q.tiers.map((t) => new Option(t.name, t.id))); tiers.value = q.tier;
  tiers.addEventListener("change", (e) => save({ runeTier: e.target.value }));
  const skip = (x) => { const s = { ...c.profile.runeSkip }; if (x.skip) delete s[x.place]; else s[x.place] = x.name; return save({ runeSkip: s }); };
  const rare = el("input"); rare.type = "checkbox"; rare.id = "runeRare"; rare.checked = c.profile.runeRare; rare.addEventListener("change", () => save({ runeRare: rare.checked }));
  const goals = tucked("Что считать", el("p", null, null, "Важность урона и защиты берётся из цели: ", button(c.aims.find((a) => a.id === c.profile.aim)?.name || "", () => go("pick"), "link")), el("label", "check", null, rare, " Пробовать ядра душ и особые руны"));
  const focused = document.activeElement?.closest("#page-runes") && document.activeElement.id;
  const holes = plate("Пустые гнёзда", open.length ? el("ul", "talents rewards", null, ...open.map((x) => el("li", "", null, el("div", "talent", null, el("b", "", placeName(x.slot, x.place)), el("span", "bonus", x.empty === 1 ? "1 пустое" : `${x.empty} пустых`)), el("small", "", x.name), el("div", "buttons", null, button(x.skip ? "Считать руны и для неё" : "Скоро сменю её", () => skip(x))), x.skip ? el("small", "warn", "Руны в неё не советую") : null))) : el("p", "", unknown.length || unread.length ? "На остальном надетом пустых гнёзд нет." : "На надетом пустых гнёзд не вижу."),
    altered.length ? el("p", "warn", `Руны изменились: ${quote(altered)}. Нажми на этих вещах ${c.profile.wearKey}, пока что всё посчитано без новых рун.`) : null,
    unread.length ? el("p", "warn", `Не знаю, сколько пустых гнёзд: ${quote(unread)}. Игра записала их незнакомо, проверь по самой вещи.`) : null,
    unknown.length ? el("p", "warn", `Не знаю, сколько гнёзд: ${quote(unknown)}. Нажми на этих вещах ${c.profile.hotkey}, и я их увижу.`) : null,
    el("p", "", `Руна вставлена? Нажми на вещи ${c.profile.wearKey}.`), el("label", "", "Какие руны считать", tiers));
  const rules = tucked("Как это считается", el("p", "", "Вынуть руну нельзя, но можно вставить поверх другую, старая при этом пропадёт. Первым идёт набор, лучший на обоих этапах: сейчас и после кампании, где игра снимет ещё 10% огня, холода и молнии. " + (q.soon ? "Кампания почти пройдена, поэтому важнее то, что будет после неё." : "Пока до конца кампании далеко, этапы важны поровну.")),
    el("p", "", "Запас это сопротивление сверх предела. Он один на все замены: каждая тратит то, что осталось от прошлой."),
    el("p", "", "Живучесть (EHP) это много обычных ударов подряд. Переживёшь ли один большой, показывают строки про удар. Шанс уклонения от него не спасает, поэтому он отдельно."),
    el("p", "", "Руны, которые потом нельзя даже заменить, не советую. У особых рун расчёт понимает не все строки, прочитай их сам. Мана и порог оглушения в урон и защиту не входят."));
  const wait = (t) => plate("Какие руны вставить", el("p", "", t));
  const set = c.exact.on && r && !r.error && r.variants.length ? chosenSet(r, q, act) : null;
  const main = !c.exact.on ? [wait(c.exact.busy ? "Запускаю расчёт…" : "Сначала загрузи персонажа: на Главной показано, как.")]
    : !r ? [wait("Примеряю руны…")] : r.error ? [wait("Посчитать не вышло. Причина записана в log.txt рядом с программой.")]
    : [...(set ? set.top : [wait(q.count ? "Ни одна руна заметно не поднимает урон или защиту." : q.list.some((x) => x.skip) ? "Гнёзда есть только в вещах, которые ты скоро сменишь." : "Вставлять некуда. Ниже посчитано, какую вещь менять первой.")])];
  const then = !r || r.error || !c.exact.on ? [] : [set?.rest || null,
      r.chain.length ? plate("Выбранные замены", el("p", "", "Каждая посчитана поверх рун и прошлых замен."), el("ul", "talents rewards", null, ...r.chain.map((x) => swap(x, button("Убрать", () => act({ drop: x.id }))))), el("h3", "", "Вместе с рунами, против того, что на тебе"), stageTable(r.sum, q.twoStages)) : null,
      plate(r.chain.length ? "Что менять дальше" : "Что менять после рун", el("p", "", r.partial ? `Сначала считаю сами вещи: осталось ${c.choice.left} из ${c.choice.all}.` : r.next.length ? "" : r.tried ? "Поверх выбранного ни одна из просмотренных вещей заметно не помогает." : "Подходящих просмотренных вещей нет."),
        r.next.length ? el("ul", "talents rewards", null, ...r.next.map((x) => swap(x, button("Добавить в план", () => act({ add: { id: x.id, place: x.place } })), button("Открыть вещь", () => open_(x))))) : null)];
  page.replaceChildren(el("div", "plan", null, el("div", `stack${r?.busy ? " stale" : ""}`, null, ...main), el("div", "stack", null, holes, goals)), ...(set ? [el("div", `under${r.busy ? " stale" : ""}`, null, set.table)] : []), el("div", "plan under", null, el("div", `stack${r?.busy ? " stale" : ""}`, null, ...then), el("div", "stack", null, rules)));
  if (focused) $(focused)?.focus({ preventScroll: true });
}
const said = (v) => { const n = {}; for (const r of v.places.flatMap((p) => p.runes)) n[r.name] = (n[r.name] || 0) + r.n; return Object.entries(n).map(([name, k]) => (k > 1 ? `${k} × ${name}` : name)).join(", "); };
// Выбранный набор, польза каждого гнезда, таблица остальных наборов и то, что хотели бы вставить вместо последней руны.
const cost = (v) => (v.cost ? `${v.cost.ex >= 10 ? Math.round(v.cost.ex) : v.cost.ex.toFixed(1).replace(".", ",")}${v.cost.few ? ", мало сделок" : ""}` : "неизвестна");
const runesIn = (list) => list.map((x) => (x.n > 1 ? `${x.n} × «${x.name}»` : `«${x.name}»`)).join(", ");
function chosenSet(r, q, act) {
  const v = r.variants.find((x) => x.key === r.picked) || r.variants[0], lead = v === r.variants[0], all = [...r.variants, ...r.others], two = q.twoStages && !!v.e.later;
  const tier = q.tiers.find((t) => t.id === r.size)?.name.toLowerCase(), swap = r.swap, both = (x) => `${percent(x.life)}${x.later == null ? "" : ` сейчас, ${percent(x.later)} после кампании`}`;
  const title = lead ? (two ? "Лучший набор на оба этапа" : "Лучший набор") : v.modes[0] || "Твой выбор";
  const main = el("section", "plate rune chosen", null, el("h2", "", title), runeList(v.places), gainsOf(v.e, true),
    ...v.notes.map((n) => el("p", "warn", `${n.name}: ${n.lines.join("; ")}.${n.mana ? " Мана нужна и для умений, а хватит ли её в бою, расчёт не знает." : ""}`)),
    lead && r.twin ? el("p", "", `Не хуже и ${said(r.variants.find((x) => x.key === r.twin))}.`) : null,
    swap && Math.round(swap.life) > 0 ? el("p", "", `После кампании замени ${runesIn(swap.from)} на ${runesIn(swap.to)}: живучесть ещё ${percent(swap.life)}.${swap.low.length ? ` Это верно, пока ${swap.low.map((k) => RESIST[k].toLowerCase()).join(" и ")} не закроет новая вещь.` : ""}`) : null,
    folded("runeNumbers", "Числа до и после, цена", el("div", "", null, el("p", "", `Цена: ${v.cost ? `около ${cost(v)} сфер возвышения` : "неизвестна"}.`), stageTable(v.e, q.twoStages))));
  const why = r.why && tucked("Что даёт каждое гнездо", el("ol", "talents rewards", null, ...r.why.steps.map((x) => el("li", "", null, el("div", "talent", null, el("b", "", x.name), el("span", "bonus", `живучесть ${both(x)}`)), x.now.length ? el("small", "", upper(x.now.join(", "))) : null, x.then.length && x.then.join() !== x.now.join() ? el("small", "", `После кампании: ${x.then.join(", ")}`) : null))));
  const resist = (e) => ["fire", "cold", "lightning"].map((k) => Math.round(Math.min(e.now.full[k], e.now.cap[k]))).join(" / ");
  const row = (x) => { const on = x.key === v.key, n = x.e.later; return el("tr", on ? "on" : "", null, el("th", "", null, el("button", "pick", said(x)), x.modes.length ? el("small", "", x.modes.join(", ")) : null), el("td", trend(x.e.life), percent(x.e.life)), two ? el("td", trend(n.life), percent(n.life)) : null, el("td", "", Math.round(x.e.now.life)), x.e.now.hits ? el("td", "", Math.round(weakest(x.e.now))) : null, el("td", "", resist(x.e)), two ? el("td", "", resist(n)) : null, el("td", "", cost(x))); };
  const rows = all.map((x) => { const tr = row(x); const b = tr.querySelector("button"); b.setAttribute("aria-pressed", x.key === v.key); b.addEventListener("click", () => act({ pick: x.key })); return tr; });
  const table = tucked(`Другие наборы: ${all.length - 1}`, el("p", "", `${r.full ? `Размер «${tier}» перебран целиком.` : "Перебор неполный."} Нажми на набор, чтобы выбрать его.`),
    el("div", "wide", null, el("table", "sets", null, el("tr", "", null, ...["Набор", two ? "Живучесть сейчас" : "Живучесть", two && "После кампании", "Здоровье", v.e.now.hits && "Удар стихией", two ? "Огонь / холод / молния сейчас" : "Огонь / холод / молния", two && "Потом", "Цена, сфер"].filter(Boolean).map((t) => el("td", "when", t))), ...rows)));
  const last = r.why?.steps.at(-1), rest = last && r.why.others.length ? tucked(`Почему последней «${last.name}»`, el("ul", "talents rewards", null, ...r.why.others.map((x) => el("li", "", null, el("div", "talent", null, el("b", "", x.name), el("span", "bonus", `живучесть ${both(x)}`)), el("small", "", x.now.length ? upper(x.now.join(", ")) : "Сейчас не меняет ничего из того, что видит расчёт")))),
    r.why.idle.length ? el("p", "", `Ни урона, ни защиты не дают: ${r.why.idle.join(", ")}.`) : null) : null;
  return { top: [main, why].filter(Boolean), table, rest };
}
const open_ = (x) => open(x.slot, x.id);

// --- Награды кампании ---
const rewardPlace = (x) => `Глава ${x.act}, ${x.zone}: ${x.how}`;
const tucked = (title, ...more) => el("section", "plate", null, folded(title.replace(/[\d«].*/, ""), title, el("div", "", null, ...more.filter(Boolean))));
const plate = (title, ...more) => el("section", "plate", null, el("h2", "", title), ...more);
const takeButtons = (x, text = "Уже есть") => (x.picks ? x.picks.map((p) => button(`${text}: ${p.text}`, () => window.api.reward(x.id, p.id))) : [button(text, () => window.api.reward(x.id, 0))]);
// Награда, про которую файл ничего не знает: спрашиваем, а не обвиняем в пропуске.
const askRow = (x) => el("li", "", null, el("div", "talent", null, el("b", "", x.name), el("span", "bonus", x.bonus)), x.zone ? el("small", "", rewardPlace(x)) : null, x.helps ? el("small", "helps", x.helps) : null,
  x.denied ? el("small", "warn", "По твоим словам, ещё не взято. За наградой можно вернуться.") : null,
  el("div", "buttons", null, ...takeButtons(x), x.denied ? null : button("Ещё нет", () => window.api.notYet(x.id, true))));
const sayRewards = (list) => `В файле от ${when(last.sync?.changed || last.build.time)} этих наград нет. Если взять их после сохранения, файл об этом не знает. Взяты ли они, виднее тебе: нажми, и расчёт обновится.`;
function drawRewards(c) {
  const page = $("page-rewards"), r = c.rewards;
  if (!r || r.unknown) return page.replaceChildren(el("div", "stack", null, plate("Награды кампании", el("p", "", r?.unknown || "Какие награды взяты, видно только по персонажу из Path of Building."))));
  const of = (state) => r.list.filter((x) => x.state === state), check = of("verification_required"), told = of("user_confirmed"), got = of("import_confirmed"), ahead = of("upcoming").filter((x) => !x.endgame), later = of("upcoming").filter((x) => x.endgame);
  const row = (x) => el("li", "", null, el("div", "talent", null, el("b", "", x.name), el("span", "bonus", x.bonus)), x.zone ? el("small", "", rewardPlace(x)) : null, x.helps ? el("small", "helps", x.helps) : null,
    x.state === "upcoming" && !(x.endgame && c.profile.stage === "leveling") ? el("div", "buttons", null, ...takeButtons(x)) : null,
    x.state === "user_confirmed" ? el("div", "buttons", null, button("Отменить", () => window.api.reward(x.id, null))) : null);
  const list = (rows, draw = row) => el("ul", "talents rewards", null, ...rows.map(draw)), since = when(c.sync?.changed || c.build.time), { spent, total, left, places } = r.points;
  page.replaceChildren(el("div", "plan", null,
    el("div", "stack", null,
      plate("Проверь сам", el("p", "", check.length ? sayRewards(check) : told.length ? "Про все награды пройденных глав уже известно." : `Все награды пройденных глав есть в файле от ${since}.`), check.length ? list(check, askRow) : null),
      told.length ? plate("Отмечено тобой", el("p", "", "Расчёт их уже учитывает. Когда награда появится в новом файле, дважды она не посчитается."), list(told)) : null,
      plate("Очки талантов за задания", el("p", "", spent == null ? "Сколько очков за задания потрачено, скажу, когда Path of Building посчитает персонажа." : left ? `В файле потрачено ${spent} из ${total}. Ещё ${left} либо не получены, либо не вложены, либо вложены уже после сохранения: что из этого, по файлу не видно.` : `Потрачены все ${total} за кампанию.`),
        left ? el("details", "", null, el("summary", "", "Где их дают, по два за каждое место"), el("ul", "talents rewards", null, ...places.map((p) => el("li", "", null, el("small", "", rewardPlace(p)))))) : null)),
    el("div", "stack", null,
      ahead.length ? plate("Ещё впереди", list(ahead)) : null,
      plate(`Получено ${got.length + told.length} из ${r.list.length - later.length}`, el("ul", "talents rewards", null, ...got.map((x) => el("li", "", null, el("div", "talent", null, el("b", "", x.name), el("span", "bonus", x.bonus)))))),
      later.length ? plate("После кампании", el("p", "", "Это не пропущено: их дают только экспедиции на картах. Ещё по очку талантов после кампании дают Olroth's Boon и Site of the Chosen."), list(later)) : null)));
}

// --- Обновление ---
const SHEET = { fire: "Огонь", cold: "Холод", lightning: "Молния", chaos: "Хаос" };
const ago = (time) => {
  const m = Math.max(0, Math.round((Date.now() - time) / 6e4)), h = Math.round(m / 60), d = Math.round(h / 24);
  return m < 1 ? "только что" : m < 60 ? `${MANY(m, "минуту", "минуты", "минут")} назад` : h < 24 ? `${MANY(h, "час", "часа", "часов")} назад` : `${MANY(d, "день", "дня", "дней")} назад`;
};
const toCheck = (c) => (c.rewards?.list || []).filter((x) => x.state === "verification_required" && !x.denied);
let typed = null; // недописанные числа из игры: окно перерисовывается само
function gamePlate(c) {
  const s = c.sync, k = s.check, value = (key) => typed?.[key] ?? (k && !k.stale ? k.game[key] : null) ?? "";
  const form = el("form", "sheet", null, ...Object.entries(SHEET).map(([key, name]) => {
    const input = el("input");
    Object.assign(input, { type: "number", id: `g-${key}`, min: -200, max: 300, value: value(key) });
    input.addEventListener("input", () => { typed = Object.fromEntries(Object.keys(SHEET).map((x) => [x, $(`g-${x}`).value])); });
    return el("label", "", name, input, el("small", "", s.now[key] > s.caps[key] ? `жду ${s.now[key]}%, предел ${s.caps[key]}%` : `жду ${s.now[key]}%`));
  }));
  const go = button("Сверить", () => {});
  go.type = "submit";
  form.append(el("div", "buttons", null, go, k ? button("Убрать сверку", () => { typed = null; window.api.checkGame(null); }) : null));
  form.addEventListener("submit", (e) => { e.preventDefault(); const game = Object.fromEntries(Object.keys(SHEET).map((x) => [x, $(`g-${x}`).value])); typed = null; window.api.checkGame(game); });
  const fix = (r) => (r.add ? el("div", "buttons", null, button(`Отметить «${r.add.name}»`, () => window.api.reward(r.add.id, r.add.pick))) : r.drop ? el("div", "buttons", null, button(`Снять отметку «${r.drop.name}»`, () => window.api.reward(r.drop.id, null))) : null);
  const line = (r) => el("li", r.state, null, el("div", "talent", null, el("b", "", r.name), el("span", r.state === "ok" ? "up" : "warn", r.state === "ok" ? `${r.game}%, сходится` : r.state === "capped" ? `${r.game}%` : `в игре ${r.game}%, в расчёте ${r.calc}%`)),
    r.text ? el("small", "", r.text) : null,
    r.add ? el("small", "warn", `Ровно столько даёт «${r.add.name}», а она не отмечена.`) : r.drop ? el("small", "warn", `Ровно столько даёт отмеченная «${r.drop.name}». Возможно, в игре её ещё нет.`) : null, k.stage ? null : fix(r));
  const other = c.stages.find((x) => x.id !== c.profile.stage), off = k?.rows.some((r) => r.state === "off" && !r.add && !r.drop);
  return plate("Сверь с игрой", el("p", "", "Сопротивления сам узнать не могу. Открой окно персонажа и впиши их сам, хватит и одного."), form,
    !k ? null : k.stale ? el("p", "warn", `Сверка от ${when(k.at)} устарела: с тех пор сменились файл, вещи или этап. Впиши числа заново.`)
      : el("div", "", null, el("p", k.ok ? "good" : "warn", k.full ? `Всё сходится с игрой, сверено ${when(k.at)}.` : k.ok ? `Вписанное сходится, сверено ${when(k.at)}.` : k.capped ? `Проверить не вышло: ${k.rows.filter((r) => r.state === "capped").map((r) => r.name.toLowerCase()).join(" и ")} на пределе.` : `Есть расхождения, сверено ${when(k.at)}.`), el("ul", "talents rewards", null, ...k.rows.map(line)),
        k.stage && other ? el("p", "warn", "Огонь, холод и молния разошлись ровно на 10. Так бывает, когда выбран не тот этап: после кампании штраф больше.") : null,
        k.stage && other ? el("div", "buttons", null, button(`Выбрать этап «${other.name}»`, () => save({ stage: other.id }))) : null,
        off && !k.stage ? el("p", "", "Эту разницу награды не объясняют. Проверь, отмечено ли надетое через F5, или сохрани персонажа заново.") : null));
}
// Что окно узнаёт само. Про чтение журнала говорим прямо: игрок должен о нём знать.
function logPlate(s) {
  const g = s.log, off = button(g.on ? "Не читать журнал" : "Читать журнал игры", () => window.api.gameLog({ on: !g.on })), find = button("Указать файл", () => window.api.gameLog({ pick: true }), "link");
  return plate("Само из игры",
    el("p", !g.able || (g.on && (!g.found || g.odd)) ? "warn" : "", !g.able ? "Уровень обновляется сам только у персонажа, импортированного из игры." : !g.on ? "Уровень впиши на Главной или обнови файл. Могу брать его сам из журнала игры Client.txt, если разрешишь." : g.odd ? "Это не похоже на журнал игры. Укажи Client.txt из папки logs." : g.found ? `Читаю журнал игры Client.txt.${g.level ? ` Последний уровень: ${g.level}.` : " Новых уровней после файла нет."}` : "Журнал игры Client.txt не нашёл. Укажи файл сам."),
    el("p", "", `${g.on ? "Беру" : "Возьму"} только твой уровень, выход на карты и сброс талантов. Чат и чужие имена не сохраняю, никуда ничего не отправляю.`),
    g.able ? el("div", "buttons", null, off, g.on ? find : null) : null);
}
// Таланты, камни и награды отдаёт только импорт в Path of Building. Кнопки названы так, как там написано.
function importPlate(s) {
  const why = s.log.reset ? "Похоже, таланты сброшены: расчёт видит старое дерево." : s.need ? `Пора: расчёт не видит до ${MANY(s.need, "таланта", "талантов", "талантов")}.` : "Сейчас не обязательно.";
  return plate("Таланты, камни и награды", el("p", s.log.reset || s.need ? "warn" : "good", why), el("p", "", "Их отдаёт только импорт в Path of Building. Заодно придут и все надетые вещи."),
    s.pob ? el("div", "buttons", null, button("Открыть Path of Building", () => window.api.openPob(), "btn main")) : null,
    el("ol", "talents rewards", null, ...["Import/Export Build, затем Start", "Passive Tree and Jewels и Import", "Items and Skills", "Ctrl+S. Дальше окно подхватит само"].map((t) => el("li", "", t))));
}
function drawSync(c) {
  const page = $("syncbody"), s = c.sync;
  if (!s) return page.replaceChildren(el("div", "stack", null, plate("Обновление персонажа", el("p", "", c.profile.manual ? "Сейчас включены числа, вписанные вручную. Чтобы видеть обновления, выключи их в настройках." : "Сохрани персонажа в Path of Building, и здесь появится, когда он обновлялся и что изменилось."))));
  if (page.contains(document.activeElement) && document.activeElement.tagName === "INPUT" && typed) return; // числа ещё вписывают
  const list = (rows, draw) => el("ul", "talents rewards", null, ...rows.map(draw)), check = toCheck(c), denied = (c.rewards?.list || []).filter((x) => x.denied), d = s.diff;
  const row = (name, side, note, ...more) => el("li", "", null, el("div", "talent", null, el("b", "", name), el("span", "bonus", side || "")), note ? el("small", "", note) : null, ...more);
  const undo = (e) => (e.kind === "level" || e.kind === "stage" ? () => window.api.gameLog({ undo: e.kind }) : e.kind === "reward" ? () => window.api.reward(e.id, null) : () => window.api.unwear(e.place));
  const state = check.length ? ["warn", `Нужно проверить: ${MANY(check.length, "награда", "награды", "наград")}.`] : s.edits.length ? ["good", "Персонаж из файла вместе с правками после него."] : s.old ? ["warn", "Файлу больше трёх дней. Если персонаж изменился, сохрани его заново."] : ["good", "Персонаж взят из файла, правок сверху нет."];
  const plus = (r) => `${r.from}${r.unit} → ${r.to}${r.unit}`, same = d && !d.rows.length && !d.items.length && !d.rewards.length && !d.talents.added && !d.talents.removed;
  page.replaceChildren(el("div", "plan", null,
    el("div", "stack", null,
      s.newer ? plate("Есть файл новее", el("p", "", `«${s.newer.name}» сохранён ${when(s.newer.time)}. В нём тот же персонаж, но имя файла другое. Это может быть и план на будущее, поэтому сам я на него не перехожу.`), el("div", "buttons", null, button("Взять этот файл", () => save({ pobFile: s.newer.file })))) : null,
      plate("Данные о персонаже", el("p", "big", `Сохранён ${when(s.changed)}, ${ago(s.changed)}`), el("p", state[0], state[1]),
        el("p", "", `Файл «${s.file}».${s.saved !== s.changed ? ` Его пересохранили ${when(s.saved)}, но персонаж в нём не изменился.` : ""}${s.imported ? " Время самого импорта Path of Building не записывает, поэтому показано время сохранения." : " Этот билд собран руками, а не взят из игры."}`),
        el("p", "", s.busy ? "Path of Building сейчас пересчитывает персонажа." : s.engine ? "Path of Building посчитал персонажа с этими данными." : "Path of Building не отвечает, числа здесь приблизительные.")),
      plate("Изменилось после файла", s.edits.length ? null : el("p", "", "Пока ничего. Сюда попадут вещи, отмеченные через F5, и награды, которые ты отметишь."),
        s.edits.length ? list(s.edits, (e) => row(e.name, e.text || placeName(e.slot, e.place), e.at ? `${e.kind === "level" ? "Получен" : e.kind === "stage" ? "Переключено" : "Отмечено"} ${when(e.at)}` : "", el("div", "buttons", null, button("Отменить", undo(e))))) : null,
        s.closed.length ? el("details", "", null, el("summary", "", `Уже не нужны: ${MANY(s.closed.length, "отметка", "отметки", "отметок")}`), list(s.closed, (x) => row(x.name, "", x.text))) : null),
      check.length ? plate("Проверь сам", el("p", "", sayRewards(check)), list(check, askRow)) : null,
      denied.length ? plate("Ещё не взято", list(denied, askRow)) : null),
    el("div", "stack", null,
      logPlate(s),
      importPlate(s),
      gamePlate(c),
      plate("Что изменилось в файле", !d ? el("p", "", "Сравнивать пока не с чем. Когда сохранишь персонажа заново, здесь будет, что было и что стало.")
        : el("p", "", `Было в файле от ${when(d.from)}, стало в файле от ${when(d.to)}.${same ? " Заметных перемен нет." : ""}`),
        d?.rows.length ? list(d.rows, (r) => row(r.name, plus(r))) : null,
        d?.rewards.length ? list(d.rewards, (n) => row(n, "есть в файле")) : null,
        d?.items.length ? list(d.items, (i) => row(placeName(i.slot, i.place), "", `${i.from || "пусто"} → ${i.to || "пусто"}`)) : null,
        d?.talents.added || d?.talents.removed ? el("p", "", `Таланты: добавлено ${d.talents.added}, убрано ${d.talents.removed}.`) : null))));
}

// --- Билды ---
let naming = null, sureRemove = null;
function drawBuilds(c) {
  $("pobFile").replaceChildren(new Option(c.builds.length ? "Свежий персонаж" : "Билдов пока нет", ""), ...c.builds.map((x) => new Option(x.name, x.file)));
  $("pobFile").value = c.builds.some((x) => x.file === c.profile.pobFile) ? c.profile.pobFile : "";
  const had = $("newFile").value, free = c.builds.filter((x) => x.file !== c.build?.file && !c.targets.some((t) => t.file === x.file));
  $("newFile").replaceChildren(...(free.length ? free : [{ name: "Других билдов в папках нет", file: "" }]).map((x) => new Option(x.name, x.file)));
  if (free.some((x) => x.file === had)) $("newFile").value = had;
  $("addFile").disabled = !free.length;
  if (naming && $("targets").contains(document.activeElement) && document.activeElement.tagName === "INPUT") return; // имя ещё печатают
  const about = { me: "Польза каждого свойства измерена на твоём персонаже.", guide: "Важность свойств взята из гайда. Урон и живучесть всё равно твои." };
  $("targets").replaceChildren(...c.targets.map((t) => {
    const fits = t.fits.map((id) => c.seen.find((s) => s.id === id)).filter(Boolean);
    const row = el("article", `target${t.on ? " on" : ""}`);
    const head = el("h3", "", t.name);
    if (naming === t.id) {
      const input = el("input");
      input.value = t.name; input.maxLength = 60; input.setAttribute("aria-label", "Название билда");
      const done = (keep) => { if (naming !== t.id) return; naming = null; if (keep && input.value.trim() && input.value !== t.name) window.api.renameBuild(t.id, input.value); else draw(last); };
      input.addEventListener("keydown", (e) => { if (e.key === "Enter") done(true); if (e.key === "Escape") done(false); });
      input.addEventListener("blur", () => done(true));
      head.replaceChildren(input);
    }
    row.append(head, el("p", "", [t.author && `Автор ${t.author}.`, t.kind === "own" ? (t.file ? `Файл «${t.fileName}».` : "Свои приоритеты для твоего персонажа.") : t.bare ? "" : about[t.kind]].filter(Boolean).join(" ")),
      el("p", "", [t.focus === "Поровну" ? "Урон и живучесть важны поровну" : `Важнее ${t.focus.toLowerCase()}`, t.keep.length && `не терять: ${t.keep.join(", ")}`, t.skill && `умение: ${t.skill}`].filter(Boolean).join("; ")));
    if (t.bare) row.append(el("p", "warn", `${BORROWED}.`));
    if (t.needs && t.goal && !t.on) row.append(el("p", "", `Готовишься к нему: напомню не продавать вещи, которые он потребует (${t.needs}). Сами советы от этого не меняются.`));
    if (t.missing) row.append(el("p", "warn", "Файл пропал: его переименовали или перенесли. Удали этот билд и добавь заново."));
    if (t.failed) row.append(el("p", "warn", "Посчитать этот билд не вышло, причина в log.txt рядом с программой."));
    if (fits.length) row.append(el("div", "fits", null, el("b", "", "Здесь лучше того, что в билде:"), ...fits.slice(0, 8).map((s) => button(s.name, () => open(s.slot, s.id), "link"))));
    else if (t.file && !t.missing && !t.failed) row.append(el("p", "", c.othersBusy ? "Примеряю твои находки…" : "Из просмотренных вещей ничего не лучше того, что в билде."));
    const choose = button(t.on ? "Выбран" : "Выбрать", () => save({ target: t.id }));
    choose.setAttribute("aria-pressed", String(t.on));
    const tools = el("div", "buttons", null, choose, t.on ? button("Настроить советы", () => go("settings"), "link") : null);
    if (t.needs && !t.on) tools.append(button(t.goal ? "Больше не готовлюсь" : "Готовлюсь к нему", () => save({ goal: t.goal ? "" : t.id }), "link"));
    if (t.kind === "own") tools.append(button("Переименовать", () => { naming = t.id; draw(last); $("targets").querySelector("input")?.select(); }, "link"),
      button(sureRemove === t.id ? "Точно удалить?" : "Удалить", () => { if (sureRemove === t.id) { sureRemove = null; window.api.removeBuild(t.id); } else { sureRemove = t.id; draw(last); } }, "link"));
    row.append(tools);
    return row;
  }));
}
async function addBuild(what) {
  const r = await window.api.addBuild(what);
  $("state").textContent = r.ok ? "" : r.error;
  if (r.id && !what.file && !what.open) { naming = r.id; draw(last); $("targets").querySelector("input")?.select(); }
}
// Что вещь даст другим билдам.
function othersOf(x) {
  if (!x.others?.length) return null;
  const word = { better: "лучше, чем там", trade: "на выбор", same: "как там", worse: "хуже, чем там", breaks: "не надеть" };
  return el("div", "block others", null, el("h3", "", "Для других билдов"), el("table", "change fit", null, ...x.others.map((o) => el("tr", "", null, el("th", "", o.name),
    el("td", trend(o.damage), `урон ${percent(o.damage)}`), el("td", trend(o.life), `живучесть ${percent(o.life)}`), el("td", o.free ? "" : o.kind === "better" ? "up" : o.kind === "trade" ? "" : "down", (o.free ? "там пусто" : word[o.kind]) + (o.sure ? "" : ", неточно"))))));
}

// --- Настройки ---
// Образец карточки: настоящая вещь из истории, а пока её нет, придуманная.
const SAMPLE = {
  name: "Клык метели", base: "Кольцо с сапфиром", rarity: "rare", slot: "ring", grade: "good", label: "Хорошая вещь", advice: { label: "Надень", why: "урон +6%, живучесть +9%", tone: "top", go: true }, notes: [],
  sure: { level: "high", text: "все свойства поняты" }, compare: { name: "Старое кольцо", resists: [{ key: "cold", from: 41, to: 63 }, { key: "fire", from: 75, to: 68 }], exact: { damage: 6.2, life: 9.4, was: { damage: 18985, boss: 15210, endure: 4890, life: 1480 }, now: { damage: 20162, boss: 16153, endure: 5350, life: 1562 } } },
  stats: [{ text: "+82 к максимуму здоровья", ref: "# to maximum Life", grade: "top", label: "Отлично", weight: 7, quality: "top", use: "важно", range: "82 из 99" }, { text: "+37% к сопротивлению холоду", ref: "#% to Cold Resistance", grade: "good", label: "Хорошо", weight: 9, quality: "good", use: "важно", range: "37 из 45" }],
};
function drawSample(c) {
  const real = c.seen.find((s) => s.compare?.exact && !s.waiting);
  $("sample").parentElement.style.zoom = 1;
  $("sample").style.zoom = c.profile.scale / 100;
  $("sample").style.setProperty("--o", `${c.profile.opacity}%`);
  drawCard($("sample"), { ...(real || SAMPLE), guide: c.guide, wearKey: c.profile.wearKey, viewKey: c.profile.viewKey, full: c.profile.full, plain: c.profile.plain });
}
// Своё место: карточку перетаскивают прямо на экране, потом нажимают «Готово».
let moving = false;
const SPOT_NOTE = {
  tooltip: "Экран игры я не читаю, поэтому место подсказки прикидываю от курсора. Если карточка её закрывает, выбери другой край или своё место.",
  cursor: "Ближе всего к вещи, но подсказку игры может закрыть.", left: "Всегда у левого края, на высоте курсора.", right: "Всегда у правого края, на высоте курсора.", fixed: "Всегда на выбранном месте.",
};
function drawSpot(c) {
  const now = moving ? "fixed" : c.profile.spot;
  $("spot").replaceChildren(...c.spots.map((s) => new Option(s.name, s.id)));
  $("spot").value = now;
  $("spotNote").textContent = moving ? "Перетащи карточку на экране мышью. Если игра на весь экран, переключи её в оконный режим без рамки." : SPOT_NOTE[now];
  const act = (step) => () => { moving = step === "start"; window.api.moveCard(step, { ...SAMPLE, wearKey: c.profile.wearKey, viewKey: c.profile.viewKey }); drawSpot(last); };
  $("spotTools").replaceChildren(...(moving ? [button("Готово", act("done")), button("Отмена", act("cancel"), "link")] : now === "fixed" ? [button("Переставить", act("start"))] : []));
}
function drawSettings(c) {
  const b = c.build;
  const loose = c.stock.unknown + c.stock.lost;
  $("clear").parentElement.hidden = !loose;
  $("clear").textContent = `Забыть вещи, которых у тебя нет или наличие не отмечено (${loose})`;
  $("empty").hidden = !!b;
  $("why").textContent = c.foreignBuild ? `Билд «${c.foreignBuild}» не импортирован с персонажа. Если он твой, выбери его на вкладке «Билды».` : c.emptyBuild ? `В билде «${c.emptyBuild}» нет вещей, поэтому я его не беру.` : "";
  $("why").hidden = !$("why").textContent;
  for (const [name, id] of [["wear", "wearKey"], ["list", "listKey"], ["item", "hotkey"]]) for (const k of document.querySelectorAll(`.key-${name}`)) k.textContent = c.profile[id];
  $("folder").textContent = c.folder;
  // Форму не трогаем, пока в ней печатают.
  if (!$("form").contains(document.activeElement)) for (const id of Object.keys(FIELDS)) $(`f-${id}`).value = c.profile[id];
  $("manual").checked = c.profile.manual;
  $("manual").parentElement.hidden = !b;
  $("form").hidden = !!b && !c.profile.manual;
  for (const id of ["hotkey", "wearKey", "viewKey", "haveKey", "listKey"]) {
    $(id).replaceChildren(...c.hotkeys.map((k) => new Option(k, k)));
    $(id).value = c.profile[id];
  }
  for (const id of ["scale", "opacity", "zoom", "min", "risk"]) { if (document.activeElement !== $(id)) $(id).value = c.profile[id]; $(`${id}Out`).textContent = `${$(id).value}%`; }
  $("full").checked = c.profile.full;
  $("talk").value = c.profile.plain ? "plain" : "rude";
  drawSpot(c);
  const had = document.activeElement?.dataset?.tick;
  $("keep").replaceChildren($("keep").querySelector("legend"), ...ticks(c.comforts, c.profile.keep, (keep) => save({ keep })));
  if (had) $("keep").querySelector(`[data-tick="${had}"]`)?.focus({ preventScroll: true });
  // Выбранное умение оставляем в списке, даже если в этом билде его нет.
  const skills = [...new Set([...(c.exact.skills || []), c.profile.skill].filter(Boolean))];
  $("skill").replaceChildren(new Option(c.exact.skill && !c.profile.skill ? `Из билда: ${c.exact.skillName}` : "Из билда", ""), ...skills.map((s) => new Option(c.exact.names[s] || s, s)));
  $("skill").value = c.profile.skill;
  $("saveUnknown").checked = c.profile.saveUnknown;
  $("forWhom").textContent = `Советы: ${c.guide.title}`;
  drawSample(c);
}

// Любая перерисовка идёт через steady: он возвращает прокрутку, раскрытое, набранное и фокус.
const draw = (c) => steady.keep(() => render(c), () => `${tab === "hero" ? `${picked}|${pickedId}` : ""}`);
function render(c) {
  const fresh = c.latest && last && c.latest !== last.latest && c.seen.find((s) => s.id === c.latest);
  const first = !last;
  last = c;
  setTalk(c.profile.plain);
  const b = c.build, auto = b && !c.profile.manual;
  if (fresh) { choose(cellOf(c, fresh.slot, fresh.id), fresh.id); tab = "hero"; }
  if (!picked || !(wornIn(c, picked) || seenIn(c, picked).length)) {
    const start = c.seen.find(puts) || c.worn[0] || c.seen[0];
    picked = null;
    if (start) choose(c.worn.includes(start) ? Object.keys(CELLS).find((k) => wornIn(c, k) === start) : cellOf(c, start.slot, start.id), start.id);
  }
  if (first) tab = "home";

  $("name").textContent = b ? b.name : "Мой персонаж";
  // Персонажей несколько: переключаются прямо в шапке, вещи, отметки и условия у каждого свои.
  const many = c.heroes.length > 1 && !c.start, who = $("who");
  who.hidden = !many;
  if (many && document.activeElement !== who) { who.replaceChildren(...c.heroes.map((h) => new Option(`${h.name}, ${heroLine(h)}`, h.file))); who.value = b?.file || ""; }
  // Уровень в шапке ведёт туда, где его меняют: файл отстаёт от игры.
  const reached = button(`${c.now.level} уровень`, () => { go("home"); $("levelNow")?.select(); }, "link"); reached.title = "Указать уровень";
  $("from").replaceChildren(auto ? reached : `${c.now.level} уровень`, [auto && b.level >= c.now.level ? " по файлу" : "", ...[auto && (CLASS_NAMES[b.className] || b.className), c.exact.skillName, c.goalNow ? c.goalNow.name : c.guide.title].filter(Boolean).map((t) => `, ${t}`)].join(""));
  document.body.classList.toggle("starting", !!c.start && !c.build);
  const waits = toCheck(c).length + (c.sync?.newer ? 1 : 0) + (c.sync?.need || c.sync?.log.reset ? 1 : 0), sync = $("refresh");
  sync.className = `btn ${c.fresh.old || waits ? "old" : ""}`;
  sync.replaceChildren("Обновить", el("small", "", b && !c.profile.manual ? `файл ${ago(c.sync?.changed || b.time)}` : c.profile.manual ? "числа вручную" : "нет персонажа"));
  sync.setAttribute("aria-pressed", String(tab === "sync"));
  $("freshness").textContent = [c.fresh.text, b?.setTitle && `Комплект «${b.setTitle}»`, c.marked.length && `Отмечено в игре:\u00a0${c.marked.length}`].filter(Boolean).join(". ");
  $("freshness").className = c.fresh.old ? "warn" : "";
  if (c.spoiled?.length && !$("state").textContent) $("state").textContent = `Файл с данными был повреждён, начал новый. Старый сохранил рядом: ${c.spoiled.join(", ")}`;
  $("target").replaceChildren(...[["Мой персонаж", "me"], ["Гайды", "guide"], ["Свои билды", "own"]].map(([label, kind]) => {
    const list = c.targets.filter((t) => t.kind === kind).map((t) => new Option(t.name, t.id));
    if (kind === "me") return list[0];
    if (!list.length) return "";
    const group = el("optgroup", "", null, ...list);
    group.label = label;
    return group;
  }));
  $("target").value = c.profile.target;
  const g = c.guide, item = (k, v) => el("span", "", `${k}: `, el("b", "", v));
  $("facts").replaceChildren(...(g.author ? [item("Автор", g.author)] : []), ...(g.skill ? [item("Умение", g.skill)] : []),
    item("Расчёт", auto && c.exact.on ? "Path of Building" : auto && c.exact.busy ? "запускается…" : "быстрая оценка по статам"), ...(auto && c.exact.problem ? [el("span", "warn", "Точный расчёт не запустился, причина в log.txt рядом с программой")] : []), ...(g.borrowed ? [el("span", "warn", `${BORROWED}.${auto && c.exact.on ? " Урон и живучесть при этом считаются точно." : ""}`)] : []));
  $("trust").replaceChildren(...(c.trust || []).filter((t) => !t.ok).map((t) => { const b = button(null, () => go("sync"), `seal ${t.ok ? "ok" : "old"}`); b.append(el("b", "", `${t.name}: `), `${since(t.at)}${t.note ? `, ${t.note}` : ""}`); return b; }),
    ...(c.stock.all ? [(() => { const b = button(null, () => { Object.assign(filter, { slot: "", kind: "", have: "" }); go("history"); }, "seal"); b.append(el("b", "", "История: "), [`есть ${c.stock.have}`, c.stock.stash && `в сундуке ${c.stock.stash}`, c.stock.later && `на будущее ${c.stock.later}`, c.stock.unknown && `не отмечено ${c.stock.unknown}`].filter(Boolean).join(", ")); return b; })()] : []));
  $("stages").replaceChildren(...(c.stages.length > 1 ? c.stages : []).map((s) => {
    const x = button(s.name, () => save({ stage: s.id }));
    x.setAttribute("aria-pressed", String(c.profile.stage === s.id));
    return x;
  }));
  const count = fromPool(c).filter(puts).length, focus = document.activeElement?.dataset?.tab, section = sectionOf(tab);
  const tabs = (list, on) => list.map(([id, name, key, n]) => {
    const t = button(name, () => go(id), "");
    if (n) { const badge = el("span", "", n); badge.title = "Есть что посмотреть"; t.append(badge); }
    t.dataset.tab = key;
    t.setAttribute("role", "tab");
    t.setAttribute("aria-selected", String(on(id)));
    return t;
  });
  const news = { plan: count, rewards: toCheck(c).length };
  $("tabs").replaceChildren(...tabs(SECTIONS.map(([name, list]) => [lately[name] || list[0][0], name, name, 0]), (id) => sectionOf(id) === section));
  const pages = section && section[1].length > 1 ? section[1] : [];
  $("pages").hidden = !pages.length;
  $("pages").replaceChildren(...tabs(pages.map(([id, name]) => [id, name, id, news[id]]), (id) => id === tab));
  if (focus) document.querySelector(`[data-tab="${focus}"]`)?.focus({ preventScroll: true });
  for (const id of PAGES) $(`page-${id}`).hidden = tab !== id;
  if (tab === "home") drawHome(c);
  if (tab === "pick") drawPick(c);
  if (tab === "end") drawEnd(c);
  if (tab === "hero") { drawDoll(c); drawItem(c); }
  if (tab === "plan") drawPlan(c);
  if (tab === "runes") drawRunes(c);
  if (tab === "sets") drawSets(c);
  if (tab === "compare") drawCompare(c); else lookSnaps(false);
  if (tab === "market") drawMarket(c);
  if (tab === "history") drawHistory(c);
  if (tab === "gems") drawGems(c);
  if (tab === "tree") drawTree(c);
  if (tab === "rewards") drawRewards(c);
  if (tab === "sync") drawSync(c);
  if (tab === "builds") drawBuilds(c);
  if (tab === "settings") drawSettings(c);
}

let note = 0;
async function save(change) {
  const r = await window.api.save(change);
  $("state").textContent = r.ok ? "Сохранено" : `Не сохранилось: ${r.error}. Перенеси папку туда, где есть право записи`;
  clearTimeout(note);
  if (r.ok) note = setTimeout(() => { $("state").textContent = ""; }, 1500);
}
for (const id of ["hotkey", "wearKey", "viewKey", "haveKey", "listKey", "skill", "pobFile", "target"]) $(id).addEventListener("change", (e) => save({ [id]: e.target.value }));
$("talk").addEventListener("change", (e) => save({ plain: e.target.value === "plain" }));
$("spot").addEventListener("change", (e) => {
  // Пока своё место не выбрано, сохранять нечего: сначала показываем карточку, её надо поставить.
  if (e.target.value === "fixed" && !last.profile.pin) { moving = true; window.api.moveCard("start", { ...SAMPLE, wearKey: last.profile.wearKey, viewKey: last.profile.viewKey }); drawSpot(last); return; }
  if (moving) { moving = false; window.api.moveCard("cancel"); }
  save({ spot: e.target.value });
});
for (const id of ["full", "saveUnknown", "manual"]) $(id).addEventListener("change", (e) => save({ [id]: e.target.checked }));
for (const id of ["scale", "opacity", "zoom", "min", "risk"]) {
  // Пока тянут ползунок, меняем только образец, записываем в конце.
  $(id).addEventListener("input", (e) => { $(`${id}Out`).textContent = `${e.target.value}%`; if (["scale", "opacity"].includes(id)) drawSample({ ...last, profile: { ...last.profile, [id]: e.target.valueAsNumber } }); });
  $(id).addEventListener("change", (e) => save({ [id]: e.target.valueAsNumber }));
}
$("refresh").addEventListener("click", () => go("sync"));
$("who").addEventListener("change", (e) => { const file = e.target.value; e.target.blur(); picked = pickedId = null; tries.clear(); save({ pobFile: file }); });
$("addFile").addEventListener("click", () => addBuild({ file: $("newFile").value }));
$("openFile").addEventListener("click", () => addBuild({ open: true }));
$("addOwn").addEventListener("click", () => addBuild({}));
$("pick").addEventListener("click", () => window.api.folder());
$("pobApp").addEventListener("click", async () => told(await window.api.pobApp()));
$("clear").addEventListener("click", () => { pickedId = null; window.api.forget("all"); });
$("form").addEventListener("submit", (e) => {
  e.preventDefault();
  document.activeElement?.blur();
  save({ ...Object.fromEntries(Object.keys(FIELDS).map((id) => [id, $(`f-${id}`).valueAsNumber])), manual: !!last?.build });
});
window.api.onCharacter((c) => {
  steady.arrive(() => {
    // Персонаж только что подключился: сразу показываем вещи.
    if (last && !last.worn.length && c.worn.length && tab === "settings") tab = "hero";
    draw(c);
  });
});
window.api.character().then((c) => { draw(c); steady.reset(); });
