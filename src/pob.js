"use strict";
// Читает персонажа из файла, который сохраняет Path of Building (PoE2).
// Формат сверен с настоящим файлом PoB, см. test/pob-sample.xml.
const fs = require("fs");
const path = require("path");
const WEAPONS = require("./data/weapons.json");
const { isMartial } = require("./places");
const { takeMod, slotOf, jewelBase, RARITY } = require("./item");

const WEAPON_NAMES = Object.keys(WEAPONS).sort((a, b) => b.length - a.length);

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decode = (s) => s.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, d, h, n) =>
  d || h ? String.fromCodePoint(d ? +d : parseInt(h, 16)) : ENT[n] ?? all);
const attrs = (s) => Object.fromEntries([...s.matchAll(/([\w:]+)="([^"]*)"/g)].map((m) => [m[1], decode(m[2])]));
const tags = (xml, name) => [...xml.matchAll(new RegExp(`<${name}\\b([^>]*?)/?>`, "g"))].map((m) => attrs(m[1]));

// «{range:0.25}+(16-20)% to Cold Resistance» -> «+17% to Cold Resistance»
function plainLine(raw) {
  const range = parseFloat((raw.match(/\{range:([\d.]+)/) || [])[1] ?? "0.5");
  return raw.replace(/\{[^}]*\}/g, "").replace(/\((-?[\d.]+)-(-?[\d.]+)\)/g, (_, a, b) => {
    const v = +a + range * (+b - +a);
    return String(/\./.test(a + b) ? Math.round(v * 100) / 100 : Math.round(v));
  }).trim();
}

// Урона оружия в файле нет, считаем его так же, как сам PoB: основа, его свойства и качество.
function weaponProps(base, mods, quality) {
  const b = WEAPONS[base];
  if (!b) return {};
  const sum = (ref, i) => mods.filter((m) => m.ref === ref).reduce((n, m) => n + (i == null ? m.value : m.values[i] ?? m.value), 0);
  const pair = (kind, [lo, hi] = [0, 0], scale = 1) => (Math.round((lo + sum(`Adds # to # ${kind} Damage`, 0)) * scale) + Math.round((hi + sum(`Adds # to # ${kind} Damage`, 1)) * scale)) / 2;
  return {
    phys: pair("Physical", b.phys, (1 + sum("#% increased Physical Damage") / 100) * (1 + quality / 100)),
    ele: ["Fire", "Cold", "Lightning"].reduce((n, kind) => n + pair(kind), 0) + b.ele.reduce((n, [lo, hi]) => n + (lo + hi) / 2, 0),
    ...(b.chaos || sum("Adds # to # Chaos Damage") ? { chaos: pair("Chaos", b.chaos) } : {}),
    aps: Math.round(b.aps * (1 + sum("#% increased Attack Speed") / 100) * 100) / 100,
  };
}

function parsePobItem(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const start = lines.findIndex((l) => l.startsWith("Rarity: "));
  if (start < 0) return null;
  const word = lines[start].slice(8).toLowerCase();
  const names = [];
  let i = start + 1;
  while (i < lines.length && !/^[A-Z][\w ]*: /.test(lines[i])) names.push(lines[i++]);
  const base = names[names.length - 1] || "";
  const item = {
    itemClass: "", rarity: RARITY[word[0]?.toUpperCase() + word.slice(1)] || "other",
    slot: slotOf("", base), name: names[0] || "", base: names.length > 1 ? base : "",
    props: {}, requires: {}, mods: [], unknown: [], unidentified: false,
  };
  const KEYS = { Armour: "armour", Evasion: "evasion", "Energy Shield": "es", "Item Level": "ilvl" };
  let quality = 0;
  let inMods = false;
  const rows = [], fromRune = [];
  for (; i < lines.length; i++) {
    if (!inMods) {
      const m = lines[i].match(/^([\w ]+): (.*)$/);
      if (m && KEYS[m[1]]) item.props[KEYS[m[1]]] = parseFloat(m[2]);
      if (m && m[1] === "Sockets") item.sockets = (m[2].match(/S/g) || []).length;
      if (m && m[1] === "Rune" && m[2] !== "None") (item.runes ||= []).push(m[2]);
      if (m && m[1] === "Quality") quality = parseFloat(m[2]) || 0;
      if (/^Implicits: \d/.test(lines[i])) inMods = true;
      continue;
    }
    if (!lines[i].includes("{disabled}")) { rows.push(plainLine(lines[i])); fromRune.push(lines[i].includes("{rune}")); }
  }
  for (let k = 0; k < rows.length; k++) {
    const { hit, used } = takeMod(rows, k);
    if (hit) item.mods.push(fromRune[k] ? { ...hit, rune: true } : hit);
    else if (/\d/.test(rows[k])) item.unknown.push(rows[k]);
    k += used - 1;
  }
  // Гнёзда PoB пишет, только когда они есть, а пустые руны не называет.
  item.sockets ||= 0; item.runes ||= [];
  if (quality) item.props.quality = quality;
  // Основу ищем и внутри имени: у волшебных вещей она там.
  if (isMartial(item.slot)) Object.assign(item.props, weaponProps(WEAPON_NAMES.find((b) => base.includes(b)), item.mods, quality));
  return item;
}

// Камни включённого набора: умение, его уровень и поддержки. Группа без умения никому не нужна.
function skillsOf(xml) {
  const active = (tags(xml, "Skills")[0] || {}).activeSkillSet, sets = [...xml.matchAll(/<SkillSet\b([^>]*)>([\s\S]*?)<\/SkillSet>/g)].map((m) => ({ ...attrs(m[1]), body: m[2] }));
  const body = (sets.find((s) => s.id === active) || sets[0])?.body || "";
  return [...body.matchAll(/<Skill\b([^>]*[^/])>([\s\S]*?)<\/Skill>/g)].filter((m) => attrs(m[1]).enabled !== "false").map((m) => tags(m[2], "Gem").filter((g) => g.nameSpec && g.enabled !== "false"))
    .map(([main, ...rest]) => main && { name: main.nameSpec, level: parseInt(main.level, 10) || 0, supports: rest.map((g) => g.nameSpec) }).filter(Boolean);
}
function penaltyOf(xml) {
  const active = (tags(xml, "Config")[0] || {}).activeConfigSet;
  const sets = [...xml.matchAll(/<ConfigSet\b([^>]*)>([\s\S]*?)<\/ConfigSet>/g)].map((m) => ({ ...attrs(m[1]), body: m[2] }));
  const set = sets.find((s) => s.id === active) || sets[0];
  const input = set && tags(set.body, "Input").find((i) => i.name === "resistancePenalty");
  return input && Number.isFinite(parseFloat(input.number)) ? parseFloat(input.number) : -60;
}

function parseBuild(xml) {
  // PoB пишет файл не за один раз: недописанный не трогаем.
  if (!/<PathOfBuilding2[\s>]/.test(xml) || !/<\/PathOfBuilding2>\s*$/.test(xml)) return null;
  const build = tags(xml, "Build")[0] || {}, hash = (tags(xml, "Import")[0] || {}).lastCharacterHash || "";
  const stat = {};
  for (const s of tags(xml, "PlayerStat")) stat[s.stat] = parseFloat(s.value);
  const int = (k) => (Number.isFinite(stat[k]) ? Math.round(stat[k]) : null);
  const resist = (k) => (int(`${k}Resist`) === null ? null : int(`${k}Resist`) + (int(`${k}ResistOverCap`) || 0));

  const items = {};
  for (const m of xml.matchAll(/<Item\b([^>]*)>([\s\S]*?)<\/Item>/g)) {
    items[attrs(m[1]).id] = parsePobItem(decode(m[2].replace(/<ModRange[^>]*>/g, "")));
  }
  const active = (tags(xml, "Items")[0] || {}).activeItemSet;
  const sets = [...xml.matchAll(/<ItemSet\b([^>]*)>([\s\S]*?)<\/ItemSet>/g)].map((m) => ({ ...attrs(m[1]), body: m[2] }));
  const set = sets.find((s) => s.id === active) || sets[0];
  const worn = [], unread = [];
  if (set) {
    const suffix = { 2: " Swap", 3: " Set 3" }[set.weaponSet] || "";
    for (const s of tags(set.body, "Slot")) {
      const weapon = s.name.match(/^Weapon \d(.*)$/);
      if (weapon && weapon[1] !== suffix) continue;
      const item = items[s.itemId];
      const place = weapon ? s.name.slice(0, 8) : s.name;
      if (item && item.slot && item.slot !== "jewel") worn.push({ ...item, place });
      else if (+s.itemId) unread.push(place); // вещь есть, а что это, не понял: место не свободно
    }
  }
  // Самоцветы PoB хранит не с вещами, а в самом дереве.
  const trees = [...xml.matchAll(/<Spec\b([^>]*)>([\s\S]*?)<\/Spec>/g)].map((m) => ({ ...attrs(m[1]), body: m[2] }));
  const tree = trees[(parseInt((tags(xml, "Tree")[0] || {}).activeSpec, 10) || 1) - 1];
  for (const s of tags(tree?.body || "", "Socket")) {
    const item = items[s.itemId];
    if (item && jewelBase(item.base || item.name)) worn.push({ ...item, slot: "jewel", place: `Jewel ${s.nodeId}` });
  }
  return {
    level: parseInt(build.level, 10) || null,
    className: build.ascendClassName && build.ascendClassName !== "None" ? build.ascendClassName : build.className || "",
    str: int("Str"), dex: int("Dex"), int: int("Int"),
    fire: resist("Fire"), cold: resist("Cold"), lightning: resist("Lightning"), chaos: resist("Chaos"),
    life: int("Life"), mana: int("Mana"), spirit: int("Spirit"), evade: int("EvadeChance"),
    // Штраф к стихиям, с которым PoB посчитал файл. Без записи это −60%, как после кампании.
    penalty: penaltyOf(xml),
    setTitle: sets.length > 1 ? set.title || `№ ${sets.indexOf(set) + 1}` : "",
    imported: !!hash,
    // Кто это. Для импорта это отпечаток имени персонажа, он не зависит от имени и места файла.
    who: hash ? `игрок:${hash}` : "",
    worn, unread,
    skills: skillsOf(xml),
    // Взятые узлы дерева: по ним видно и награды кампании. picks: что выбрано там, где есть выбор.
    talents: tree ? { tree: tree.treeVersion || "", nodes: (tree.nodes || "").split(",").filter(Boolean).map(Number), picks: Object.fromEntries(tags(tree.body, "VariantOverride").map((v) => [v.nodeId, Number(v.effectId)])) } : null,
  };
}

// Все сохранённые билды: сначала импортированные персонажи, потом свежие.
function listBuilds(folders) {
  const found = new Map();
  const walk = (dir, depth) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory() && depth < 3) walk(full, depth + 1);
      else if (e.isFile() && /\.xml$/i.test(e.name)) {
        try {
          const time = fs.statSync(full).mtimeMs;
          found.set(full, { file: full, name: e.name.replace(/\.xml$/i, ""), time });
        } catch { /* файл исчез, пока смотрели */ }
      }
    }
  };
  folders.forEach((f) => walk(f, 0));
  return [...found.values()].sort((a, b) => b.time - a.time);
}

