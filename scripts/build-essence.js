"use strict";
// Какое свойство какая сущность ставит на вещь: src/data/essences.json.
// Берём Essence.lua из Path of Building, сами свойства и русские имена из https://github.com/repoe-fork/poe2 (data).
// Запуск: node build-essence.js <PathOfBuilding-PoE2/src/Data/Essence.lua> <data>
const fs = require("fs"), path = require("path");
const [lua, data] = process.argv.slice(2), read = (p) => JSON.parse(fs.readFileSync(path.join(data, p), "utf8"));
const LINES = require("../src/data/lines.json").en, MODS = read("mods.json"), RU = read("Russian/base_items/StackableCurrency.json");
const SLOT = { Bow: "bow", Quiver: "quiver", Ring: "ring", Amulet: "amulet", Belt: "belt", "Body Armour": "body_armour", Helmet: "helmet", Gloves: "gloves", Boots: "boots" };
const NUM = /\+?\(?-?\d+(?:\.\d+)?(?:-+\d+(?:\.\d+)?)?\)?/g, mid = (t) => { const n = t.match(/\d+(?:\.\d+)?/g).map(Number); return Math.round(((n[0] + n.at(-1)) / 2) * 100) / 100; };
function parse(text) {
  const out = [];
  for (const raw of text.split("\n")) {
    const line = raw.replace(/\[(?:[^\]|]*\|)?([^\]]*)\]/g, "$1").replace(/\s+/g, " ").trim(), hit = LINES[line.replace(NUM, "#").toLowerCase()];
    if (!hit || hit[1] === -1) return null;
    out.push([hit[0], (line.match(NUM) || []).map(mid)]);
  }
  return out;
}
const out = {}, skipped = new Set();
for (const [, key, name, body] of fs.readFileSync(lua, "utf8").matchAll(/^\t\["([^"]+)"\] = \{ name = "([^"]+)".*?mods = \{(.*?)\}, \},$/gm)) {
  const ru = RU[key]?.name;
  // Из сущностей для волшебных вещей берём самые сильные, большие. Совершенные и три особые ставятся на редкие.
  const grade = /^Greater /.test(name) ? "magic" : /^Perfect |Hysteria|Delirium|Horror/.test(name) ? "rare" : null;
  if (!ru || !grade) continue;
  for (const [, place, id] of body.matchAll(/\["([^"]+)"\] = "([^"]+)"/g)) {
    const mod = MODS[id], list = SLOT[place] && mod?.text && ["prefix", "suffix"].includes(mod.generation_type) && parse(mod.text);
    if (!SLOT[place]) continue;
    if (!list) { skipped.add(`${name}: ${id}`); continue; }
    (out[SLOT[place]] ||= []).push([name, ru, grade, mod.generation_type, list]);
  }
}
fs.writeFileSync(path.join(__dirname, "..", "src", "data", "essences.json"), `${JSON.stringify(out).replace(/\],\["/g, '],\n["')}\n`);
console.log(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.length])), "не разобрано:", [...skipped].join("; "));
