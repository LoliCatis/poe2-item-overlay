"use strict";
const $ = (id) => document.getElementById(id);
const FIELDS = { level: "Уровень", str: "Сила", dex: "Ловкость", int: "Интеллект", fire: "Огонь, %", cold: "Холод, %", lightning: "Молния, %", chaos: "Хаос, %" };
const PLACES = { bow: "Лук", quiver: "Колчан", body_armour: "Нагрудник", helmet: "Шлем", gloves: "Перчатки", boots: "Сапоги", amulet: "Амулет", ring: "Кольцо", belt: "Пояс" };
function el(tag, cls, text, ...kids) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  e.append(...kids);
  return e;
}
let last = null;

for (const [id, name] of Object.entries(FIELDS)) {
  const input = el("input");
  input.id = id === "level" ? "f-level" : `f-${id}`;
  input.type = "number";
  input.required = true;
  $("fields").append(el("label", "", name, input));
}

function draw(c) {
  const open = new Set([...document.querySelectorAll("details.item[open]")].map((d) => d.dataset.place));
  const b = c.build, auto = b && !c.profile.manual;
  $("name").textContent = b ? b.name : "Мой персонаж";
  $("level").textContent = c.now.level;
  $("from").textContent = !b ? `В игре наведи курсор на вещь и нажми ${c.profile.hotkey}`
    : `${b.className}. Данные из Path of Building от ${new Date(b.time).toLocaleString("ru", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}. Клавиша в игре: ${c.profile.hotkey}`;
  $("empty").hidden = !!b;
  $("folder").textContent = c.folder;

  const nums = [["Сила", c.now.str], ["Ловкость", c.now.dex], ["Интеллект", c.now.int]];
  if (auto) nums.unshift(["Здоровье", b.life], ["Мана", b.mana], ["Дух", b.spirit], ["Уклонение", b.evade == null ? null : `${b.evade}%`]);
  $("nums").replaceChildren(...nums.filter((n) => n[1] != null).map(([k, v]) => el("div", "", null, el("dt", "", k), el("dd", "", v))));

  $("res").replaceChildren(...[["Огонь", "fire"], ["Холод", "cold"], ["Молния", "lightning"], ["Хаос", "chaos"]].map(([name, key]) => {
    const v = c.now[key], left = 75 - v;
    const grade = left <= 0 ? "top" : left <= 15 ? "good" : left <= 35 ? "mid" : "trash";
    const fill = el("i");
    fill.style.width = `${Math.max(0, Math.min(100, (v / 75) * 100))}%`;
    return el("div", `res ${grade}`, null, el("span", "", name), el("div", "bar", null, fill), el("b", "", left > 0 ? `${v}%, до 75: ${left}` : `${v}%`));
  }));

  $("gear").hidden = !c.worn.length;
  if (c.worn.length) {
    $("weak").textContent = `Слабое место: ${(PLACES[c.worn[0].slot] || c.worn[0].place).toLowerCase()}`;
    $("items").replaceChildren(...c.worn.map((w) => {
      const sum = el("summary", "", null, el("span", "", PLACES[w.slot] || w.place), el("span", "", w.name), el("em", "", w.score == null ? w.label : `${w.score} из 100`));
      const d = el("details", `item ${w.grade}`, null, sum,
        el("ul", "", null, ...w.stats.map((s) => el("li", s.grade, null, el("span", "", s.text), el("em", "", s.label)))));
      d.dataset.place = w.place;
      d.open = open.has(w.place);
      return d;
    }));
  }

  // Форму не трогаем, пока в ней печатают.
  if (!$("form").contains(document.activeElement)) for (const id of Object.keys(FIELDS)) $(`f-${id}`).value = c.profile[id];
  $("manual").checked = c.profile.manual;
  $("manual").parentElement.hidden = !b;
  $("form").hidden = !!b && !c.profile.manual;
  $("hotkey").replaceChildren(...c.hotkeys.map((k) => new Option(k, k)));
  $("hotkey").value = c.profile.hotkey;
  $("pobFile").replaceChildren(new Option(c.builds.length ? "Автоматически" : "Билдов пока нет", ""), ...c.builds.map((x) => new Option(x.name, x.file)));
  $("pobFile").value = c.builds.some((x) => x.file === c.profile.pobFile) ? c.profile.pobFile : "";
  last = c;
}

async function save(change) {
  const r = await window.api.save(change);
  $("state").textContent = r.ok ? "Сохранено" : `Не сохранилось: ${r.error}. Перенеси папку туда, где есть право записи`;
}
$("hotkey").addEventListener("change", (e) => save({ hotkey: e.target.value }));
$("pobFile").addEventListener("change", (e) => save({ pobFile: e.target.value }));
$("manual").addEventListener("change", (e) => save({ manual: e.target.checked }));
$("pick").addEventListener("click", () => window.api.folder());
$("form").addEventListener("submit", (e) => {
  e.preventDefault();
  document.activeElement?.blur();
  save({ ...Object.fromEntries(Object.keys(FIELDS).map((id) => [id, $(`f-${id}`).valueAsNumber])), manual: !!last?.build });
});
window.api.onCharacter(draw);
window.api.character().then(draw);
