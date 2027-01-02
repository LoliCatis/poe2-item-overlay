"use strict";
// Насколько данные о персонаже свежие и что игрок поправил сам. Знаем файл Path of Building, уровень из журнала игры
// (gamelog.js) и то, что сказал игрок. Поэтому «в файле нет» и «не взято» здесь разные вещи.
const ELEMENTS = ["fire", "cold", "lightning", "chaos"], STATS = ["level", "life", "mana", "spirit", "str", "dex", "int"];
const NAMES = { level: "Уровень", life: "Здоровье", mana: "Мана", spirit: "Дух", str: "Сила", dex: "Ловкость", int: "Интеллект", fire: "Огонь", cold: "Холод", lightning: "Молния", chaos: "Хаос" };
const fresh = require("./fresh");
const SHEET = ["fire", "cold", "lightning", "chaos"]; // что просим сверить с окном персонажа
const CAP = 75;
const plain = (x) => !!x && typeof x === "object" && !Array.isArray(x);

// Слепок файла: по нему видно, что изменил новый импорт. Стихии храним без штрафа кампании, он в разных файлах бывает разный.
function snapshot(b, worn) {
  const out = { file: b.file, time: b.time, changed: b.time };
  for (const k of STATS) out[k] = b[k] ?? null;
  for (const k of ELEMENTS) out[k] = b[k] == null ? null : b[k] - (k === "chaos" ? 0 : b.penalty);
  out.nodes = b.talents?.nodes || [];
  out.worn = worn.map((w) => ({ place: w.place, slot: w.slot, name: w.name, key: JSON.stringify([w.pobName || w.name, w.mods.map((m) => [m.ref, m.value])]) }));
  return out;
}
const content = ({ file, time, changed, worn, ...rest }) => JSON.stringify([rest, worn.map((w) => [w.place, w.key]).sort()]);
// Файл пересохранили, а персонаж в нём прежний: данные от этого не посвежели.
function step(rec = {}, snap) {
  const { now } = rec;
  if (!now) return { ...rec, now: snap, was: null };
  if (now.file === snap.file && now.time === snap.time) return rec;
  if (content(now) === content(snap)) return { ...rec, now: { ...snap, changed: now.changed } };
  return { ...rec, was: now, now: snap };
}
function diff(was, now, { penalty, rewards, slots = {} }) {
  if (!was || !now) return null;
  const rows = [...STATS, ...ELEMENTS].filter((k) => was[k] != null && now[k] != null && was[k] !== now[k]).map((k) => {
    const shift = ELEMENTS.includes(k) && k !== "chaos" ? penalty : 0;
    return { key: k, name: NAMES[k], from: was[k] + shift, to: now[k] + shift, unit: ELEMENTS.includes(k) ? "%" : "" };
  });
  const names = new Map(rewards.map((r) => [r.id, r.name])), fresh = now.nodes.filter((n) => !was.nodes.includes(n)), gone = was.nodes.filter((n) => !now.nodes.includes(n));
  const at = (s, p) => s.worn.find((w) => w.place === p), places = [...new Set([...was.worn, ...now.worn].map((w) => w.place))];
  const items = places.filter((p) => at(was, p)?.key !== at(now, p)?.key).map((p) => ({ place: p, slot: (at(now, p) || at(was, p)).slot, from: at(was, p)?.name || "", to: at(now, p)?.name || "" }));
  return { from: was.changed, to: now.changed, rows, items, rewards: fresh.filter((n) => names.has(n)).map((n) => names.get(n)),
    talents: { added: fresh.filter((n) => !names.has(n)).length, removed: gone.filter((n) => !names.has(n)).length } };
}

// Числа из окна персонажа против расчёта. caps: то же сопротивление с пределом, игра может показать и его.
function compare(game, calc, caps, rewards, stage) {
  const rows = SHEET.filter((k) => Number.isFinite(game?.[k]) && Number.isFinite(calc[k])).map((key) => {
    const have = Math.round(calc[key]), seen = game[key], d = seen - have, row = { key, name: NAMES[key], game: seen, calc: have };
    if (!d) return { ...row, state: "ok" };
    // Игра показала сам предел: сколько сверх него, по этому числу не узнать.
    const limit = have > caps[key] ? caps[key] : CAP;
    if (have !== limit && seen === limit) return { ...row, state: "capped", limit, text: `${limit}% это предел, сколько сверх него, не видно. Впиши полное число, без предела` };
    const add = rewards.filter((r) => r.state === "verification_required").flatMap((r) => (r.picks || [{ id: 0, resist: r.resist }]).map((p) => ({ ...r, pick: p.id, gives: p.resist }))).find((r) => r.gives?.[key] === d);
    const drop = rewards.find((r) => r.state === "user_confirmed" && r.resist?.[key] === -d);
    return { ...row, state: "off", ...(add ? { add: { id: add.id, name: add.name, pick: add.pick } } : drop ? { drop: { id: drop.id, name: drop.name } } : {}) };
  });
  // Все три стихии разошлись на десять: это не награды, а штраф после кампании.
  const shift = ["fire", "cold", "lightning"].map((k) => rows.find((r) => r.key === k)).map((r) => (r?.state === "off" ? r.game - r.calc : null));
  const wrong = stage === "leveling" ? -10 : 10;
  return { rows, stage: shift.every((n) => n === wrong), ok: rows.length > 0 && rows.every((r) => r.state === "ok"), capped: rows.some((r) => r.state === "capped") && rows.every((r) => r.state !== "off"), full: rows.length === SHEET.length && rows.every((r) => r.state === "ok") };
}

// Запись одного персонажа из sync.json. Файл могли поправить руками.
function cleanRecord(raw, rewardIds) {
  const snap = (s) => (plain(s) && Number.isFinite(s.time) && Number.isFinite(s.changed) && Array.isArray(s.nodes) && Array.isArray(s.worn) && s.worn.every((w) => plain(w) && typeof w.place === "string" && typeof w.key === "string") ? s : null);
  const now = snap(raw?.now), at = {}, game = {};
  for (const id of rewardIds) if (Number.isFinite(raw?.at?.[id])) at[id] = raw.at[id];
  for (const k of SHEET) if (Number.isFinite(raw?.check?.game?.[k])) game[k] = raw.check.game[k];
  return { now, was: now && snap(raw.was), at, no: rewardIds.filter((id) => Array.isArray(raw?.no) && raw.no.includes(id)),
    check: Object.keys(game).length && Number.isFinite(raw.check.at) ? { at: raw.check.at, key: String(raw.check.key || ""), game } : null, scan: fresh.clean(raw?.scan) };
}
// Что игрок ввёл из окна персонажа.
function readGame(raw) {
  const out = {};
  for (const k of SHEET) { const v = raw?.[k] === "" || raw?.[k] == null ? NaN : Number(raw[k]); if (Number.isFinite(v)) out[k] = Math.max(-200, Math.min(300, Math.round(v))); }
  return Object.keys(out).length ? out : null;
}
module.exports = { NAMES, SHEET, snapshot, step, diff, compare, cleanRecord, readGame };
