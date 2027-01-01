"use strict";
const $ = (id) => document.getElementById(id);
const FIELDS = ["level", "str", "dex", "int", "fire", "cold", "lightning", "chaos"];
function fill(p) {
  for (const f of FIELDS) $(f).value = p[f];
  $("hotkey").value = p.hotkey;
  $("key").textContent = p.hotkey;
}
window.api.profile().then(({ profile, hotkeys }) => {
  $("hotkey").append(...hotkeys.map((k) => new Option(k, k)));
  fill(profile);
});
$("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const p = { hotkey: $("hotkey").value };
  for (const f of FIELDS) p[f] = $(f).valueAsNumber;
  const r = await window.api.save(p);
  if (r.ok) fill(r.profile);
  $("state").textContent = r.ok ? "Сохранено" : `Не сохранилось: ${r.error}. Перенеси папку туда, где есть право записи`;
});