// Где Path of Building хранит билды: рядом с собой, если он переносной, или в папке из своих настроек.
function buildFolders(root) {
  const out = [];
  let entries = [];
  try { entries = fs.readdirSync(root, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    const dir = path.join(root, e.name);
    out.push(path.join(dir, "Builds"), ...savePath(dir));
  }
  return out;
}
function savePath(dir) {
  try {
    const misc = fs.readFileSync(path.join(dir, "Settings.xml"), "utf8").match(/<Misc\b[^>]*?\bbuildPath="([^"]+)"/);
    return misc ? [decode(misc[1])] : [];
  } catch { return []; }
}

// Билд без вещей не персонаж: его цифры только запутают.
function pickBuild(list, read, chosenFile) {
  const chosen = list.find((e) => e.file === chosenFile);
  const all = (chosen ? [chosen] : list).map(read).filter(Boolean);
  const full = all.filter((b) => b.worn.length);
  // Чужой гайд за персонажа не выдаём: такой билд берём, только если его выбрали руками.
  const build = (chosen ? full : full.filter((b) => b.imported))[0] || null;
  return { build, empty: full.length ? "" : all[0]?.name || "", foreign: build || !full.length ? "" : full[0].name };
}

module.exports = { parseBuild, parsePobItem, listBuilds, buildFolders, savePath, pickBuild };
