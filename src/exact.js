"use strict";
// Точный расчёт замены движком Path of Building, который уже стоит у игрока.
const fs = require("fs");
const path = require("path");
const { createHash } = require("crypto");
const { toEnglish } = require("./english");

const { gain, terms, axes } = require("./aims");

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
// min: прибавка меньше этого процента не стоит смены вещи.
function weigh(e, focus = "even", min = 1) {
  const kind = weighAll(e, focus), all = terms(e, focus).map((t) => t.v), up = Math.max(...all), down = Math.max(...all.map((v) => -v));
  if (e.broken?.length || Math.abs(e.speed || 0) >= RUN || up >= min || kind === "same") return kind;
  return down < min ? "same" : "worse";
}
// Урон считаем дважды: со всеми эффектами и обычным выстрелом. Если выводы разные, прямо говорим об этом и решает игрок.
function weighBoth(e, focus = "even", min = 1) {
  const all = weigh(e, focus, min), hit = e.hit == null ? all : weigh({ ...e, damage: e.hit, boss: pct(e.now?.hitBoss, e.was?.hitBoss) ?? e.hit }, focus, min);
  if (all === hit) return { kind: all, split: "" };
  const digits = Math.round(e.damage) === Math.round(e.hit) ? 1 : 0, show = (n) => { const v = Math.abs(n).toFixed(digits).replace(".", ","); return Number(v.replace(",", ".")) ? `${n > 0 ? "+" : "−"}${v}%` : "так же"; };
  const split = `обычным выстрелом урон ${show(e.hit)}, со всеми эффектами ${show(e.damage)}${Math.abs(e.life) >= 1 ? `, живучесть ${e.life > 0 ? "+" : "−"}${Math.abs(Math.round(e.life))}%` : ""}`;
  return { kind: [all, hit].every((k) => k === "same" || k === "worse") ? "same" : "trade", split };
}
const RUN = 5; // скорость бега меньше этого вывода не меняет
function weighAll(e, focus) {
  const { broken: lost = [] } = e, speed = Math.abs(e.speed || 0) >= RUN ? e.speed : 0;
  const all = terms(e, focus).map((t) => t.v * t.w), up = all.reduce((n, v) => n + Math.max(v, 0), 0), down = all.reduce((n, v) => n + Math.max(-v, 0), 0);
  if (lost.length) return "breaks";
  if (up < 1 && down < 1) return speed > 0 ? "better" : speed < 0 ? "worse" : "same";
  if (up >= down * 3) return speed < 0 ? "trade" : "better";
  if (down >= up * 3) return speed > 0 ? "trade" : "worse";
  return "trade";
}
// Мана при непрерывной стрельбе. Фляги и мана с убийств не считаются, время до нуля выходит с запасом.
function mana(o, net = (o.ManaRegenRecovery || 0) + (o.ManaLeechGainRate || 0) - o.ManaPerSecondCost) {
  if (!(o.ManaPerSecondCost > 0)) return null;
  return { net: Math.round(net * 10) / 10, seconds: net < 0 ? Math.round((o.ManaUnreserved ?? o.Mana ?? 0) / -net) : null };
}
// Самый сильный удар каждого типа, который персонаж переживёт с полным здоровьем.
const HITS = { physical: "Physical", fire: "Fire", cold: "Cold", lightning: "Lightning", chaos: "Chaos" };
const hits = (o) => (o.PhysicalMaximumHitTaken > 0 ? Object.fromEntries(Object.entries(HITS).map(([k, n]) => [k, o[`${n}MaximumHitTaken`]])) : null);
const numbers = (o) => ({ hits: hits(o), armour: o.Armour, evasion: o.Evasion, damage: o.CombinedDPS, boss: o.BossDPS, hit: o.HitDPS, hitBoss: o.HitBossDPS, endure: o.TotalEHP, life: o.Life, pool: o.Mana, full: { fire: o.FireResistTotal, cold: o.ColdResistTotal, lightning: o.LightningResistTotal }, cap: { fire: o.FireResistMax ?? 75, cold: o.ColdResistMax ?? 75, lightning: o.LightningResistMax ?? 75 }, spirit: o.Spirit, spiritFree: o.SpiritUnreserved, regen: o.ManaRegenRecovery, cost: o.ManaPerSecondCost, loot: o.EffectiveLootRarityMod == null ? null : Math.round((o.EffectiveLootRarityMod - 1) * 100), evade: o.EvadeChance, rate: o.Speed, arrows: o.ProjectileCount, pierce: o.PierceCount, chain: o.ChainMax, flying: o.FlightDamage > 0, flight: o.ProjectileSpeedMod == null ? null : Math.round((o.ProjectileSpeedMod - 1) * 100), crit: o.PreEffectiveCritChance, critMulti: o.CritMultiplier, accuracy: o.AccuracyHitChance, charms: o.CharmLimit, run: o.EffectiveMovementSpeedMod == null ? null : Math.round((o.EffectiveMovementSpeedMod - 1) * 100), mana: mana(o), manaBoss: o.BossManaNet == null ? null : mana(o, o.BossManaNet), str: o.Str, dex: o.Dex, int: o.Int, fire: o.FireResist, cold: o.ColdResist, lightning: o.LightningResist, chaos: o.ChaosResist });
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
const FOREIGN = { minion: /приспешник/i, "sand disk": /песчан\S* диск/i, banner: /знам[её]н/i, offering: /подношени/i, glory: /слав[аыуе]/i };
// Шипы ранят врага, когда бьют тебя: ни урона умения, ни живучести они не меняют, и точность расчёта из-за них не страдает.
const THORNS = /^(?!.*(hit with|deal your)).*\bthorns damage\b|урон\S* шипами/i;
const foreign = (line, absent) => THORNS.test(line) || !/умение:|срабатыв|созда[ёею]|не нанос|действу\S+ (и )?на вас/i.test(line) && absent.some((word) => FOREIGN[word]?.test(line) || line.toLowerCase().includes(word));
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
// Цель смотрит на босса, а движок его не посчитал: это ошибка, обычным уроном её не подменяем.
const NO_BOSS = "нет урона по боссу", lacksBoss = (o) => !o.bad && o.BossDPS == null;
function talent(t, o, base) {
  return { ...t, damage: pct(o.CombinedDPS, base.CombinedDPS), boss: pct(o.BossDPS, base.BossDPS), hit: pct(o.HitDPS, base.HitDPS), hitBoss: pct(o.HitBossDPS, base.HitBossDPS), life: pct(o.TotalEHP, base.TotalEHP), broken: broken(o, base), speed: 0,
    other: ["ManaRegenRecovery", "Mana", "SpiritUnreserved", "EffectiveMovementSpeedMod", "ManaPerSecondCost"].some((k) => Math.abs((o[k] || 0) - (base[k] || 0)) > Math.abs(base[k] || 0) * 0.01) };
}

