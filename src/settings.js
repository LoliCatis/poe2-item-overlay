"use strict";
const $ = (id) => document.getElementById(id);
const FIELDS = { level: "Уровень", str: "Сила", dex: "Ловкость", int: "Интеллект", fire: "Огонь, %", cold: "Холод, %", lightning: "Молния, %", chaos: "Хаос, %" };
const PLACES = { bow: "Лук", quiver: "Колчан", body_armour: "Нагрудник", helmet: "Шлем", gloves: "Перчатки", boots: "Сапоги", amulet: "Амулет", ring: "Кольцо", belt: "Пояс" };
// Ячейка -> [что лежит, место в файле PoB]
const CELLS = {
  bow: ["bow"], helmet: ["helmet"], amulet: ["amulet"], quiver: ["quiver"],
  r1: ["ring", "Ring 1"], body: ["body_armour"], r2: ["ring", "Ring 2"], r3: ["ring", "Ring 3"],
  gloves: ["gloves"], belt: ["belt"], boots: ["boots"],
};
let last = null, picked = null, settingsOpen = false;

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
    const b = el(w ? "button" : "div", `cell ${w ? `has ${w.grade}` : ""}`, null, icon(slot), w ? pips(w.grade) : el("span", "", PLACES[slot]));
    b.style.gridArea = cell;
    b.dataset.place = cell;
    if (w) {
      b.type = "button";
      b.title = `${PLACES[slot]}: ${w.name}`;
      b.setAttribute("aria-label", `${PLACES[slot]} ${w.name}: ${w.label}`);
      b.setAttribute("aria-pressed", String(!settingsOpen && w.place === picked));
      b.addEventListener("click", () => { picked = w.place; settingsOpen = false; draw(last); });
    }
    return b;
  }).filter(Boolean));
  if (focused) $("doll").querySelector(`[data-place=${focused}]`)?.focus();
}
function drawItem(c) {
  const w = c.worn.find((x) => x.place === picked);
  $("item").hidden = settingsOpen || !w;
  if (!w) return;
  const first = w === c.worn[0] && w.score != null;
  $("item").replaceChildren(
    verdict(w, ...(first ? [el("span", "first", "Слабее всего, меняй в первую очередь")] : [])),
    el("div", "name", `${PLACES[w.slot]}, ${w.name}`), statList(w.stats));
}
function draw(c) {
  last = c;
  const b = c.build, auto = b && !c.profile.manual;
  if (!c.worn.some((w) => w.place === picked)) picked = c.worn[0]?.place ?? null;
  if (!picked) settingsOpen = true;

  $("name").textContent = b ? b.name : "Мой персонаж";
  $("from").textContent = [auto && b.className, `${c.now.level} уровень`,
    b && `обновлён ${new Date(b.time).toLocaleString("ru", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}`].filter(Boolean).join(", ");
  $("toggle").hidden = !picked;
  $("toggle").textContent = settingsOpen ? "К вещам" : "Настройки";

  drawDoll(c);
  drawItem(c);
  $("orbs").replaceChildren(...[["Огонь", "fire"], ["Холод", "cold"], ["Молния", "lightning"], ["Хаос", "chaos"]].map(([name, key]) => {
    const v = c.now[key], fill = el("i");
    fill.style.height = `${Math.max(0, Math.min(100, (v / 75) * 100))}%`;
    return el("div", key, null, el("div", "orb", null, fill, icon(key)), el("b", "", `${v}%`), el("small", "", v < 75 ? `${name}, ещё ${75 - v}` : `${name}, хватает`));
  }));
  const nums = [["Сила", c.now.str], ["Ловкость", c.now.dex], ["Интеллект", c.now.int]];
  if (auto) nums.unshift(["Здоровье", b.life], ["Мана", b.mana], ["Дух", b.spirit], ["Уклонение", b.evade == null ? null : `${b.evade}%`]);
  $("nums").replaceChildren(...nums.filter((n) => n[1] != null).map(([k, v]) => el("span", "", `${k} `, el("b", "", v))));

  $("settings").hidden = !settingsOpen;
  $("empty").hidden = !!b;
  $("folder").textContent = c.folder;
  // Форму не трогаем, пока в ней печатают.
  if (!$("form").contains(document.activeElement)) for (const id of Object.keys(FIELDS)) $(`f-${id}`).value = c.profile[id];
  $("manual").checked = c.profile.manual;
  $("manual").parentElement.hidden = !b;
  $("form").hidden = !!b && !c.profile.manual;
  $("hotkey").replaceChildren(...c.hotkeys.map((k) => new Option(k, k)));
  $("hotkey").value = c.profile.hotkey;
  $("pobFile").replaceChildren(new Option(c.builds.length ? "Автоматически" : "Билдов пока нет", ""), ...c.builds.map((x) => new Option(x.name, x.file)));
  $("pobFile").value = c.builds.some((x) => x.file === c.profile.pobFile) ? c.profile.pobFile : "";
}

async function save(change) {
  const r = await window.api.save(change);
  $("state").textContent = r.ok ? "Сохранено" : `Не сохранилось: ${r.error}. Перенеси папку туда, где есть право записи`;
}
$("toggle").addEventListener("click", () => { settingsOpen = !settingsOpen; $("state").textContent = ""; draw(last); });
$("hotkey").addEventListener("change", (e) => save({ hotkey: e.target.value }));
$("pobFile").addEventListener("change", (e) => save({ pobFile: e.target.value }));
$("manual").addEventListener("change", (e) => save({ manual: e.target.checked }));
$("pick").addEventListener("click", () => window.api.folder());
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
