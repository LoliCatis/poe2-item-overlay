"use strict";
// Журнал игры Client.txt: только чтение и с ведома игрока, об этом сказано в окне. Берём три вещи: новый уровень своего персонажа,
// что этот уровень взят уже на карте, и сброс талантов. Чат, чужие имена и остальные строки нигде не храним.
// Своего узнаём по отпечатку имени, который Path of Building пишет в файл, поэтому имя игрока нам знать не нужно.
const fsp = require("fs/promises");
const path = require("path");
const crypto = require("crypto");

const LINE = /^(\d{4})\/(\d\d)\/(\d\d) (\d\d):(\d\d):(\d\d) \d+ [\da-f]+ \[[A-Z]+ \S+ \d+\] (.*)$/i;
const HEAD = /^(\d{4})\/(\d\d)\/(\d\d) (\d\d):(\d\d):(\d\d) /m;
// «: Имя (Класс) достигает 70 уровня». Чат начинается с имени или знака канала, а не с двоеточия, поэтому подделать строку нельзя.
const REACHED = /^: ([^\s:(（]+) ?[(（][^)）]*[)）](.*)$/, LEVEL = /уров|level|stufe|niveau|n[ií]vel|レベル|레벨|級|级|เลเวล/i;
const RESET = /^: Ваши пассивные умения были возвращены/;
const ON_MAP = /^Map(?!Hideout)/; // убежища открывают и до карт
const PART = 1 << 20, PEEK = 1 << 16;

const print = (name) => crypto.createHash("sha1").update(name).digest("hex");
const time = (m) => new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime(); // время в журнале местное

// Что нового в строке. state.map: где персонаж сейчас, на карте или нет. Строки «вошёл таким-то» в журнале нет,
// поэтому карте верим, только когда на ней взял уровень именно свой персонаж.
function read(line, who, state) {
  if (line.includes("LOG FILE OPENING")) { state.map = false; return null; }
  const m = line.match(LINE);
  if (!m) return null;
  const text = m[7], area = text.match(/^Generating level \d+ area "([^"]+)"/);
  if (area) { state.map = ON_MAP.test(area[1]); return null; }
  if (!text.startsWith(": ")) return null;
  if (RESET.test(text)) return { reset: time(m) };
  const up = text.match(REACHED), nums = up && LEVEL.test(up[2]) ? up[2].match(/\d+/g) : null;
  if (nums?.length !== 1 || +nums[0] < 1 || +nums[0] > 100 || print(up[1]) !== who) return null;
  return { level: +nums[0], at: time(m), map: !!state.map };
}

// Журнал растёт месяцами до сотен мегабайт. Строки идут по времени, поэтому место, с которого читать, ищем делением пополам.
async function startAt(file, size, since) {
  let lo = 0, hi = size;
  const buf = Buffer.alloc(PEEK);
  while (hi - lo > PEEK) {
    const mid = Math.floor((lo + hi) / 2), { bytesRead } = await file.read(buf, 0, PEEK, mid), m = buf.toString("utf8", 0, bytesRead).match(HEAD);
    if (m && time(m) < since) lo = mid; else hi = mid;
  }
  return lo;
}

