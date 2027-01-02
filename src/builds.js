"use strict";
// Список билдов: сам персонаж, гайды и свои. Билд решает, чьими глазами смотреть на вещь и что в ней важно.
// Персонажа, отмеченные вещи и историю он не трогает: они одни на всех.
const { GUIDES } = require("./build");
const { weighBoth, gain } = require("./exact");

// Настройки советов, свои у каждого билда.
const PREFS = ["aim", "custom", "mixId", "skill", "min", "risk", "keep", "pins", "hold"];
const LIMIT = 12, NAME = 60;
const prefs = (p) => Object.fromEntries(PREFS.map((k) => [k, p[k]]));
const exists = (p, id) => id === "me" || !!GUIDES[id] || p.own.some((b) => b.id === id);
const title = (p, id = p.target) => (id === "me" ? "Мой персонаж" : GUIDES[id]?.title || p.own.find((b) => b.id === id)?.name || "");
// Настройки выбранного билда лежат прямо в профиле, остальных в kept.
const prefsOf = (p, id) => (id === p.target ? prefs(p) : p.kept[id] || { ...prefs(p), skill: "" });

// clean чистит настройки так же, как весь профиль: файл могли поправить руками.
function cleanBuilds(raw, clean) {
  const own = [];
  for (const b of Array.isArray(raw?.own) ? raw.own : []) {
    const name = typeof b?.name === "string" ? b.name.trim().slice(0, NAME) : "";
    if (!name || !/^b\d+$/.test(b.id) || own.some((x) => x.id === b.id) || own.length === LIMIT) continue;
    own.push({ id: b.id, name, file: typeof b.file === "string" ? b.file : "" });
  }
  const target = exists({ own }, raw?.target) ? raw.target : "me", kept = {};
  for (const [id, x] of Object.entries(raw?.kept && typeof raw.kept === "object" ? raw.kept : {})) if (exists({ own }, id) && id !== target && x && typeof x === "object") kept[id] = prefs(clean(x));
  return { own, target, kept };
}
function choose(p, id) {
  if (!exists(p, id) || id === p.target) return p;
  const { [id]: gone, ...rest } = p.kept;
  return { ...p, ...prefsOf(p, id), target: id, kept: { ...rest, [p.target]: prefs(p) } };
}
function add(p, name, file = "") {
  if (p.own.length >= LIMIT) return { error: `Билдов может быть не больше ${LIMIT}. Удали ненужный` };
  const same = file && p.own.find((b) => b.file === file);
  if (same) return { error: `Этот билд уже есть: «${same.name}»` };
  const id = `b${Math.max(0, ...p.own.map((b) => Number(b.id.slice(1)))) + 1}`;
  return { id, profile: { ...p, own: [...p.own, { id, name: name.trim().slice(0, NAME) || "Билд", file }], kept: { ...p.kept, [id]: { ...prefs(p), ...(file ? { skill: "", pins: [], hold: [] } : {}) } } } };
}
const rename = (p, id, name) => (name?.trim() ? { ...p, own: p.own.map((b) => (b.id === id ? { ...b, name: name.trim().slice(0, NAME) } : b)) } : p);
function remove(p, id) {
  if (!p.own.some((b) => b.id === id)) return p;
  const next = p.target === id ? choose(p, "me") : p, { [id]: gone, ...kept } = next.kept;
  return { ...next, own: next.own.filter((b) => b.id !== id), kept };
}

// --- Вещь для других билдов ---
// Отдельный движок по очереди загружает каждый свой билд и примеряет все просмотренные вещи. Персонаж при этом остаётся в главном.
// Движок занимает много памяти, поэтому без дела он закрывается.
const IDLE = 120e3;
function createOthers(exact, { idle = IDLE } = {}) {
  let list = [], items = [], engine = null, now = null, timer = null;
  const done = new Map(); // билд -> вещь -> ответ движка
  const failed = new Map();
  const left = (b) => !failed.has(b.key) && items.some((i) => !done.get(b.key)?.has(i));
  function step() {
    if (now) {
      const got = done.get(now.key) || new Map(), s = exact.state();
      for (const i of items) { const e = exact.get(i); if (e) got.set(i, e); }
      done.set(now.key, got);
      if (s.problem) failed.set(now.key, s.problem);
    }
    const next = engine && ((now && list.includes(now) && left(now) && now) || list.find(left));
    if (!next) {
      // Отсчёт идёт от последнего дела: окно зовёт сюда каждые три секунды и продлевать его не должно.
      if (!now || (timer && list.length)) return;
      clearTimeout(timer);
      timer = setTimeout(() => { timer = null; now = null; exact.stop(); exact.update(null); }, list.length ? idle : 0);
      timer.unref?.();
      return;
    }
    clearTimeout(timer);
    timer = null;
    // После поломки прежний процесс уже закрыт: следующий билд начинаем с чистого листа.
    if (now && failed.has(now.key)) exact.update(null);
    now = next;
    exact.update(engine, { file: next.file, time: next.time, penalty: next.penalty, worn: {}, skills: next.skill ? [next.skill] : [], read: next.read }, items);
  }
  return {
    // builds: { id, name, file, time, penalty, skill, focus, min, read, filled }. filled: места, где в билде лежит вещь.
    update(where, builds, all) {
      engine = where;
      items = all;
      list = builds.map((b) => ({ ...b, key: JSON.stringify([b.file, b.time, b.penalty, b.skill]) }));
      for (const m of [done, failed]) for (const k of m.keys()) if (!list.some((b) => b.key === k)) m.delete(k);
      for (const got of done.values()) for (const i of got.keys()) if (!items.includes(i)) got.delete(i);
      if (now) now = list.find((b) => b.key === now.key) || now;
      step();
    },
    step,
    // Что вещь даст каждому билду на лучшем для неё месте. Билды, где её ещё не посчитали, пропускаем.
    of: (item) => list.map((b) => {
      const r = done.get(b.key)?.get(item);
      if (!r || r.error || !r.places?.length) return null;
      // На пустом месте лучше станет от любой вещи, это не повод её хранить. Сравниваем с надетым, если есть с чем.
      const taken = b.filled ? r.places.filter((e) => b.filled.includes(e.place)) : r.places;
      const all = (taken.length ? taken : r.places).map((e) => ({ e, ...weighBoth(e, b.focus, b.min) })).sort((x, y) => RANK.indexOf(x.kind) - RANK.indexOf(y.kind) || gain(y.e, b.focus) - gain(x.e, b.focus));
      const { e, kind } = all[0];
      return { id: b.id, name: b.name, kind, free: !taken.length, damage: e.damage, life: e.life, broken: e.broken, sure: r.exact && !r.missed.length };
    }).filter(Boolean),
    state: () => ({ busy: !!engine && list.some(left), failed: list.filter((b) => failed.has(b.key)).map((b) => b.id) }),
  };
}
const RANK = ["better", "trade", "same", "worse", "breaks"];

module.exports = { PREFS, cleanBuilds, choose, add, rename, remove, title, prefsOf, createOthers };
