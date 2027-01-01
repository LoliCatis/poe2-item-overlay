"use strict";
// Точный расчёт замены движком Path of Building, который уже стоит у игрока.
const fs = require("fs");
const path = require("path");
const { toEnglish } = require("./english");

const { FOCUS } = require("./build");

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
function missingQuality(item, own = {}) {
  const key = ["phys", "evasion", "armour", "es"].find((k) => item.props[k] && own[k]);
  const q = key && !item.props.quality ? Math.round((item.props[key] / own[key] - 1) * 100) : 0;
  return q > 0 && q <= 30 ? q : 0;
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
// Что важнее игроку, стоит вдвое дороже. Сам порог не трогаем: он решает, когда спросить человека.
const gain = (e, focus = "even") => (e.damage || 0) * FOCUS[focus].damage + (e.life || 0) * FOCUS[focus].life;
// min: прибавка меньше этого процента не стоит смены вещи.
function weigh(e, focus = "even", min = 1) {
  const kind = weighAll(e, focus), up = Math.max(e.damage || 0, e.life || 0), down = Math.max(-e.damage || 0, -e.life || 0);
  if (e.broken?.length || e.speed || up >= min || kind === "same") return kind;
  return down < min ? "same" : "worse";
}
// Урон считаем дважды: со всеми эффектами и обычным выстрелом. Если выводы разные, прямо говорим об этом и решает игрок.
function weighBoth(e, focus = "even", min = 1) {
  const all = weigh(e, focus, min), hit = e.hit == null ? all : weigh({ ...e, damage: e.hit }, focus, min);
  if (all === hit) return { kind: all, split: "" };
  const digits = Math.round(e.damage) === Math.round(e.hit) ? 1 : 0, show = (n) => { const v = Math.abs(n).toFixed(digits).replace(".", ","); return Number(v.replace(",", ".")) ? `${n > 0 ? "+" : "−"}${v}%` : "так же"; };
  const split = `обычным выстрелом урон ${show(e.hit)}, со всеми эффектами ${show(e.damage)}${Math.abs(e.life) >= 1 ? `, живучесть ${e.life > 0 ? "+" : "−"}${Math.abs(Math.round(e.life))}%` : ""}`;
  return { kind: [all, hit].every((k) => k === "same" || k === "worse") ? "same" : "trade", split };
}
function weighAll(e, focus) {
  const { speed, broken: lost = [] } = e;
  const d = (e.damage ?? 0) * FOCUS[focus].damage, l = (e.life ?? 0) * FOCUS[focus].life;
  const up = Math.max(d, 0) + Math.max(l, 0), down = Math.max(-d, 0) + Math.max(-l, 0);
  if (lost.length) return "breaks";
  if (up < 1 && down < 1) return speed > 0 ? "better" : speed < 0 ? "worse" : "same";
  if (up >= down * 3) return speed < 0 ? "trade" : "better";
  if (down >= up * 3) return speed > 0 ? "trade" : "worse";
  return "trade";
}
// Мана при непрерывной стрельбе. Фляги и мана с убийств не считаются, время до нуля выходит с запасом.
function mana(o) {
  if (!(o.ManaPerSecondCost > 0)) return null;
  const net = (o.ManaRegenRecovery || 0) + (o.ManaLeechGainRate || 0) - o.ManaPerSecondCost;
  return { net: Math.round(net * 10) / 10, seconds: net < 0 ? Math.round((o.ManaUnreserved ?? o.Mana ?? 0) / -net) : null };
}
const numbers = (o) => ({ damage: o.CombinedDPS, boss: o.BossDPS, hit: o.HitDPS, hitBoss: o.HitBossDPS, endure: o.TotalEHP, life: o.Life, pool: o.Mana, full: { fire: o.FireResistTotal, cold: o.ColdResistTotal, lightning: o.LightningResistTotal }, cap: { fire: o.FireResistMax ?? 75, cold: o.ColdResistMax ?? 75, lightning: o.LightningResistMax ?? 75 }, spirit: o.Spirit, evade: o.EvadeChance, rate: o.Speed, arrows: o.ProjectileCount, charms: o.CharmLimit, run: o.EffectiveMovementSpeedMod == null ? null : Math.round((o.EffectiveMovementSpeedMod - 1) * 100), mana: mana(o), str: o.Str, dex: o.Dex, int: o.Int, fire: o.FireResist, cold: o.ColdResist, lightning: o.LightningResist, chaos: o.ChaosResist });
// О чём предупредить даже на короткой карточке.
function warnings(was, now) {
  const out = [], boss = pct(now.boss, was.boss), usual = pct(now.damage, was.damage);
  if (boss != null && boss <= -1 && usual > -1) out.push(`По боссу урон меньше на ${Math.round(-boss)}%`);
  if (now.mana?.seconds != null && now.mana.seconds < 60 && (was.mana?.seconds == null || now.mana.seconds < was.mana.seconds * 0.9)) {
    out.push(`При стрельбе без фляг мана кончится за ${now.mana.seconds} с${was.mana?.seconds ? `, сейчас за ${was.mana.seconds} с` : ""}`);
  }
  return out;
}
// Русские строки, которых нет в словаре, узнаём по словам сами: движку их не показать.
const FOREIGN = { minion: /приспешник/i, "sand disk": /песчан\S* диск/i, banner: /знам[её]н/i, offering: /подношени/i };
const foreign = (line, absent) => !/умение:|срабатыв|созда[ёею]|не нанос|действу\S+ (и )?на вас/i.test(line) && absent.some((word) => FOREIGN[word]?.test(line) || line.toLowerCase().includes(word));
function readSwap(item, source, r, absent = []) {
  if (r.error) return { error: r.error };
  // Непонятое свойство для того, чего у персонажа нет, расчёту не мешает: показываем его отдельно.
  const list = (x) => (Array.isArray(x) ? x : []), strange = list(source.missed), idle = [...strange.filter((l) => foreign(l, absent)), ...list(r.idle)];
  const missed = [...strange.filter((l) => !idle.includes(l)), ...list(r.unknown)];
  const places = Object.entries(Array.isArray(r.slots) ? {} : r.slots).map(([place, o]) => ({
    place, broken: broken(o, r.base), ...(r.sockets ? { socket: r.sockets[place] } : {}),
    damage: pct(o.CombinedDPS, r.base.CombinedDPS), hit: pct(o.HitDPS, r.base.HitDPS),
    life: pct(o.TotalEHP, r.base.TotalEHP),
    was: numbers(r.base), now: numbers(o), warn: warnings(numbers(r.base), numbers(o)),
    speed: Math.round(((o.EffectiveMovementSpeedMod || 0) - (r.base.EffectiveMovementSpeedMod || 0)) * 100),
  }));
  return { places, missed, idle, exact: matches(item, r.own) };
}
function swapped(o, base) {
  return { damage: pct(o.CombinedDPS, base.CombinedDPS), hit: pct(o.HitDPS, base.HitDPS), life: pct(o.TotalEHP, base.TotalEHP), broken: broken(o, base), was: numbers(base), now: numbers(o), warn: warnings(numbers(base), numbers(o)),
    speed: Math.round(((o.EffectiveMovementSpeedMod || 0) - (base.EffectiveMovementSpeedMod || 0)) * 100) };
}

// Таланты из дерева: что даёт каждый вместе с путём до него и что потеряешь, если снять.
function talent(t, o, base) {
  return { ...t, damage: pct(o.CombinedDPS, base.CombinedDPS), boss: pct(o.BossDPS, base.BossDPS), hit: pct(o.HitDPS, base.HitDPS), hitBoss: pct(o.HitBossDPS, base.HitBossDPS), life: pct(o.TotalEHP, base.TotalEHP), broken: broken(o, base), speed: 0,
    other: ["ManaRegenRecovery", "Mana", "SpiritUnreserved", "EffectiveMovementSpeedMod", "ManaPerSecondCost"].some((k) => Math.abs((o[k] || 0) - (base[k] || 0)) > Math.abs(base[k] || 0) * 0.01) };
}

// Чего движок не понял на надетом, по местам. Бонусы «Bonded» работают только у шамана, и движок это знает,
// а требования, свет и редкость на урон и живучесть не влияют.
const MINOR = /^Bonded:|Light Radius|Attribute Requirements|Rarity of Items|Experience/i;
const GEAR = new Set(Object.values(PLACES).flat());
const missedOn = (unknown) => Object.fromEntries(Object.entries(unknown || {}).filter(([place]) => GEAR.has(place) || place.startsWith("Jewel ")).map(([place, list]) => [place, (Array.isArray(list) ? list : []).filter((l) => !MINOR.test(l))]).filter((x) => x[1].length));
const RETRY = 3000;

// Держит персонажа загруженным и по очереди считает все просмотренные вещи, свежие первыми.
// first: вещь и место, на которые сейчас смотрят, их считаем раньше остальных.
function createExact({ spawn, log, changed, first = () => ({}) }) {
  let c = null, key = "", engineKey = "", base = null, detail = null, skill = "", skills = [], used = null, wornMissed = {}, repeats = true, absent = [], problem = "", results = new Map(), running = false, job = null, items = [], tree = null, treeWanted = false, upgrades = new Map(), wanted = null, room = null, roomKey = "", roomWanted = null, sets = null, setsKey = "", setsWanted = null, setsKnown = new Map(), gems = null, gemsWanted = false, quests = [], fits = new Map(), runes = null, runesKey = "", tried = new Map();
  let again = null;
  function forget() {
    key = ""; job = null; base = null; problem = ""; results = new Map(); upgrades = new Map(); tree = null; treeWanted = false; wanted = null;
    room = null; roomWanted = null; roomKey = ""; sets = null; setsWanted = null; setsKey = ""; setsKnown = new Map(); gems = null; gemsWanted = false; quests = []; fits = new Map(); runes = null; runesKey = ""; tried = new Map();
  }
  // Порция вариантов за раз. parts: сколько первых вариантов показывают вклад отдельных свойств.
  async function nextUpgrade() {
    const w = wanted, from = base, done = () => { if (wanted === w) wanted = null; changed(w.item); };
    const r = await c.ask({ cmd: "variants", slot: w.place, items: w.list.slice(w.got.length, w.got.length + 10) }, 20000);
    if (base !== from || job) return;
    if (r.error) { log({ engine: r.error }); upgrades.set(w.item, { key: w.key, none: true }); return done(); }
    w.got.push(...r.list);
    const self = w.got[0], put = (x) => upgrades.set(w.item, x && { ...x, key: w.key }), against = (o, b) => (o.bad ? { error: true } : { damage: pct(o.CombinedDPS, b.CombinedDPS), life: pct(o.TotalEHP, b.TotalEHP), speed: 0, broken: broken(o, b) });
    if (self.bad) { put({ none: true }); return done(); }
    const found = results.get(w.item);
    if (w.parts && !found?.parts && w.got.length > w.parts) {
      if (found) found.parts = w.got.slice(1, w.parts + 1).map((o) => against(o, self));
      changed(w.item);
    }
    if (w.got.length < w.list.length) return;
    put({ self: against(self, base), list: w.got.slice(1 + w.parts).map((o) => against(o, self)) });
    done();
  }
  // Порциями по одному месту: вещь, на которую нажали, ждёт не дольше порции. Сначала польза каждого свойства, потом находка из лучших.
  const ROOM = 6;
  async function nextRoom() {
    const w = roomWanted, { left, find, got } = w, from = base, plan = left[0];
    if (!plan) { room = got; roomWanted = null; return changed(); }
    const ask = (items) => c.ask({ cmd: "variants", slot: plan.place, items }, 20000), adds = [...plan.adds.prefix, ...plan.adds.suffix];
    const against = (o, b) => (o.bad ? { error: true } : { damage: pct(o.CombinedDPS, b.CombinedDPS), life: pct(o.TotalEHP, b.TotalEHP) });
    const all = [plan.blank, ...adds.map((a) => ({ ...plan.blank, mods: a.mods }))], done = (w.done ||= []);
    if (done.length < all.length) {
      const r = await ask(all.slice(done.length, done.length + ROOM));
      if (base !== from || job || roomWanted !== w) return;
      if (r.error || (!done.length && r.list[0].bad)) { left.shift(); w.done = null; return log({ engine: "место не посчитано", slot: plan.slot, error: r.error }); }
      done.push(...r.list);
      return;
    }
    left.shift(); w.done = null;
    const each = done.slice(1).map((o) => against(o, done[0]));
    const last = await ask([find(plan, each)]);
    if (base !== from || job || roomWanted !== w || last.error || last.list[0].bad) return;
    // Свойства, которые выпадают только парой, по отдельности не меряли.
    const worth = Object.fromEntries(adds.map((a, i) => [a.refs, each[i], a.at]).filter(([refs, e]) => refs.length === 1 && !e.error).map(([refs, e, at]) => [refs[0], { ...e, at }]));
    got.push({ place: plan.place, slot: plan.slot, worth, ...against(last.list[0], base) });
  }
  // Комплекты вещей. search: генератор из optimizer.js, он просит посчитать порцию и по ответам решает, что пробовать дальше.
  const CHUNK = 12;
  async function nextSets() {
    const w = setsWanted, from = base;
    if (!w.ask) {
      const step = w.search.next(w.answers);
      if (step.done) { sets = { ...w.about, ...step.value, checked: [...setsKnown.values()].filter((x) => x.usual).length }; setsWanted = null; return changed(); }
      w.ask = step.value;
      return;
    }
    const { list, final } = w.ask, known = (s) => setsKnown.get(s.key)?.[final ? "final" : "usual"];
    const part = list.filter((s) => !known(s)).slice(0, CHUNK);
    if (!part.length) { w.answers = list.map((s) => swapped({ ...setsKnown.get(s.key).usual, ...known(s) }, base)); w.ask = null; return; }
    const items = {};
    for (const x of part.flatMap((s) => s.items)) items[x.id] ||= w.source(x.id);
    const r = await c.ask({ cmd: "sets", final: !!final, items, sets: part.map((s) => s.items.map((x) => ({ slot: x.place, key: String(x.id) }))) }, 30000);
    if (base !== from || job) return;
    if (r.error) { log({ engine: "комплекты не посчитаны", error: r.error }); if (setsWanted === w) { sets = { error: r.error }; setsWanted = null; changed(); } return; }
    part.forEach((s, i) => setsKnown.set(s.key, { ...setsKnown.get(s.key), [final ? "final" : "usual"]: r.list[i] }));
  }
  // Руны и замены поверх них: генератор из runes.js просит наборы, одинаковые второй раз не считаем.
  const PART = 8, PART_FINAL = 3; // последний расчёт впятеро дольше, а F4 не должен ждать порцию
  const against = (o, b) => ({ ...swapped(o, b), ...(o.later && b.later ? { later: swapped({ ...o.later, HitDPS: o.later.CombinedDPS }, { ...b.later, HitDPS: b.later.CombinedDPS }) } : {}) });
  async function nextQuest(w) {
    const from = base, end = (value) => { quests = quests.filter((x) => x !== w); w.done(value); changed(w.item); };
    if (!w.ask) {
      const step = w.search.next(w.answers);
      if (step.done) return end(step.value);
      w.ask = step.value;
      return;
    }
    const { list, final } = w.ask, keyOf = (s) => JSON.stringify([!!final, s.items.map((i) => [i.place, i.id]), Object.entries(s.runes).sort()]);
    const part = list.filter((s) => !tried.has(keyOf(s))).slice(0, final ? PART_FINAL : PART);
    if (!part.length) { w.answers = list.map((s) => tried.get(keyOf(s))); w.ask = null; return; }
    const items = {};
    for (const x of part.flatMap((s) => s.items)) items[x.id] ||= w.source(x.id);
    const r = await c.ask({ cmd: "runes", final: !!final, later: w.later, items, sets: part.map((s) => ({ items: s.items.map((x) => ({ slot: x.place, key: String(x.id) })), runes: s.runes })) }, 30000);
    if (base !== from || job || !quests.includes(w)) return;
    if (r.error) { log({ engine: "руны не посчитаны", error: r.error }); return end({ error: r.error }); }
    part.forEach((s, i) => tried.set(keyOf(s), r.list[i]));
  }
  const sourceOf = (item) => { const q = results.get(item)?.quality; return { ...toEnglish(item), ...(q ? { quality: q } : {}) }; };
  // Порция талантов за раз: вещь, на которую нажали, ждёт не дольше неё.
  async function nextTalents() {
    const from = base;
    if (!tree) {
      const r = await c.ask({ cmd: "tree" }, 20000);
      if (base !== from || job) return;
      if (r.error) { treeWanted = false; tree = { error: r.error }; log({ engine: r.error }); return changed(); }
      const list = (x) => (Array.isArray(x) ? x : []); // пустой список Lua приходит как {}
      tree = { used: r.used, base: r.base, take: [], taken: [], rest: [...list(r.take).map((t) => ({ ...t, kind: "take", via: list(t.via) })), ...list(r.taken).map((t) => ({ ...t, kind: "taken", others: list(t.others) }))] };
      tree.total = tree.rest.length;
    }
    const part = tree.rest.splice(0, 10);
    if (part.length) {
      const r = await c.ask({ cmd: "talents", ids: part.map((t) => t.id) }, 20000);
      if (base !== from || job) return;
      if (r.error) { treeWanted = false; tree = { error: r.error }; log({ engine: r.error }); return changed(); }
      part.forEach(({ kind, ...t }, i) => tree[kind].push(talent(t, r.list[i], tree.base)));
    }
    if (!tree.rest.length) { treeWanted = false; changed(); }
  }
  // Поддержки. Сначала быстро, по одному урону, отсеиваем почти две сотни подходящих, потом лучшие пробуем вместо каждой стоящей.
  const SCREEN = 20, FINAL = 10, TRY = 8;
  async function nextGems() {
    const from = base, fail = (r) => { gemsWanted = false; gems = { error: r.error }; log({ engine: "поддержки не посчитаны", error: r.error }); changed(); };
    const list = (x) => (Array.isArray(x) ? x : []);
    if (!gems) {
      const r = await c.ask({ cmd: "gems" }, 30000);
      if (base !== from || job) return;
      if (r.error) return fail(r);
      const groups = list(r.groups).map((g) => ({ ...g, main: g.name === skill, supports: list(g.supports), tries: [], helps: list(detail?.effects).find((e) => e.name === g.name)?.more ?? null, ids: list(g.tries) }));
      // Умения, нужные ради метки или усиления, по собственному урону не судим.
      gems = { groups, colours: r.colours, skills: list(r.skills), work: groups.filter((g) => g.base.all > 0 && (g.main || (g.helps == null && !g.attack))).sort((a, b) => b.main - a.main).map((g) => {
        const give = (s) => (s.without.all > 0 ? g.base.all / s.without.all : 1), weak = [...g.supports].sort((a, b) => give(a) - give(b))[0];
        g.judged = true;
        return { g, give, quick: g.ids.map((id) => ({ at: weak.at, id })), found: [], full: null };
      }) };
    }
    const w = gems.work[0];
    if (!w) { gemsWanted = false; for (const g of gems.groups) delete g.ids; return changed(); }
    const ask = (part, quick) => c.ask({ cmd: "supports", group: w.g.group, quick, list: part }, 30000);
    if (w.quick.length) {
      const part = w.quick.splice(0, SCREEN), r = await ask(part, true);
      if (base !== from || job) return;
      if (r.error) return fail(r);
      r.list.forEach((o, i) => {
        if (o.busy && !part[i].again && w.g.supports.some((s) => s.at === o.busy)) w.quick.push({ at: o.busy, id: part[i].id, again: true });
        else if (o.all > 0) w.found.push({ id: part[i].id, worth: (o.all / w.g.base.all) * w.give(w.g.supports.find((s) => s.at === part[i].at)) });
      });
      return;
    }
    if (!w.full) {
      const least = Math.min(...w.g.supports.map(w.give));
      w.full = w.found.filter((f) => f.worth > least * 1.01).sort((a, b) => b.worth - a.worth || (a.id < b.id ? -1 : 1)).slice(0, TRY).flatMap((f) => w.g.supports.map((s) => ({ at: s.at, id: f.id })));
    }
    const part = w.full.splice(0, FINAL);
    if (part.length) {
      const r = await ask(part, false);
      if (base !== from || job) return;
      if (r.error) return fail(r);
      r.list.forEach((o, i) => { if (o.all > 0) w.g.tries.push({ at: part[i].at, ...o }); });
    }
    if (!w.full.length) gems.work.shift();
  }
  async function run() {
    if (running) return;
    running = true;
    try {
      while (job || (base && (items.some((s) => !results.has(s)) || wanted || quests.length || setsWanted || roomWanted || treeWanted || gemsWanted))) {
        if (job) {
          const q = job;
          job = null; base = null; results = new Map(); tree = null; upgrades = new Map(); wanted = null; room = null; roomWanted = null; roomKey = ""; sets = null; setsWanted = null; setsKey = ""; setsKnown = new Map(); gems = null; gemsWanted = false; quests = []; fits = new Map(); runes = null; runesKey = ""; tried = new Map();
          if (!q.started) {
            c = client(spawn, log);
            const r = await c.ask({ cmd: "start", ...q.engine }, 90000);
            if (r.error) { problem = r.error; log({ engine: r.error }); c.stop(); changed(); continue; }
            if (job || key !== q.key) continue;
          }
          const r = await c.ask({ cmd: "load", xml: q.xml, penalty: q.penalty, worn: q.worn, skills: q.skills, rewards: q.rewards }, 60000);
          // Пока грузили, персонаж сменился или расчёт выключили: этот ответ уже ничей.
          if (job || key !== q.key) continue;
          if (r.error) { problem = r.error; log({ engine: r.error }); } else { base = r.base; detail = r.detail || null; skill = r.skill || ""; skills = r.skills || []; used = r.used ?? null; wornMissed = missedOn(r.unknown); repeats = r.repeats !== false; absent = Array.isArray(r.absent) ? r.absent : []; problem = ""; log({ engine: "готов", skill, damage: Math.round(base.CombinedDPS || 0), life: base.Life, mana: base.Mana, str: base.Str, dex: base.Dex, int: base.Int, missed: Object.entries(wornMissed).flatMap(([place, list]) => list.map((l) => `${place}: ${l}`)) }); }
          changed();
          continue;
        }
        const left = items.filter((s) => !results.has(s)), eye = first();
        const item = left.find((s) => s === eye.item) || left.findLast((s) => s.slot === eye.slot) || left.at(-1);
        if (!item) { const quest = quests.find((x) => x.item) || (!wanted && quests[0]); await (quest ? nextQuest(quest) : wanted ? nextUpgrade() : roomWanted ? nextRoom() : setsWanted ? nextSets() : gemsWanted ? nextGems() : nextTalents()); continue; }
        const source = toEnglish(item), now = results;
        const r = source ? await c.ask({ cmd: "swap", item: source, slots: PLACES[item.slot] }, 10000) : { error: "не знаю английского имени основы" };
        let got = { ...readSwap(item, source, r, absent), wornMissed, repeats };
        // Старые записи не хранят качество. Если вещь разошлась с игрой ровно на него, подбираем и проверяем заново.
        const quality = !got.error && !got.exact && !item.v && missingQuality(item, r.own);
        if (quality && base) {
          const again = readSwap(item, source, await c.ask({ cmd: "swap", item: { ...source, quality }, slots: PLACES[item.slot] }, 10000), absent);
          if (again.exact) got = { ...again, wornMissed, repeats, quality };
        }
        if (now !== results) continue;
        now.set(item, got);
        // По этим числам видно, почему вещь не сошлась. Текста вещи в журнале нет.
        if (got.error || !got.exact) log({ engine: "вещь не посчитана", slot: item.slot, error: got.error, game: item.props, pob: r.own });
        if (c.dead) { base = null; problem = r.error; }
        changed(item);
      }
    } finally { running = false; }
  }
  return {
    // engine: где PoB; q: { file, time, read, penalty, worn, skills, rewards }; list: разобранные вещи
    update(engine, q, list) {
      items = list || [];
      clearTimeout(again);
      const next = engine && q ? JSON.stringify([q.file, q.time, q.penalty, q.worn, q.skills, q.rewards]) : "";
      const nextEngine = engine ? engine.root : "";
      if (!next) return forget();
      if (next !== key) {
        const started = !!c && !c.dead && nextEngine === engineKey;
        if (c && !started) c.stop();
        key = next; engineKey = nextEngine;
        let xml;
        // Path of Building как раз пишет файл: старым числам уже не верим и пробуем ещё раз.
        try { xml = q.read(); } catch (e) {
          forget();
          problem = String(e.message);
          log({ engine: "билд не прочитался", error: e.code || problem });
          again = setTimeout(() => this.update(engine, q, items), RETRY);
          again.unref?.();
          return;
        }
        problem = "";
        job = { key, engine, xml, penalty: q.penalty, worn: q.worn, skills: q.skills, rewards: q.rewards, started };
      }
      run();
    },
    // list: варианты вещи, первым идёт она сама.
    // k: какие свойства примеряли. Список зависит от билда, а ответы стоят по порядку, поэтому от другого списка они не подходят.
    askUpgrade(item, place, list, parts = 0, k = "") { if (base && place && upgrades.get(item)?.key !== k && !(wanted?.item === item && wanted.key === k)) { wanted = { item, place, list, parts, key: k, got: [] }; run(); } },
    upgrade(item, k = "") { const u = !job && upgrades.get(item); return u && !u.none && u.key === k ? u : null; },
    // Новая вещь с рунами. start(compare) отдаёт перебор, later: штраф следующего этапа или null.
    askFit(item, k, later, start) {
      if (!base || job || fits.get(item)?.key === k) return;
      // Считаем только то, на что смотрят сейчас: прошлую недосчитанную вещь спросим снова, когда на неё нажмут.
      for (const x of quests) if (x.item) fits.delete(x.item);
      fits.set(item, { key: k });
      quests = [...quests.filter((x) => !x.item), { item, later, search: start(against), source: () => sourceOf(item), ask: null, done: (value) => fits.set(item, { key: k, value }) }];
      run();
    },
    // На какой вопрос про руны этой вещи уже есть ответ и свободна ли очередь для следующего.
    fitKey: (item) => { const f = fits.get(item); return f && "value" in f ? f.key : undefined; },
    quiet: () => !!base && !job && !quests.length && !wanted,
    fit: (item) => { const f = !job && fits.get(item)?.value; return f && !f.error ? f : null; },
    askRunes(k, later, start, itemOf) {
      if (!base || job || runesKey === k) return;
      runesKey = k;
      quests = [...quests.filter((x) => x.item), { later, search: start(against), source: (id) => sourceOf(itemOf(id)), ask: null, done: (value) => { runes = { key: k, ...value }; } }];
      run();
    },
    // Старый ответ держим на экране, пока считается новый: окно об этом знает по busy.
    runes: () => (job || !runes ? null : { ...runes, busy: runes.key !== runesKey }),
    // plan: что примерить на каждое место; find собирает находку из полезных свойств.
    askRoom(plan, find, k = "") { if (base && roomKey !== k + "!") { roomKey = k + "!"; roomWanted = { left: plan(), find, got: [] }; run(); } },
    // k отличает один подбор от другого, search() его начинает. Посчитанные комплекты помним, пока персонаж тот же.
    askSets(k, search, about) {
      if (!base || job || setsKey === k) return;
      setsKey = k; sets = null;
      const source = (id) => { const item = search.item(id), q = results.get(item)?.quality; return { ...toEnglish(item), ...(q ? { quality: q } : {}) }; };
      setsWanted = { search: search.start(), source, ask: null, answers: undefined, about };
      run();
    },
    // Персонаж сменился, а движок ещё отвечает на прошлый вопрос: старым числам уже не верим.
    sets: () => (job ? null : sets),
    settled: () => !!base && !job && items.every((s) => results.has(s)),
    room: () => (job ? null : room),
    askTree() { if (!tree && !treeWanted) { treeWanted = true; run(); } },
    tree: () => (!job && tree && (tree.error || !tree.rest.length) ? tree : null),
    askGems() { if (base && !job && !gems && !gemsWanted) { gemsWanted = true; run(); } },
    gems: () => (!job && gems && !gemsWanted ? gems : null),
    get: (item) => (!job && results.get(item)) || null,
    state: () => ({ ready: !!base && !job, base: job ? null : base, detail: job ? null : detail, used: job || !base ? null : used, wornMissed: job ? {} : wornMissed, skill, skills, problem, busy: !!job || (!base && !problem && !!key) }),
    stop: () => c?.stop(),
  };
}

module.exports = { createExact, weigh, weighBoth, gain, findEngine, client, readSwap, matches, toEnglish, PLACES };