// Следит за одним персонажем. found получает { level, at, map } или { reset } и отпечаток того, о ком это.
function createLog({ locate, found, log = () => {} }) {
  let want = null, file = "", pos = 0, rest = Buffer.alloc(0), state = {}, busy = false, lookedAt = -Infinity, error = "", odd = false;
  const restart = () => { pos = -1; rest = Buffer.alloc(0); state = {}; };
  async function tick() {
    if (busy || !want) return;
    busy = true;
    const mine = want;
    try {
      if (!file) {
        if (Date.now() - lookedAt < 60e3) return;
        lookedAt = Date.now();
        const next = mine.file || await locate();
        if (want !== mine) return;
        file = next; restart();
        if (!file) return;
      }
      const f = await fsp.open(file, "r");
      try {
        // Размер спрашиваем у открытого файла: в папке у файла, который пишет игра, он отстаёт.
        const { size } = await f.stat();
        if (size < pos) restart();
        if (pos < 0) { const from = await startAt(f, size, mine.since), alien = size > 0 && !(await lastOf(file)); if (want !== mine) return; pos = from; odd = alien; }
        const buf = Buffer.alloc(Math.min(PART, Math.max(0, size - pos)));
        while (pos < size && want === mine) {
          const { bytesRead } = await f.read(buf, 0, Math.min(buf.length, size - pos), pos);
          if (!bytesRead || want !== mine) break; // пока читали, персонаж сменился
          pos += bytesRead;
          const all = Buffer.concat([rest, buf.subarray(0, bytesRead)]), end = all.lastIndexOf(10) + 1;
          rest = all.length - end > PART ? Buffer.alloc(0) : Buffer.from(all.subarray(end));
          for (const line of all.toString("utf8", 0, end).split(/\r?\n/)) {
            const r = read(line, mine.who, state);
            if (r && (r.at || r.reset) >= mine.since && want === mine) found(r, mine.who);
          }
        }
        error = "";
      } finally { await f.close(); }
    } catch (e) {
      // Диск пропал или игру перенесли: прочитанное остаётся, а файл поищем снова.
      if (error !== e.code) log({ gamelog: e.code || e.message });
      error = e.code || e.message; file = "";
    } finally { busy = false; }
  }
  return {
    tick,
    // next: { who, since, file } или null, когда читать не надо.
    watch(next) {
      if (JSON.stringify(next) === JSON.stringify(want)) return;
      if (!next || next.file !== want?.file) { file = ""; lookedAt = -Infinity; }
      want = next; restart();
    },
    state: () => ({ on: !!want, file, error, odd: !!file && odd }), // odd: файл есть, но это не журнал игры
  };
}

const GAMES = ["Path of Exile 2", "PathOfExile2"];
// Где лежит игра: папки верхнего уровня каждого диска и обычные места Steam, Epic и отдельной установки. Вглубь не ходим.
async function findLog(roots) {
  const logs = new Set();
  for (const root of roots) {
    let dirs;
    try { dirs = (await fsp.readdir(root, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => path.join(root, e.name)); } catch { continue; }
    for (const dir of [root, ...dirs]) for (const inner of ["", "Steam", "Grinding Gear Games", "Epic Games"]) for (const lib of ["", path.join("steamapps", "common")]) for (const game of GAMES) logs.add(path.join(dir, inner, lib, game, "logs", "Client.txt"));
  }
  // Копий игры бывает несколько: нужна та, в журнале которой последняя запись самая свежая.
  const dated = await Promise.all([...logs].map(async (file) => ({ file, at: await lastOf(file) })));
  return dated.filter((x) => x.at > 0).sort((a, b) => b.at - a.at)[0]?.file || "";
}
async function lastOf(file) {
  let f;
  try { f = await fsp.open(file, "r"); } catch { return 0; }
  try {
    const { size } = await f.stat(), buf = Buffer.alloc(Math.min(PEEK, size)), { bytesRead } = await f.read(buf, 0, buf.length, size - buf.length);
    const all = [...buf.toString("utf8", 0, bytesRead).matchAll(new RegExp(HEAD.source, "gm"))];
    return all.length ? time(all.at(-1)) : 0;
  } catch { return 0; } finally { await f.close(); }
}

// Запись о персонаже в profile.json. no: уровень, которому игрок не поверил. stay: этап по журналу не менять. moved: когда сменили сами.
function cleanGrown(raw) {
  const out = {};
  for (const [who, g] of Object.entries(raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {})) {
    const level = (n) => (Number.isInteger(n) && n >= 1 && n <= 100 ? n : 0);
    if (!g || typeof g !== "object" || !level(g.level)) continue;
    out[who] = { level: g.level, at: Number.isFinite(g.at) ? g.at : 0, no: level(g.no), stay: g.stay === true, moved: Number.isFinite(g.moved) ? g.moved : 0 };
  }
  return out;
}
module.exports = { read, print, createLog, findLog, cleanGrown };
