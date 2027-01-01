"use strict";
const $ = (id) => document.getElementById(id);
const FIELDS = { level: "Уровень", str: "Сила", dex: "Ловкость", int: "Интеллект", fire: "Огонь, %", cold: "Холод, %", lightning: "Молния, %", chaos: "Хаос, %" };
const PLACES = { bow: "Лук", quiver: "Колчан", body_armour: "Нагрудник", helmet: "Шлем", gloves: "Перчатки", boots: "Сапоги", amulet: "Амулет", ring: "Кольцо", belt: "Пояс", jewel: "Самоцветы" };
// Ячейка -> [что лежит, место в файле PoB]
const CELLS = {
  bow: ["bow"], helmet: ["helmet"], amulet: ["amulet"], quiver: ["quiver"],
  r1: ["ring", "Ring 1"], body: ["body_armour"], r2: ["ring", "Ring 2"], r3: ["ring", "Ring 3"],
  gloves: ["gloves"], belt: ["belt"], boots: ["boots"], jewel: ["jewel"],
};
let last = null, picked = null, pickedId = null, settingsOpen = false, treeOpen = false;

for (const [id, name] of Object.entries(FIELDS)) {
  const input = el("input");
  input.id = `f-${id}`;
  input.type = "number";
  input.required = true;
  $("fields").append(el("label", "", name, input));
}

