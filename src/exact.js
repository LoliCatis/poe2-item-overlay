"use strict";
// Точный расчёт замены движком Path of Building, который уже стоит у игрока.
const fs = require("fs");
const path = require("path");
const { toEnglish } = require("./english");

const SKILL = "Lightning Arrow";
const PLACES = {
  bow: ["Weapon 1"], quiver: ["Weapon 2"], helmet: ["Helmet"], body_armour: ["Body Armour"], gloves: ["Gloves"],
  boots: ["Boots"], amulet: ["Amulet"], belt: ["Belt"], ring: ["Ring 1", "Ring 2"],
};

// Папка PoB для PoE 2: рядом с программой или в обычном месте установки.
function findEngine(folders) {
  for (const dir of folders) {
    for (const root of [dir, path.join(dir, "src")]) {
      if (!["Launch.lua", "Modules/CalcSetup.lua", "TreeData/1_0"].every((f) => fs.existsSync(path.join(root, f)))) continue;
      const library = [process.env.POB_LIBRARY || "", path.join(root, "lua51.dll"), path.join(root, "..", "runtime", "lua51.dll")].find((f) => fs.existsSync(f));
      if (library) return { root, library };
    }
  }
  return null;
}

// Очередь вопросов к процессу. Не ответил вовремя, значит считаем его сломанным и больше не ждём.
function client(spawn, log = () => {}) {
  let child = null, next = 1, dead = false;
  const waiting = new Map();
  const fail = (why) => {
    if (dead) return;
    dead = true;
    log({ engine: why });
    for (const w of waiting.values()) { clearTimeout(w.timer); w.resolve({ error: why }); }
    waiting.clear();
    try { child?.kill(); } catch { /* уже завершился */ }
  };
  const ask = (q, ms) => new Promise((resolve) => {
    if (dead) return resolve({ error: "движок остановлен" });
    if (!child) {
      child = spawn();
      child.on("message", (r) => {
        const w = waiting.get(r.id);
        if (!w) return;
        clearTimeout(w.timer);
        waiting.delete(r.id);
        w.resolve(r);
      });
      child.on("exit", (code) => fail(`движок закрылся, код ${code}`));
    }
    const id = next++;
    waiting.set(id, { resolve, timer: setTimeout(() => fail(`движок не ответил за ${ms / 1000} с`), ms) });
    (child.postMessage || child.send).call(child, { ...q, id });
  });
  return { ask, stop: () => fail("остановлен"), get dead() { return dead; } };
}

const pct = (a, b) => (b > 0 && Number.isFinite(a) ? (a / b - 1) * 100 : null);
// Сверяем вещь, собранную PoB, с числами из игры: не сошлась, значит и итогу верить нельзя.
function matches(item, own = {}) {
  return ["phys", "ele", "aps", "evasion", "armour", "es"].every((k) => {
    const game = item.props[k] || 0;
    return !game || Math.abs((own[k] || 0) - game) <= Math.max(k === "aps" ? 0.02 : 2, game * 0.03);
  });
}
// Чего после замены не хватит остальным вещам и умениям, хотя сейчас хватает.
function broken(o, base) {
  const out = [];
  for (const [key, name] of [["Str", "силы"], ["Dex", "ловкости"], ["Int", "интеллекта"]]) {
    const lack = (x) => Math.ceil((x[`Req${key}`] || 0) - (x[key] || 0));
    if (lack(o) > 0 && lack(base) <= 0) out.push(`${lack(o)} ${name}`);
  }
  if (o.SpiritUnreserved < 0 && !(base.SpiritUnreserved < 0)) out.push(`${Math.ceil(-o.SpiritUnreserved)} духа`);
  return out;
}
// Один вывод из двух чисел. Размен считаем выгодным, если выигрыш втрое больше потери.
function weigh({ damage, life, speed, broken: lost = [] }) {
  const d = damage ?? 0, l = life ?? 0;
  const up = Math.max(d, 0) + Math.max(l, 0), down = Math.max(-d, 0) + Math.max(-l, 0);
  if (lost.length) return "breaks";
  if (up < 1 && down < 1) return speed > 0 ? "better" : speed < 0 ? "worse" : "same";
  if (up >= down * 3) return speed < 0 ? "trade" : "better";
  if (down >= up * 3) return speed > 0 ? "trade" : "worse";
  return "trade";
}
function readSwap(item, source, r) {
  if (r.error) return { error: r.error };
  const missed = [...source.missed, ...(r.unknown || [])];
  const places = Object.entries(r.slots).map(([place, o]) => ({
    place, broken: broken(o, r.base),
    damage: pct(o.CombinedDPS, r.base.CombinedDPS),
    life: pct(o.TotalEHP, r.base.TotalEHP),
    speed: Math.round(((o.EffectiveMovementSpeedMod || 0) - (r.base.EffectiveMovementSpeedMod || 0)) * 100),
  }));
  return { places, missed, exact: matches(item, r.own) };
}

