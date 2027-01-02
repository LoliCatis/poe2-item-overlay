"use strict";
// Сколько свойств вещей из данных игры понимает окно и сколько из них доходит до расчёта Path of Building.
// Запуск: POB_LIBRARY=<LuaJIT> node scripts/coverage.js <mods.json> <папка src от Path of Building> [all]
const fs = require("fs"), path = require("path"), { fork } = require("child_process");
const { matchLine, takeMod } = require("../src/item"), { lines } = require("../src/english"), LINES = require("../src/data/lines.json");
const [, , modsPath, pob, all] = process.argv, { COMFORT, weightsFor } = require("../src/build"), { PLACES } = require("../src/places");
const KNOWN_RU = new Set(Object.values(LINES.ru).map((x) => x[0]));
const ON = /^(ring|amulet|belt|quiver|helmet|gloves|boots|body_armour|shield|focus|wand|staff|sceptre|bow|crossbow|mace|sword|axe|spear|flail|dagger|claw|warstaff|talisman|weapon|armour|one_hand_weapon|two_hand_weapon|ranged|buckler|targe|(str|dex|int|str_dex|str_int|dex_int|str_dex_int)_(armour|shield)|strjewel|dexjewel|intjewel|jewel)$/;
const plain = (t) => t.replace(/\[(?:[^\]|]*\|)?([^\]]*)\]/g, "$1");
const roll = (t) => plain(t).replace(/([+-]?)\((-?[\d.]+)-+(-?[\d.]+)\)/g, (_, s, a, b) => { const v = (+a + +b) / 2, d = /\./.test(a + b) ? 2 : 0; return `${s}${d ? Math.round(v * 100) / 100 : Math.round(v)}`; });
// Что на какой вид вещи выпадает: у свойства берём первый подходящий признак, как сама игра.
const one = ["one_hand_weapon", "weapon"], two = ["two_hand_weapon", "weapon"], STAT = ["str_armour", "dex_armour", "int_armour", "str_dex_armour", "str_int_armour", "dex_int_armour", "str_dex_int_armour"];
const KINDS = { sword1: ["sword", ...one], sword2: ["sword", ...two], axe1: ["axe", ...one], axe2: ["axe", ...two], mace1: ["mace", ...one], mace2: ["mace", ...two], spear: ["spear", ...one], flail: ["flail", ...one], dagger: ["dagger", ...one], claw: ["claw", ...one],
  quarterstaff: ["warstaff", ...two], talisman: ["talisman", ...two], crossbow: ["crossbow", "ranged", ...two], bow: ["bow", "ranged", ...two], wand: ["wand", "one_hand_weapon"], sceptre: ["sceptre", "one_hand_weapon"], staff: ["staff", "two_hand_weapon"], quiver: ["quiver"], focus: ["focus", "int_armour", "armour"],
  shield: ["shield", "str_shield", "str_dex_shield", "str_int_shield", ...STAT, "armour"], helmet: ["helmet", ...STAT, "armour"], body_armour: ["body_armour", ...STAT, "armour"], gloves: ["gloves", ...STAT, "armour"], boots: ["boots", ...STAT, "armour"], amulet: ["amulet"], ring: ["ring"], belt: ["belt"] };
