"use strict";
// Настоящий движок Path of Building: замена вещи на такую же ничего не меняет, а примерка даёт те же числа, что и надетая вещь.
// Запуск: REAL_POB=<папка Path of Building>, на Linux ещё POB_LIBRARY. Без них пропускаем.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { fork } = require("child_process");
const { pairs, MAIN, OFF, ONE } = require("../src/places");

const home = process.env.REAL_POB && path.resolve(process.env.REAL_POB), root = home && [path.join(home, "src"), home].find((d) => fs.existsSync(path.join(d, "Launch.lua")));
const library = root && [process.env.POB_LIBRARY || "", path.join(root, "lua51.dll"), path.join(home, "runtime", "lua51.dll")].find((f) => fs.existsSync(f));
const BASE = { sword1: "Shortsword", sword2: "Corroded Longsword", axe1: "Dull Hatchet", axe2: "Splitting Greataxe", mace1: "Wooden Club", mace2: "Felled Greatclub", spear: "Hardwood Spear", flail: "Splintered Flail", dagger: "Glass Shank", claw: "Crude Claw", quarterstaff: "Wrapped Quarterstaff", crossbow: "Makeshift Crossbow",
  talisman: "Changeling Talisman", bow: "Crude Bow", staff: "Ashen Staff", wand: "Withered Wand", sceptre: "Rattling Sceptre", quiver: "Broadhead Quiver", shield: "Splintered Tower Shield", focus: "Twig Focus" };
const NUMBERS = ["CombinedDPS", "TotalEHP", "Life", "EnergyShield", "Evasion", "Armour", "FireResistTotal", "Spirit"];
const item = (slot) => ({ head: ["Rarity: RARE", "Test Thing", BASE[slot], "Item Level: 70", "Implicits: 0"], mods: [["+30% to Fire Resistance"], ["+50 to maximum Life"]] });

test("любая пара в руках: такая же вещь даёт 0%, примерка совпадает с надетой", { skip: !library && "нет Path of Building" }, async () => {
  const child = fork(path.join(__dirname, "..", "src", "engine-worker.js"), [], { stdio: ["ignore", "ignore", "inherit", "ipc"] }), waits = new Map();
  let n = 0;
  child.on("message", (r) => { waits.get(r.id)?.(r); waits.delete(r.id); });
  child.on("exit", () => { for (const f of waits.values()) f({ error: "движок вышел" }); });
  const ask = async (q) => { const r = await new Promise((done) => { const id = ++n; waits.set(id, done); child.send({ ...q, id }); }); assert.equal(r.error, undefined, JSON.stringify(q).slice(0, 200)); return r; };
  const same = (a, b, what) => { for (const k of NUMBERS) assert.ok(Math.abs((a[k] || 0) - (b[k] || 0)) < 1e-6 * Math.max(1, Math.abs(b[k] || 0)), `${what}: ${k} ${a[k]} вместо ${b[k]}`); };
  try {
    await ask({ cmd: "start", root, library });
    const xml = fs.readFileSync(path.join(__dirname, "pob-sample.xml"), "utf8"), held = {};
    const wear = (main, off) => ask({ cmd: "load", xml, penalty: -50, skills: [], worn: { "Weapon 1": item(main), "Weapon 2": item(off) } });
    const swap = async (place, slot) => (await ask({ cmd: "swap", item: item(slot), slots: [place] })).slots[place];
    const list = MAIN.flatMap((m) => [...OFF, "sceptre", ...ONE].filter((o) => pairs(m, o)).filter((o) => (m === "sword1" || !ONE.includes(m) ? OFF.includes(o) || o === "sceptre" || o === m : o === "shield")).map((o) => [m, o]));
    assert.ok(list.some(([m, o]) => m === "sceptre" && o === "shield") && list.some(([m, o]) => m === "bow" && o === "quiver"));
    for (const [m, o] of list) {
      held[`${m}|${o}`] = (await wear(m, o)).base;
      same(await swap("Weapon 1", m), held[`${m}|${o}`], `${m} и ${o}, снова ${m}`);
      same(await swap("Weapon 2", o), held[`${m}|${o}`], `${m} и ${o}, снова ${o}`);
    }
    await wear("wand", "focus");
    same(await swap("Weapon 1", "sceptre"), held["sceptre|focus"], "жезл на скипетр, фокус остался");
    await wear("sceptre", "shield");
    const staff = await swap("Weapon 1", "staff");
    assert.ok(staff.FireResistTotal < held["sceptre|shield"].FireResistTotal, "посох снимает щит");
  } finally { child.kill(); }
});