// Чего движок не понял на надетом, по местам. Бонусы «Bonded» работают только у шамана, и движок это знает,
// а требования, свет и редкость на урон и живучесть не влияют.
const MINOR = /^Bonded:|Light Radius|Attribute Requirements|Rarity of Items|Experience/i;
const GEAR = new Set(Object.values(PLACES).flat());
const missedOn = (unknown, absent = []) => Object.fromEntries(Object.entries(unknown || {}).filter(([place]) => GEAR.has(place) || place.startsWith("Jewel ")).map(([place, list]) => [place, (Array.isArray(list) ? list : []).filter((l) => !MINOR.test(l) && !foreign(l, absent))]).filter((x) => x[1].length));
const RETRY = 3000;

// Посчитанное помним и между запусками. Верим ему, только если персонаж, вещи и сам движок дают те же числа, что тогда.
const ids = new WeakMap();
const idOf = (item) => { if (!ids.has(item)) ids.set(item, hash(JSON.stringify(item))); return ids.get(item); };
const hash = (text) => createHash("sha1").update(text).digest("base64");
// Версия самого движка: после обновления Path of Building прежним числам не верим.
const SHAPE = 40; // состав чисел в ответе. Поменяли его, и сохранённые ответы прошлых версий уже не подходят
const engineMark = (root) => { for (const f of [path.join(root, "manifest.xml"), path.join(root, "..", "manifest.xml")]) try { return hash(fs.readFileSync(f)); } catch { /* в другом месте */ } return ""; };
const proof = (base) => ["CombinedDPS", "BossDPS", "HitDPS", "TotalEHP", "Life"].map((k) => Math.round((base[k] || 0) * 100) / 100).join();