// Виды, которые окно разбирало до 0.44.0: от них считаем, что стало.
const BEFORE = ["bow", "quiver", "helmet", "body_armour", "gloves", "boots", "amulet", "ring", "belt"];
const pairs = Object.fromEntries(Object.keys(KINDS).map((k) => [k, new Set()])), marks = new Map(), strange = new Set();
const groups = { "обычные свойства": new Set(), "осквернённые и за осколки": new Set(), "сущности": new Set(), "основы": new Set(), "уникальные вещи": new Set() };
for (const m of Object.values(JSON.parse(fs.readFileSync(modsPath, "utf8")))) {
  if (!m.text) continue;
  const spawns = m.spawn_weights.some((w) => w.weight > 0 && ON.test(w.tag)), text = roll(m.text);
  if (m.domain === "item" && ["prefix", "suffix"].includes(m.generation_type) && !m.is_essence_only) for (const [kind, tags] of Object.entries(KINDS)) if (m.spawn_weights.some((w) => w.weight > 0 && tags.includes(w.tag))) pairs[kind].add(text);
  if (m.is_essence_only && ["item"].includes(m.domain) && ["prefix", "suffix"].includes(m.generation_type)) groups["сущности"].add(text);
  else if (["item", "misc"].includes(m.domain) && ["prefix", "suffix"].includes(m.generation_type) && spawns) groups["обычные свойства"].add(text);
  else if ((m.domain === "desecrated" && m.generation_type !== "unique" || m.generation_type === "corrupted" && ["item", "misc"].includes(m.domain)) && spawns) groups["осквернённые и за осколки"].add(text);
}
for (const f of fs.readdirSync(path.join(pob, "Data/Bases"))) if (!/fishing|incursion|flask/.test(f)) for (const m of fs.readFileSync(path.join(pob, "Data/Bases", f), "utf8").matchAll(/\n\timplicit = "([^"]+)"/g)) for (const l of m[1].split("\\n")) groups["основы"].add(roll(l));
for (const f of fs.readdirSync(path.join(pob, "Data/Uniques"))) if (/\.lua$/.test(f) && !/flask/.test(f)) for (const m of fs.readFileSync(path.join(pob, "Data/Uniques", f), "utf8").matchAll(/\[\[([\s\S]*?)\]\]/g)) {
  const rows = m[1].trim().split("\n").slice(2), last = { variant: (m[1].match(/^Variant: /gm) || []).length, version: (m[1].match(/^Version: /gm) || []).length };
  for (const l of rows) {
    if (/^(Variant|Version|League|Source|Requires|Implicits|Sockets|Selected|Has Alt|LevelReq|Limited|Radius|Rune|Quality|Upgrade|Unreleased|Item Level|Talisman|Charm|Spirit|Level|Corrupted|Mirrored)\b.*(:|^Requires|$)/.test(l) && /^(\w+ ?\w*): |^Requires|^Corrupted$|^Mirrored$/.test(l)) continue;
    if (["variant", "version"].some((k) => { const v = l.match(new RegExp(`\\{${k}:([\\d,]+)\\}`)); return v && last[k] && (k === "version" || /^Variant: Pre /m.test(m[1])) && !v[1].split(",").includes(String(last[k])); })) continue; // прежний вид вещи
    const t = roll(l.replace(/\{[^}]*\}/g, "").trim());
    if (t) groups["уникальные вещи"].add(t);
  }
}
const child = fork(path.join(__dirname, "../src/engine-worker.js")), ask = (q) => new Promise((ok) => { child.once("message", ok); child.send({ ...q, id: 1 }); });
(async () => {
  const r = await ask({ cmd: "start", root: path.resolve(pob), library: process.env.POB_LIBRARY });
  if (r.error) throw new Error(r.error);
  const sum = { n: 0, seen: 0, ru: 0, calc: 0 }, lost = [];
  for (const [name, set] of Object.entries(groups)) {
    const rows = [...set].map((text) => {
      const part = text.split("\n"), hits = [];
      for (let i = 0; i < part.length; i++) { const { hit, used } = takeMod(part, i); hits.push(hit); i += used - 1; }
      return { text, part, hits, seen: hits.every(Boolean), ru: hits.every((h) => h && KNOWN_RU.has(h.ref)) };
    });
    const list = rows.flatMap((x, i) => x.part.map((l) => ({ i, l: [l] }))), via = rows.flatMap((x, i) => x.hits.filter(Boolean).map((h) => ({ i, l: lines(h) })));
    const pobs = (await ask({ cmd: "parse", list: list.map((x) => x.l) })).list, ours = (await ask({ cmd: "parse", list: via.map((x) => x.l) })).list;
    rows.forEach((x) => { x.pob = true; x.ours = x.seen; });
    list.forEach((x, k) => { if (!pobs[k]) rows[x.i].pob = false; });
    via.forEach((x, k) => { if (!ours[k]) rows[x.i].ours = false; });
    const shown = new Set([...COMFORT.flatMap((c) => c.refs), ...Object.keys(PLACES).flatMap((slot) => Object.keys(weightsFor(slot, { target: "me", focus: "even", fire: 75, cold: 75, lightning: 75, chaos: 75 })))].filter((ref) => !/maximum Life$|Strength|Dexterity|Intelligence|Attributes|Resistance|Attack Speed|Arrows|additional Projectile|to Level of/.test(ref)));
    for (const x of rows) {
      if (!x.seen) { strange.add(x.text); continue; }
      for (const h of x.hits) { const now = shown.has(h.ref) ? "approx" : x.ours ? "exact" : "none", was = marks.get(h.ref), worse = ["none", "approx", "exact"]; marks.set(h.ref, was && worse.indexOf(was) < worse.indexOf(now) ? was : now); }
    }
    if (name === "обычные свойства") for (const x of rows) for (const set of Object.values(pairs)) if (x.ours && set.delete(x.text)) set.add(x);
    const c = { n: rows.length, seen: rows.filter((x) => x.seen).length, ru: rows.filter((x) => x.ru).length, calc: rows.filter((x) => x.ours).length, pob: rows.filter((x) => x.pob).length, gap: rows.filter((x) => x.pob && !x.ours).length };
    console.log(name, JSON.stringify(c));
    for (const k of Object.keys(sum)) sum[k] += c[k];
    lost.push(...rows.filter((x) => !x.ru || !x.ours).map((x) => `${name.slice(0, 5)} ${x.seen ? "" : "НЕ УЗНАН "}${x.ru ? "" : "НЕТ РУССКОГО "}${x.ours ? "" : x.pob ? "ТЕРЯЕМ МЫ " : "не знает PoB "}| ${x.text.replace(/\n/g, " / ")}`));
  }
  console.log("всего", sum, `узнаём ${Math.round(sum.ru / sum.n * 1000) / 10}%, в расчёте ${Math.round(sum.calc / sum.n * 1000) / 10}%`);
  const count = (kinds) => kinds.reduce((a, k) => { for (const x of pairs[k]) { a.n++; if (typeof x === "object") a.ok++; } return a; }, { n: 0, ok: 0 }), now = count(Object.keys(KINDS)), was = count(BEFORE), share = (n) => `${Math.round(n / now.n * 1000) / 10}%`;
  console.log(`по видам вещей: считали ${share(was.ok)}, считаем ${share(now.ok)} (${was.ok} и ${now.ok} из ${now.n})`);
  // Метки для строителя билдов: exact свойство целиком в расчёте, approx в урон и живучесть не входит, вес даём сами, none не умеем.
  const tally = {}, stats = Object.fromEntries([...marks].sort((a, b) => (a[0] < b[0] ? -1 : 1)));
  for (const v of Object.values(stats)) tally[v] = (tally[v] || 0) + 1;
  console.log("метки", tally, "не узнали строк:", strange.size);
  if (all === "save") fs.writeFileSync(path.join(__dirname, "../src/data/known.json"), `${JSON.stringify({ stats, unknown: [...strange].sort() }, null, 0).replace(/","/g, '",\n"')}\n`);
  else if (all) console.log(lost.join("\n"));
  child.kill();
})();