function drawDoll(c) {
  const focused = document.activeElement?.dataset?.place;
  $("doll").replaceChildren(...Object.entries(CELLS).map(([cell, [slot, place]]) => {
    const w = c.worn.find((x) => x.slot === slot && (!place || x.place === place));
    if (cell === "r3" && !w) return "";
    const mine = c.seen.filter((s) => s.slot === slot);
    const up = mine.some(puts);
    const live = w || mine.length;
    const b = el(live ? "button" : "div", `cell ${w ? `has ${w.grade}` : live ? "has unknown" : ""}`, null, icon(slot), w ? pips(w.grade) : el("span", "", PLACES[slot]));
    if (slot === "jewel" && w) b.append(el("span", "", `вставлено: ${c.worn.filter((x) => x.slot === slot).length}`));
    if (up) b.append(el("span", "up", slot === "jewel" ? "есть что вставить" : "есть лучше"));
    b.style.gridArea = cell;
    b.dataset.place = cell;
    if (live) {
      b.type = "button";
      b.title = w ? `${PLACES[slot]}: ${w.name}` : PLACES[slot];
      b.setAttribute("aria-label", `${PLACES[slot]}${w ? ` ${w.name}: ${w.label}` : ""}${up ? ", есть лучше" : ""}`);
      b.setAttribute("aria-pressed", String(!settingsOpen && cell === picked));
      b.addEventListener("click", () => { treeOpen = false; choose(cell); settingsOpen = false; draw(last); });
    }
    return b;
  }).filter(Boolean));
  if (focused) $("doll").querySelector(`[data-place=${focused}]`)?.focus();
}
const wornIn = (c, cell) => c.worn.find((w) => w.slot === CELLS[cell][0] && (!CELLS[cell][1] || w.place === CELLS[cell][1]));
const cellOf = (c, slot) => Object.keys(CELLS).find((k) => CELLS[k][0] === slot && wornIn(c, k)) || Object.keys(CELLS).find((k) => CELLS[k][0] === slot);
// В слоте сразу открываем то, что стоит надеть, а если такого нет, надетое.
function choose(cell, id) {
  picked = cell;
  pickedId = id ?? last?.seen.find((s) => s.slot === CELLS[cell][0] && puts(s))?.id ?? null;
}
function button(text, onClick) {
  const b = el("button", "btn", text);
  b.type = "button";
  b.addEventListener("click", onClick);
  return b;
}
// Подробно о том, как улучшить выбранную вещь. Ответ приходит отдельно и перерисовывает окно.
let hopes = {};
function hope(x) {
  if (!x.id) return [];
  const p = hopes[x.id];
  const box = el("div", `hope ${p?.tone || ""}`);
  box.hidden = !p;
  if (p) {
    box.append(el("b", "", p.label), el("span", "", p.steps.length ? "" : p.why));
    if (p.steps.length) box.append(el("ul", "", null, ...p.steps.map((s) => el("li", "", s.gives ? `${s.name}. ${s.gives[0].toUpperCase()}${s.gives.slice(1)}` : s.name, ...(s.note ? [el("small", "", s.note)] : [])))));
    if (p.best.length) box.append(el("small", "", `Лучшее, что может выпасть: ${p.best.map((b) => `${b.text} (${b.gives})`).join("; ")}. Что выпадет, случайно, шансы игра не раскрывает.`));
  }
  window.api.upgrade(x.id).then((next) => {
    if (JSON.stringify(next) === JSON.stringify(hopes[x.id] ?? null)) return;
    hopes[x.id] = next;
    draw(last);
  });
  return [box];
}
function drawItem(c) {
  $("item").hidden = settingsOpen || treeOpen || !picked;
  if (!picked) return;
  const slot = CELLS[picked][0], w = wornIn(c, picked), seen = c.seen.filter((s) => s.slot === slot);
  const cand = seen.find((s) => s.id === pickedId);
  // Самоцветов вставлено несколько, а ячейка одна: выбранный помним по гнезду.
  const gems = slot === "jewel" ? c.worn.filter((x) => x.slot === slot) : [];
  const open = cand || gems.find((x) => x.place === pickedId) || w || seen[0];
  const scroll = $("item").querySelector(".list")?.scrollTop || 0;
  const row = (x, mark, tone, why, onPick) => {
    const b = el("button", `row-item ${tone}`, null, el("span", "", x.name, el("small", "", why)), el("b", "", mark));
    b.type = "button";
    b.setAttribute("aria-pressed", String(x === open));
    b.addEventListener("click", () => { onPick(); draw(last); });
    return b;
  };
  const rows = seen.map((s) => [s.order, row(s, s.advice.label, s.advice.tone, s.advice.why, () => { pickedId = s.id; })]);
  // Надетые стоят между теми, что лучше, и остальными.
  const at = rows.filter(([o]) => o < 1).length;
  const worn = Object.keys(CELLS).filter((k) => CELLS[k][0] === slot && wornIn(c, k)).map((k) => [0, row(wornIn(c, k), "Надето", "worn", wornIn(c, k).label.toLowerCase(), () => { picked = k; pickedId = null; })]);
  if (gems.length) worn.splice(0, worn.length, ...gems.map((x) => [0, row(x, "Вставлен", "worn", "", () => { pickedId = x.place; })]));
  rows.splice(at, 0, ...worn);

  const extra = [];
  if (!cand && w && w === c.worn[0] && w.score != null && c.worn.length > 2) extra.push(el("span", "first", "Слабее всего, меняй в первую очередь"));
  // Оба кольца рядом: что будет, если снять каждое из них.
  for (const v of [open.compare, open.compare?.other]) {
    if (!v || !(v.exact || v.special?.length)) continue;
    if (open.compare.other) extra.push(el("div", "instead", `Вместо «${v.name}»`));
    if (v.where) extra.push(el("div", "instead", v.where));
    if (v.exact) extra.push(exactLine(v.exact));
    extra.push(...specialLine(v));
  }
  if (open.trust || open.exactNote) extra.push(el("small", "trust", open.trust || open.exactNote));
  const parts = [];
  if (seen.length) {
    const title = el("div", "title", null, el("h2", "", PLACES[slot]));
    // Для колец кнопка на каждую руку: сразу видно, какое ты снял.
    const hands = ["Ring 1", "Ring 2"].map((p) => c.worn.find((x) => x.place === p));
    const put = (place) => () => { pickedId = null; window.api.wear(open.id, place); };
    const two = slot === "ring" && hands.every(Boolean);
    if (open.id) title.append(...(two || (slot === "jewel" && (!open.compare?.place || open.compare.points)) ? [] : [button(slot === "jewel" ? "Вставил" : "Надел, это на мне", put(slot === "jewel" ? open.compare?.place : undefined))]), button("Убрать", () => { pickedId = null; window.api.forget(open.id); }));
    parts.push(title, el("div", "list", null, ...rows.map((r) => r[1])), ...(open.id && two ? [el("div", "hands", null, el("span", "", "Надел? Какое кольцо снял:"), ...hands.map((h) => button(h.name, put(h.place))))] : []), verdict(open, ...extra), ...hope(open), statList(open.stats));
  } else {
    parts.push(verdict(open, ...extra), el("div", "name", `${PLACES[slot]}, ${open.name}`), statList(open.stats),
      el("div", "foot", `Нажми ${c.profile.hotkey} на другой вещи в игре, и она появится здесь для сравнения.`));
  }
  if (!open.id && c.marked.includes(open.place)) {
    const other = { "Ring 1": "Ring 2", "Ring 2": "Ring 1" }[open.place];
    parts.push(el("div", "foot", null, button("Отменить отметку", () => window.api.unwear(open.place)),
      ...(other && c.worn.some((x) => x.place === other) ? [" ", button("Снял не это кольцо, а другое", () => window.api.switchRing(open.place))] : [])));
  }
  $("item").replaceChildren(...parts);
  const list = $("item").querySelector(".list");
  if (list) list.scrollTop = scroll;
}
// Дерево: сверху то, что даёт больше всего на одно очко, снизу взятое без заметной пользы.
const points = (n) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? "очко" : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? "очка" : "очков"}`;
function drawTree(c) {
  $("tree").hidden = !treeOpen;
  $("treeBtn").setAttribute("aria-pressed", String(treeOpen));
  if (!treeOpen) return;
  const say = (...text) => $("tree").replaceChildren(el("h2", "", "Дерево"), ...text.map((t) => el("p", "", t)));
  if (!c.exact.on) return say(c.exact.busy ? "Запускаю расчёт…" : "Дерево считает Path of Building. Нужен импортированный персонаж, и Path of Building должен лежать рядом с программой.");
  const t = c.tree;
  if (!t) { window.api.tree(); return say("Считаю таланты рядом с твоими, это несколько секунд…"); }
  if (t.error) return say("Дерево посчитать не вышло. Причина записана в log.txt рядом с программой.");
  const row = (x, n) => el("li", "", null, el("div", "talent", null, el("b", "", x.name), el("span", "", points(x.points))),
    ...(n ? [exactLine({ damage: x.damage, boss: x.boss, life: x.life }, true)] : []), ...(x.after ? [el("small", "", `Дальше по пути за «${x.after}», посчитано сверх него`)] : []), ...(x.when ? [el("small", "warn", x.when[0].toUpperCase() + x.when.slice(1))] : []),
    el("small", "", x.stats.join("; ")), ...(x.odd ? [el("small", "warn", "Часть свойств движок не понял, польза может быть больше")] : []));
  const weak = t.weak.length ? [el("h3", "", "Взято, но почти не помогает"), el("p", "", "Если снять, урон по обычному врагу, урон по боссу и живучесть изменятся меньше чем на полпроцента."), el("ul", "talents", null, ...t.weak.map((x) => row(x, false)))] : [el("p", "", "Бесполезных крупных талантов среди взятых не нашёл.")];
  $("tree").replaceChildren(el("h2", "", "Куда вложить очки"),
    ...(t.total ? [el("p", "", `Занято ${t.used} из ${t.total} очков${t.free ? `, свободно ${t.free}` : ""}. Всего считаю по уровню и всем наградам за задания.`)] : []),
    el("p", "", "Сверху самое выгодное на одно очко. Очки и прибавка посчитаны вместе с путём. Название можно вбить в поиск на дереве в игре."),
    ...(t.take.length ? [el("ol", "talents", null, ...t.take.map((x) => row(x, true)))] : [el("p", "", "Рядом нет талантов, которые заметно прибавят урон или живучесть.")]), ...weak,
    ...(t.unknown.length ? [el("p", "", `Не могу судить, они работают по условию или движок понял не всё: ${t.unknown.join(", ")}.`)] : []),
    el("p", "", `Дерево из файла от ${new Date(c.build.time).toLocaleString("ru", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}. Взял новые очки после этого, импортируй персонажа в Path of Building ещё раз. Смену правил и таланты восхождения не советую, их решай сам.`));
}
function draw(c) {
  const fresh = c.latest && last && c.latest !== last.latest && c.seen.find((s) => s.id === c.latest);
  last = c;
  const b = c.build, auto = b && !c.profile.manual;
  if (fresh) { choose(cellOf(c, fresh.slot), fresh.id); settingsOpen = treeOpen = false; }
  if (!picked || !(wornIn(c, picked) || c.seen.some((s) => s.slot === CELLS[picked][0]))) {
    const first = c.seen.find(puts) || c.worn[0] || c.seen[0];
    picked = null;
    if (first) choose(c.worn.includes(first) ? Object.keys(CELLS).find((k) => wornIn(c, k) === first) : cellOf(c, first.slot));
  }
  if (!picked) settingsOpen = true;

  $("name").textContent = b ? b.name : "Мой персонаж";
  const when = b && new Date(b.time).toLocaleString("ru", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  $("from").textContent = [auto && b.className, `${c.now.level} уровень`].filter(Boolean).join(", ");
  $("source").textContent = [
    c.fresh.text,
    b && (auto ? "" : `вещи из Path of Building от ${when}`), b?.setTitle && `комплект «${b.setTitle}»`,
    auto && (c.exact.on ? `урон считает Path of Building, ${c.exact.skill || "основное умение"}` : c.exact.busy ? "запускаю точный расчёт…" : c.exact.problem && "точный расчёт не запустился, работает быстрая оценка"),
    c.noGuide && "важность статов пока как на прокачке",
    c.marked.length && `отмечено в игре: ${c.marked.length}`].filter(Boolean).join(", ");
  $("source").className = c.fresh.old ? "old" : "";
  $("stages").replaceChildren(...(c.stages.length > 1 ? c.stages : []).map((s) => {
    const b = button(s.name, () => save({ stage: s.id }));
    b.setAttribute("aria-pressed", String(c.profile.stage === s.id));
    return b;
  }));
  $("toggle").hidden = !picked && !treeOpen;
  $("treeBtn").hidden = !b || c.profile.manual;
  if ($("treeBtn").hidden) treeOpen = false;
  $("toggle").textContent = settingsOpen || treeOpen ? "К вещам" : "Настройки";

  drawDoll(c);
  drawItem(c);
  drawTree(c);
  $("orbs").replaceChildren(...[["Огонь", "fire"], ["Холод", "cold"], ["Молния", "lightning"], ["Хаос", "chaos"]].map(([name, key]) => {
    const all = Math.round(c.now[key]), v = Math.min(75, all), fill = el("i");
    fill.style.height = `${Math.max(0, Math.min(100, (v / 75) * 100))}%`;
    return el("div", key, null, el("div", "orb", null, fill, icon(key)), el("b", "", `${v}%`, ...(all > v ? [el("span", "over", ` (${all}%)`)] : [])), el("small", "", v < 75 ? `${name}, ещё ${75 - v}` : `${name}, хватает`));
  }));
  const nums = [["Сила", c.now.str], ["Ловкость", c.now.dex], ["Интеллект", c.now.int]];
  if (auto) nums.unshift(["Здоровье", b.life], ["Мана", b.mana], ["Дух", b.spirit], ["Уклонение", c.evade == null ? null : `${Math.round(c.evade)}%`]);
  $("nums").replaceChildren(...nums.filter((n) => n[1] != null).map(([k, v]) => el("span", "", `${k} `, el("b", "", v))));

  $("settings").hidden = !settingsOpen || treeOpen;
  $("clear").hidden = !c.seen.length;
  $("clear").textContent = `Забыть просмотренные вещи (${c.seen.length})`;
  $("empty").hidden = !!b;
  $("why").textContent = c.foreignBuild ? `Билд «${c.foreignBuild}» не импортирован с персонажа. Если он твой, выбери его в списке ниже.` : c.emptyBuild ? `В билде «${c.emptyBuild}» нет вещей, поэтому я его не беру.` : "";
  for (const k of document.querySelectorAll(".key")) k.textContent = c.profile.wearKey;
  $("folder").textContent = c.folder;
  // Форму не трогаем, пока в ней печатают.
  if (!$("form").contains(document.activeElement)) for (const id of Object.keys(FIELDS)) $(`f-${id}`).value = c.profile[id];
  $("manual").checked = c.profile.manual;
  $("manual").parentElement.hidden = !b;
  $("form").hidden = !!b && !c.profile.manual;
  for (const id of ["hotkey", "wearKey", "viewKey"]) {
    $(id).replaceChildren(...c.hotkeys.map((k) => new Option(k, k)));
    $(id).value = c.profile[id];
  }
  $("brief").checked = c.profile.brief;
  $("focus").replaceChildren(...c.focuses.map((f) => new Option(f.name, f.id)));
  $("focus").value = c.profile.focus;
  // Выбранное умение оставляем в списке, даже если в этом билде его нет.
  const skills = [...new Set([...(c.exact.skills || []), c.profile.skill].filter(Boolean))];
  $("skill").replaceChildren(new Option(c.exact.skill && !c.profile.skill ? `Из билда: ${c.exact.skill}` : "Из билда", ""), ...skills.map((s) => new Option(s, s)));
  $("skill").value = c.profile.skill;
  $("saveUnknown").checked = c.profile.saveUnknown;
  $("pobFile").replaceChildren(new Option(c.builds.length ? "Свежий персонаж" : "Билдов пока нет", ""), ...c.builds.map((x) => new Option(x.name, x.file)));
  $("pobFile").value = c.builds.some((x) => x.file === c.profile.pobFile) ? c.profile.pobFile : "";
}

async function save(change) {
  const r = await window.api.save(change);
  $("state").textContent = r.ok ? "Сохранено" : `Не сохранилось: ${r.error}. Перенеси папку туда, где есть право записи`;
}
$("toggle").addEventListener("click", () => { if (treeOpen) treeOpen = settingsOpen = false; else settingsOpen = !settingsOpen; $("state").textContent = ""; draw(last); });
for (const id of ["hotkey", "wearKey", "viewKey", "focus", "skill"]) $(id).addEventListener("change", (e) => save({ [id]: e.target.value }));
$("treeBtn").addEventListener("click", () => { treeOpen = true; settingsOpen = false; draw(last); });
$("brief").addEventListener("change", (e) => save({ brief: e.target.checked }));
$("saveUnknown").addEventListener("change", (e) => save({ saveUnknown: e.target.checked }));
$("pobFile").addEventListener("change", (e) => save({ pobFile: e.target.value }));
$("manual").addEventListener("change", (e) => save({ manual: e.target.checked }));
$("pick").addEventListener("click", () => window.api.folder());
$("clear").addEventListener("click", () => { pickedId = null; window.api.forget("all"); });
$("form").addEventListener("submit", (e) => {
  e.preventDefault();
  document.activeElement?.blur();
  save({ ...Object.fromEntries(Object.keys(FIELDS).map((id) => [id, $(`f-${id}`).valueAsNumber])), manual: !!last?.build });
});
window.api.onCharacter((c) => {
  // Персонаж только что подключился: сразу показываем вещи.
  if (last && !last.worn.length && c.worn.length) settingsOpen = false;
  draw(c);
});
window.api.character().then(draw);