// Держит персонажа загруженным и по очереди считает все просмотренные вещи, свежие первыми.
// first: вещь и места, на которые сейчас смотрят, их считаем раньше остальных. saved: { get, put }, память между запусками.
// Прочитанное с экрана игры. Без него ключ прежний, и сохранённые ответы остаются в силе.
const extra = (q) => (q.gone?.length || Object.keys(q.gems || {}).length ? [q.gone || [], q.gems || {}] : []);
function createExact({ spawn, log, changed, boss = () => false, first = () => ({}), saved = null }) {
  let c = null, key = "", engineKey = "", base = null, detail = null, skill = "", skills = [], used = null, plant = null, marked = [], wornMissed = {}, repeats = true, absent = [], problem = "", results = new Map(), running = false, job = null, items = [], tree = null, treeWanted = false, upgrades = new Map(), outfits = {}, wanted = null, room = null, measured = new Map(), roomKey = "", roomWanted = null, sets = null, setsKey = "", setsWanted = null, setsKnown = new Map(), gems = null, gemsWanted = false, quests = [], fits = new Map(), runes = null, runesKey = "", tried = new Map(), ways = null, wayWanted = null, charts = 0;
  let full = null, fullKey = "";
  let map = null, gems0 = []; // map: всё дерево. gems0: уровни умений, свой и с прибавками
  let again = null, old = null, kept = 0, memory = "", loading = 0, cost = new WeakMap();
  // Сколько ушло на каждый этап вещи: по журналу видно, что именно было долгим.
  const timed = async (item, what, f) => { const from = Date.now(), r = await f(); if (item) { const c = cost.get(item) || {}; cost.set(item, { ...c, [what]: (c[what] || 0) + Date.now() - from }); } return r; };
  const roomDone = () => !!room && !roomWanted;
  const known = () => results.size + (roomDone() ? 1 : 0) + [...fits.values()].filter((f) => "value" in f).length;
  const store = () => { if (saved && memory && base && !job && kept !== known()) { kept = known(); saved.put(memory, { proof: proof(base), ...(roomDone() ? { room: { key: roomKey, list: room } } : {}), items: Object.fromEntries([...results].filter(([, r]) => !r.error).map(([i, r]) => [idOf(i), r])), fits: Object.fromEntries([...fits].filter(([, f]) => "value" in f && !f.value?.error).map(([i, f]) => [idOf(i), f])) }); } };
  function forget() {
    key = ""; job = null; base = null; problem = ""; results = new Map(); upgrades = new Map(); tree = null; treeWanted = false; wanted = null;
    room = null; measured = new Map(); roomWanted = null; roomKey = ""; sets = null; setsWanted = null; setsKey = ""; setsKnown = new Map(); gems = null; gemsWanted = false; quests = []; outfits = {}; fits = new Map(); runes = null; runesKey = ""; full = null; fullKey = ""; tried = new Map(); ways = null; wayWanted = null;
  }
  // Порция вариантов за раз. parts: сколько первых вариантов показывают вклад отдельных свойств.
  async function nextUpgrade() {
    const w = wanted, from = base, done = () => { if (wanted === w) wanted = null; changed(w.item); };
    const r = await c.ask({ cmd: "variants", slot: w.place, items: w.list.slice(w.got.length, w.got.length + 10) }, 20000);
    if (base !== from || job) return;
    if (r.error) { log({ engine: r.error }); upgrades.set(w.item, { key: w.key, none: true }); return done(); }
    w.got.push(...r.list);
    const self = w.got[0], put = (x) => upgrades.set(w.item, x && { ...x, key: w.key }), against = (o, b) => (o.bad ? { error: true } : { damage: pct(o.CombinedDPS, b.CombinedDPS), boss: pct(o.BossDPS, b.BossDPS), life: pct(o.TotalEHP, b.TotalEHP), speed: 0, broken: broken(o, b) });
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
    // Сначала место, на которое смотрят: без пользы свойств надетую вещь не оценить.
    const w = roomWanted, { left, find, got } = w, from = base, near = first().slots?.[0], plan = left.find((p) => p.slot === near) || left[0];
    const gone = () => left.splice(left.indexOf(plan), 1);
    if (!plan) { room = got; roomWanted = null; return changed(); }
    const ask = (items) => c.ask({ cmd: "variants", slot: plan.place, items }, 20000), adds = [...plan.adds.prefix, ...plan.adds.suffix];
    const against = (o, b) => (o.bad ? { error: true } : axes(swapped(o, b)));
    // Польза каждого свойства от цели не зависит: сменил цель, и заново примеряем только сами находки.
    const sameBlank = JSON.stringify([plan.place, plan.blank, adds.map((a) => a.mods)]); plan.done ||= measured.get(sameBlank); measured.set(sameBlank, plan.done ||= []);
    const all = [plan.blank, ...adds.map((a) => ({ ...plan.blank, mods: a.mods }))], done = plan.done;
    if (done.length < all.length) {
      const r = await ask(all.slice(done.length, done.length + ROOM));
      if (base !== from || job || roomWanted !== w) return;
      if (r.error || (!done.length && r.list[0].bad)) { gone(); return log({ engine: "место не посчитано", slot: plan.slot, error: r.error }); }
      done.push(...r.list);
      return;
    }
    gone();
    const each = done.slice(1).map((o) => against(o, done[0]));
    const { want = [], refs = [], made = [], ...thing } = find(plan, each);
    // Сдвинули ползунок, а пример на место вышел тот же: второй раз движок не спрашиваем.
    const same = JSON.stringify(["пример", plan.place, thing]), last = measured.get(same) || await ask([thing]);
    if (base !== from || job || roomWanted !== w || last.error || last.list[0].bad) return;
    measured.set(same, last);
    // Свойства, которые выпадают только парой, по отдельности не меряли.
    const worth = Object.fromEntries(adds.map((a, i) => [a.refs, each[i], a.at]).filter(([refs, e]) => refs.length === 1 && !e.error).map(([refs, e, at]) => [refs[0], { ...e, at }]));
    got.push({ place: plan.place, slot: plan.slot, worth, want, refs, made, now: numbers(last.list[0]), cost: { was: base.ManaPerSecondCost || 0, now: last.list[0].ManaPerSecondCost || 0 }, spirit: { was: base.Spirit || 0, now: last.list[0].Spirit ?? base.Spirit ?? 0 }, charms: { was: base.CharmLimit ?? 0, now: last.list[0].CharmLimit ?? base.CharmLimit ?? 0 }, ...against(last.list[0], base) });
    if (plan.slot === near) changed();
  }
  // Комплекты вещей. search: генератор из optimizer.js, он просит посчитать порцию и по ответам решает, что пробовать дальше.
  const CHUNK = 12;
  async function nextSets() {
    const w = setsWanted, from = base;
    if (!w.ask) {
      const step = w.search.next(w.answers);
      if (step.done) { sets = { key: w.key, ...w.about, ...step.value, checked: [...setsKnown.values()].filter((x) => x.usual).length }; setsWanted = null; return changed(); }
      w.ask = step.value;
      return;
    }
    const { list, final } = w.ask, keyOf = (s) => (s.mark ||= s.items.map((x) => `${x.place}=${w.mark(x.id)}`).sort().join("|")), bossy = !!boss() && !final, known = (s) => { const x = setsKnown.get(keyOf(s))?.[final ? "final" : "usual"]; return x && !(bossy && lacksBoss(x)) ? x : null; };
    const part = list.filter((s) => !known(s)).slice(0, CHUNK);
    if (!part.length) { w.answers = list.map((s) => swapped({ ...setsKnown.get(keyOf(s)).usual, ...known(s) }, base)); w.ask = null; return; }
    const items = {};
    for (const x of part.flatMap((s) => s.items)) items[x.id] ||= w.source(x.id);
    const r = await c.ask({ cmd: "sets", final: !!final, boss: bossy, items, sets: part.map((s) => s.items.map((x) => ({ slot: x.place, key: String(x.id) }))) }, 30000);
    if (base !== from || job) return;
    if (bossy && !r.error && r.list.some(lacksBoss)) r.error = NO_BOSS;
    if (r.error) { log({ engine: "комплекты не посчитаны", error: r.error }); if (setsWanted === w) { sets = { key: w.key, error: r.error }; setsWanted = null; changed(); } return; }
    part.forEach((s, i) => setsKnown.set(keyOf(s), { ...setsKnown.get(keyOf(s)), [final ? "final" : "usual"]: r.list[i] }));
  }
  // Руны и замены поверх них: генератор из runes.js просит наборы, одинаковые второй раз не считаем.
  const PART = 8, PART_FINAL = 3; // последний расчёт впятеро дольше, а F4 не должен ждать порцию
  // Штраф кампании урон по боссу не меняет, поэтому там он тот же.
  const then = (o) => ({ ...o.later, HitDPS: o.later.CombinedDPS, BossDPS: o.BossDPS, BossManaNet: o.BossManaNet }), against = (o, b) => ({ ...swapped(o, b), ...(o.later && b.later ? { later: swapped(then(o), then(b)) } : {}) });
  async function nextQuest(w) {
    const from = base, end = (value) => { quests = quests.filter((x) => x !== w); w.done(value); changed(w.item, true); };
    if (!w.ask) {
      const step = w.search.next(w.answers);
      if (step.done) return end(step.value);
      w.ask = step.value;
      return;
    }
    // Вещь узнаём по содержимому: под одним номером разные вопросы могли иметь в виду разные вещи.
    const mark = (id) => { w.marks ||= new Map(); if (!w.marks.has(id)) w.marks.set(id, hash(JSON.stringify(w.source(id)))); return w.marks.get(id); };
    const { list, final, had = [] } = w.ask, bossy = !!boss() && !final, twice = (s) => had.filter((n) => Object.values(s.runes).flat().includes(n)), keyOf = (s) => JSON.stringify([!!final, bossy, ...twice(s), s.items.map((i) => [i.place, mark(i.id)]), Object.entries(s.runes).sort(), ...(s.strip || s.gem || s.nodes ? [s.strip || [], s.gem || null, s.nodes || []] : [])]);
    const part = list.filter((s) => !tried.has(keyOf(s))).slice(0, final ? PART_FINAL : PART);
    if (!part.length) { w.answers = list.map((s) => tried.get(keyOf(s))); w.ask = null; return; }
    const items = {};
    for (const x of part.flatMap((s) => s.items)) items[mark(x.id)] ||= w.source(x.id);
    const r = await c.ask({ cmd: "runes", had, final: !!final, boss: bossy, later: w.later, items, sets: part.map((s) => ({ items: s.items.map((x) => ({ slot: x.place, key: mark(x.id) })), runes: s.runes, strip: s.strip, gem: s.gem, nodes: s.nodes })) }, 30000);
    if (base !== from || job || !quests.includes(w)) return;
    if (bossy && !r.error && r.list.some(lacksBoss)) r.error = NO_BOSS;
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
  // План прокачки: генератор из route.js просит наборы узлов. Польза узлов общая для всех направлений, поэтому второе считается быстро.
  const NODES = 8;
  async function nextWay() {
    const w = wayWanted, from = base, fail = (r) => { ways = { ...ways, error: r.error }; wayWanted = null; log({ engine: "план прокачки не посчитан", error: r.error }); changed(); };
    const list = (x) => (Array.isArray(x) ? x : []);
    if (!ways) {
      const r = await c.ask({ cmd: "region" }, 20000);
      if (base !== from || job) return;
      if (r.error) return fail(r);
      ways = { map: w.start.chart(list(r.nodes).map((n) => ({ ...n, links: list(n.links), text: list(n.text) }))), gains: new Map(), found: {}, id: ++charts };
    }
    w.search ||= w.start.search({ map: ways.map, way: w.way, gains: ways.gains });
    if (!w.ask) {
      let step;
      try { step = w.search.next(w.answers); } catch (e) { return fail({ error: String(e.stack || e) }); }
      w.answers = undefined;
      if (step.done) { ways.found[w.way] = step.value; if (wayWanted === w) wayWanted = null; return changed(); }
      // Перебор путей идёт в главном процессе: между шагами отпускаем его, чтобы не задержать карточку.
      if (step.value.pause) return new Promise((go) => setImmediate(go));
      w.ask = step.value.sets; w.got = [];
      return;
    }
    const part = w.ask.slice(w.got.length, w.got.length + NODES);
    if (!part.length) { w.answers = w.got; w.ask = null; return; }
    const r = await c.ask({ cmd: "plan", sets: part }, 20000);
    if (base !== from || job) return;
    if (r.error) return fail(r);
    w.got.push(...r.list.map((o) => talent({}, o, base)));
    w.part = [w.got.length, w.ask.length];
    if (w.got.length % (NODES * 5) === 0) changed(w); // только чтобы окно показало, сколько осталось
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
      r.list.forEach((o, i) => { if (o.all > 0) w.g.tries.push({ at: part[i].at, id: part[i].id, ...o }); });
    }
    if (!w.full.length) gems.work.shift();
  }
  async function run() {
    if (running) return;
    running = true;
    try {
      while (job || (base && (items.some((s) => !results.has(s)) || wanted || quests.length || setsWanted || roomWanted || treeWanted || gemsWanted || wayWanted))) {
        if (job) {
          const q = job;
          job = null; base = null; results = new Map(); tree = null; upgrades = new Map(); wanted = null; room = null; measured = new Map(); roomWanted = null; roomKey = ""; sets = null; setsWanted = null; setsKey = ""; setsKnown = new Map(); gems = null; gemsWanted = false; quests = []; outfits = {}; fits = new Map(); runes = null; runesKey = ""; full = null; fullKey = ""; tried = new Map(); ways = null; wayWanted = null;
          if (!q.started) {
            c = client(spawn, log);
            const r = await c.ask({ cmd: "start", ...q.engine }, 90000);
            if (r.error) { problem = r.error; log({ engine: r.error }); c.stop(); changed(); continue; }
            if (job || key !== q.key) continue;
          }
          const since = Date.now();
          const r = await c.ask({ cmd: "load", xml: q.xml, penalty: q.penalty, worn: q.worn, skills: q.skills, rewards: q.rewards, talents: q.talents, gone: q.gone || [], gems: q.gems || {}, map: true }, 60000);
          loading = Date.now() - since;
          // Пока грузили, персонаж сменился или расчёт выключили: этот ответ уже ничей.
          if (job || key !== q.key) continue;
          if (r.error) { problem = r.error; log({ engine: r.error }); } else { if (Array.isArray(r.map)) map = r.map; gems0 = Array.isArray(r.gems) ? r.gems : []; base = r.base; detail = r.detail || null; skill = r.skill || ""; skills = r.skills || []; used = r.used ?? null; plant = r.plant || null; marked = Array.isArray(r.marked) ? r.marked : []; absent = Array.isArray(r.absent) ? r.absent : []; wornMissed = missedOn(r.unknown, absent); repeats = r.repeats !== false; memory = q.memory; old = memory ? saved?.get(memory) || null : null; if (old?.proof !== proof(base)) old = null; kept = 0; problem = ""; log({ engine: "готов", skill, damage: Math.round(base.CombinedDPS || 0), life: base.Life, mana: base.Mana, str: base.Str, dex: base.Dex, int: base.Int, missed: Object.entries(wornMissed).flatMap(([place, list]) => list.map((l) => `${place}: ${l}`)) }); }
          changed();
          continue;
        }
        if (old) for (const s of items) {
          const known = !results.has(s) && old.items[idOf(s)], fitted = !fits.has(s) && old.fits[idOf(s)];
          if (known) results.set(s, known);
          if (fitted) fits.set(s, fitted);
        }
        // Очередь, приоритет проверяем после каждого вопроса движку: вещь под курсором, её руны и улучшение, остальные вещи
        // того же места, открытый игроком экран, вся история и последними советы, о которых никто не просил.
        const left = items.filter((s) => !results.has(s)), eye = first(), [near, screen] = eye.slots || [];
        const looked = eye.item && !left.includes(eye.item) && eye.item;
        // Руны и улучшение вещи, на которую смотрят, нужны сейчас, а вся история может подождать.
        const hot = looked && quests.find((x) => x.item === looked);
        if (hot) { await timed(looked, "fit", () => nextQuest(hot)); continue; }
        if (looked && wanted?.item === looked) { await timed(looked, "upgrade", nextUpgrade); continue; }
        // Польза свойств на этом месте: без неё надетая вещь не оценена. Нужна один раз на персонажа.
        if (looked && roomWanted?.left.some((p) => p.slot === looked.slot)) { await timed(looked, "worth", nextRoom); continue; }
        let item = left.find((s) => s === eye.item) || left.findLast((s) => s.slot === near);
        if (!item) {
          const asked = quests.find((x) => !x.item) ? nextQuest : setsWanted ? nextSets : wayWanted ? nextWay : gemsWanted ? nextGems : treeWanted ? nextTalents : null;
          if (asked) { await asked(quests.find((x) => !x.item)); continue; }
          // Потом вещи, из которых составляют комплект: остальная история на него не влияет.
          item = left.findLast((s) => s.slot === screen) || (eye.need && left.findLast(eye.need)) || left.at(-1);
        }
        if (!left.length) { store(); if (old) { old = null; changed(); } }
        if (!item) { if (wanted) await nextUpgrade(); else if (quests.length) await nextQuest(quests[0]); else if (roomWanted) await nextRoom(); continue; }
        const source = toEnglish(item), now = results;
        const r = source ? await timed(item, "swap", () => c.ask({ cmd: "swap", item: source, slots: PLACES[item.slot] }, 10000)) : { error: "не знаю английского имени основы" };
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
      store();
    } finally { running = false; }
  }
  return {
    // engine: где PoB; q: { file, time, read, penalty, worn, skills, rewards, talents }; list: разобранные вещи
    update(engine, q, list) {
      items = list || [];
      clearTimeout(again);
      const next = engine && q ? JSON.stringify([q.file, q.time, q.penalty, q.worn, q.skills, q.rewards, q.talents, ...extra(q)]) : "";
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
        // Имя и время файла для памяти не важны, важно содержимое: пересохранённый без изменений файл тот же.
        const memory = saved ? JSON.stringify([SHAPE, hash(xml), q.penalty, q.worn, q.skills, q.rewards, q.talents, engineMark(engine.root), ...extra(q)]) : "";
        job = { key, memory, engine, xml, penalty: q.penalty, worn: q.worn, skills: q.skills, rewards: q.rewards, talents: q.talents, gone: q.gone, gems: q.gems, started };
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
    cost: (item) => ({ load: loading, ...cost.get(item) }),
    quiet: () => !!base && !job && !quests.length && !wanted,
    fit: (item) => { const f = !job && fits.get(item)?.value; return f && !f.error ? f : null; },
    // Новый набор. tag: "sum" это итог для окна, "card" это вещь на карточке. Оба идут раньше подбора рун: их ждут.
    askOutfit(tag, k, later, start, itemOf) {
      if (!base || job || outfits[tag]?.key === k) return;
      outfits[tag] = { key: k, old: outfits[tag]?.value || outfits[tag]?.old };
      quests = [{ tag, later, search: start(against), source: (id) => sourceOf(itemOf(id)), ask: null, done: (value) => { outfits[tag] = { key: k, value }; } }, ...quests.filter((x) => x.tag !== tag)];
      run();
    },
    outfit(tag, k) { const o = !job && outfits[tag]; return !o ? null : o.key === k && o.value ? (o.value.error || o.value.failed ? { failed: true } : o.value) : "wait"; },
    askRunes(k, later, start, itemOf) {
      if (!base || job || runesKey === k) return;
      runesKey = k;
      quests = [...quests.filter((x) => x.item || x.plan || x.tag), { later, search: start(against), source: (id) => sourceOf(itemOf(id)), ask: null, done: (value) => { runes = { key: k, ...value }; } }];
      run();
    },
    // Полный план улучшений. Идёт после рун: он начинается с них, и большая часть ответов уже есть.
    askFull(k, later, start, sourceOf_) {
      if (!base || job || fullKey === k) return;
      fullKey = k;
      quests = [...quests.filter((x) => !x.plan), { plan: true, later, search: start(against), source: sourceOf_, ask: null, done: (value) => { full = { key: k, ...value }; } }];
      run();
    },
    full: () => (job || !full ? null : { ...full, busy: full.key !== fullKey }),
    source: (item) => sourceOf(item),
    // Старый ответ держим на экране, пока считается новый: окно об этом знает по busy.
    runes: () => (job || !runes ? null : { ...runes, busy: runes.key !== runesKey }),
    // plan: что примерить на каждое место; find собирает находку из полезных свойств.
    askRoom(plan, find, k = "") { 
      if (!base || job || roomKey === k + "!") return;
      roomKey = k + "!"; roomWanted = null;
      // Ответ с прошлого запуска: персонаж тот же, считать заново нечего.
      if (old?.room?.key === roomKey) { room = old.room.list; return; }
      roomWanted = { left: plan(), find, got: [] };
      run();
    },
    // Места, где польза свойств уже известна, пока остальные считаются. Кольца только оба сразу.
    roomPart: () => (job || !roomWanted ? [] : roomWanted.got.filter((g) => !roomWanted.left.some((p) => p.slot === g.slot))),
    // k отличает один подбор от другого, search() его начинает. Посчитанные комплекты помним, пока персонаж тот же.
    askSets(k, search, about) {
      if (!base || job || setsKey === k) return;
      setsKey = k; sets = null;
      const source = (id) => { const item = search.item(id), q = results.get(item)?.quality; return { ...toEnglish(item), ...(q ? { quality: q } : {}) }; };
      // Комплекты помним по содержимому вещей: под тем же номером может лежать уже перекованная.
      setsWanted = { key: k, search: search.start(), source, mark: (id) => idOf(search.item(id)), ask: null, answers: undefined, about };
      run();
    },
    // Персонаж сменился, а движок ещё отвечает на прошлый вопрос: старым числам уже не верим.
    sets: () => (job ? null : sets),
    // Посчитаны ли все эти вещи. Общего settled ждать незачем: в истории есть и те, что на ответ не влияют.
    counted: (list) => !!base && !job && list.every((s) => results.has(s)),
    settled: () => !!base && !job && items.every((s) => results.has(s)),
    room: () => (job ? null : room),
    roomBusy: () => !!job || !!roomWanted,
    askTree() { if (!tree && !treeWanted) { treeWanted = true; run(); } },
    tree: () => (!job && tree && (tree.error || !tree.rest.length) ? tree : null),
    // way: направление, start: { chart, search } из route.js. Переключили направление, не дождавшись ответа: считаем новое.
    askWay(way, start) { if (base && !job && !ways?.error && !ways?.found[way] && wayWanted?.way !== way) { wayWanted = { way, start, ask: null, answers: undefined }; run(); } },
    way: (way) => (job || !ways ? null : ways.error ? { error: ways.error } : ways.found[way] || null),
    // Дерево вокруг взятого с пользой каждого узла: его рисует окно.
    around: () => (job || !ways?.map ? null : ways),
    wayProgress: () => (wayWanted?.part ? wayWanted.part : null),
    askGems() { if (base && !job && !gems && !gemsWanted) { gemsWanted = true; run(); } },
    map: () => map,
    gemLevels: () => (!job && base ? gems0 : null),
    gems: () => (!job && gems && !gemsWanted ? gems : null),
    get: (item) => (!job && results.get(item)) || null,
    numbers,
    state: () => ({ ready: !!base && !job, base: job ? null : base, detail: job ? null : detail, used: job || !base ? null : used, plant: job || !base ? null : plant, marked: job || !base ? null : marked, wornMissed: job ? {} : wornMissed, skill, skills, problem, busy: !!job || (!base && !problem && !!key) }),
    stop: () => c?.stop(),
  };
}

module.exports = { idOf, createExact, weigh, weighBoth, gain, findEngine, client, readSwap, matches, toEnglish, PLACES };