// Держит персонажа загруженным и по очереди считает все просмотренные вещи, свежие первыми.
function createExact({ spawn, log, changed }) {
  let c = null, key = "", engineKey = "", base = null, skill = "", problem = "", results = new Map(), running = false, job = null, items = [];
  async function run() {
    if (running) return;
    running = true;
    try {
      while (job || (base && items.some((s) => !results.has(s)))) {
        if (job) {
          const q = job;
          job = null; base = null; results = new Map();
          if (!q.started) {
            c = client(spawn, log);
            const r = await c.ask({ cmd: "start", ...q.engine }, 90000);
            if (r.error) { problem = r.error; log({ engine: r.error }); c.stop(); changed(); continue; }
          }
          const r = await c.ask({ cmd: "load", xml: q.xml, penalty: q.penalty, worn: q.worn, skill: SKILL }, 60000);
          if (job) continue;
          if (r.error) { problem = r.error; log({ engine: r.error }); } else { base = r.base; skill = r.skill || ""; problem = ""; log({ engine: "готов", skill, damage: Math.round(base.CombinedDPS || 0), life: base.Life, missed: r.unknown?.length || 0 }); }
          changed();
          continue;
        }
        const item = items.findLast((s) => !results.has(s));
        const source = toEnglish(item), now = results;
        const r = source ? await c.ask({ cmd: "swap", item: source, slots: PLACES[item.slot] }, 10000) : { error: "не знаю английского имени основы" };
        const got = readSwap(item, source, r);
        now.set(item, got);
        // По этим числам видно, почему вещь не сошлась. Текста вещи в журнале нет.
        if (got.error || !got.exact) log({ engine: "вещь не посчитана", slot: item.slot, error: got.error, game: item.props, pob: r.own });
        if (c.dead) { base = null; problem = r.error; }
        changed(item);
      }
    } finally { running = false; }
  }
  return {
    // engine: где PoB; q: { file, time, read, penalty, worn }; list: разобранные вещи
    update(engine, q, list) {
      items = list;
      const next = engine && q ? JSON.stringify([q.file, q.time, q.penalty, q.worn]) : "";
      const nextEngine = engine ? engine.root : "";
      if (!next) { key = ""; base = null; results = new Map(); return; }
      if (next !== key) {
        const started = c && !c.dead && nextEngine === engineKey;
        if (c && !started) c.stop();
        key = next; engineKey = nextEngine;
        let xml;
        try { xml = q.read(); } catch (e) { problem = String(e.message); return; }
        job = { engine, xml, penalty: q.penalty, worn: q.worn, started };
      }
      run();
    },
    get: (item) => results.get(item) || null,
    state: () => ({ ready: !!base, base, skill, problem, busy: !base && !problem && !!key }),
    stop: () => c?.stop(),
  };
}

module.exports = { createExact, weigh, findEngine, client, readSwap, matches, toEnglish, PLACES, SKILL };
