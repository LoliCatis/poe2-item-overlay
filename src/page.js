"use strict";
// Страница поиска, которую игрок скопировал в браузере целиком (Ctrl+A, Ctrl+C). Только текст из буфера: сайт программа не открывает и не читает.
// Каждую вещь переписываем так, как её копирует игра, дальше работает обычный разбор.
const UNIQUES = new Set(Object.keys(require("./data/uniques.json")));
// Слово под именем вещи и класс, под которым её знает игра.
const KINDS = { Ring: "Rings", Amulet: "Amulets", Belt: "Belts", Quiver: "Quivers", Bow: "Bows", "Body Armour": "Body Armours", Helmet: "Helmets", Gloves: "Gloves", Boots: "Boots", Jewel: "Jewels", Shield: "Shields", Buckler: "Bucklers", Focus: "Foci", Wand: "Wands", Staff: "Staves", Sceptre: "Sceptres", Crossbow: "Crossbows", Spear: "Spears", Quarterstaff: "Quarterstaves", Talisman: "Talismans", Flail: "Flails", Dagger: "Daggers", Claw: "Claws",
  "One Hand Mace": "One Hand Maces", "Two Hand Mace": "Two Hand Maces", "One Hand Sword": "One Hand Swords", "Two Hand Sword": "Two Hand Swords", "One Hand Axe": "One Hand Axes", "Two Hand Axe": "Two Hand Axes", Charm: "Charms", "Life Flask": "Life Flasks", "Mana Flask": "Mana Flasks" };
const LEVEL = /^Item Level:\s*\d/i, LABEL = /^[A-Z][A-Za-z ()]{2,40}:/;
// Где кончаются свойства вещи и начинаются подсчёты сайта, цена и продавец.
const END = /^(Sum:|[~-]\s?(b\/o|price)\b|DPS\b|(Physical|Elemental|Chaos) DPS|Asking Price|Exact Price|Fixed Price|Fee:|listed\b|Travel to|Ignore Player|Whisper|Offline|Online|Acc:)|^[+-]?[\d.,]+%?\s+total\b|#\d{3,5}\b/i;
const STATE = /^((Twice )?Corrupted|Mirrored|Sanctified|Unidentified)$/i;
// Слева от свойства сайт ставит ступень: P6, S3.
const TIER = /^[PS]\d{1,2}$/, LED = /^[PS]\d{1,2}[\s]+(?=\S)|^[PS]\d{1,2}(?=[+\-A-Z])/;
const NOISE = /^(Travel to|Ignore Player|Whisper|listed\b|Fee:|Asking Price|Acc:|Showing \d|Show |Hide |Search|Clear|Activate|Offline|Online|Copy|In demand|Item is in demand|\d+\s*[x×])|#\d{3,5}\b/i;

const isPage = (text) => !/^\s*(Item Class|Класс предмета):/m.test(text) && /^\s*Item Level:\s*\d/im.test(text) && /(~|-)\s?(b\/o|price)\b|^\s*Showing \d+ results|Asking Price/im.test(text);

// Требования бывают в одну строку без двоеточия или столбиком под словом «Requirements:». Пишем их так, как игра.
function asks(lines) {
  for (let i = 0; i < lines.length; i++) {
    if (/^Requires?:?\s+(Level\s+)?\d/i.test(lines[i])) { lines[i] = `Requires: ${lines[i].replace(/^Requires?:?\s+/i, "")}`; continue; }
    if (!/^(Requirements|Requires):?$/i.test(lines[i])) continue;
    const got = [];
    for (let m; (m = /^(Level|Str|Dex|Int)[a-z]*:?\s*(\d+)|^(\d+)\s*(Str|Dex|Int)/i.exec(lines[i + 1] || "")); lines.splice(i + 1, 1)) got.push(/^Level/i.test(m[0]) ? `Level ${m[2]}` : `${m[2] || m[3]} ${m[1] || m[4]}`);
    lines[i] = `Requires: ${got.join(", ")}`;
  }
}
function pageItems(text) {
  const lines = String(text || "").replace(/\r/g, "").replace(/\[([^\]\n]*)\]\([^)\n]*\)/g, "$1").split("\n").flatMap((l) => l.split("\t")).map((l) => l.trim()).filter(Boolean);
  asks(lines);
  // Опора это уровень предмета: он есть у каждой вещи. От него вверх до слова с видом вещи.
  const starts = [];
  lines.forEach((l, i) => {
    if (!LEVEL.test(l)) return;
    let k = i - 1;
    while (k > i - 14 && k >= 0 && !KINDS[lines[k]] && LABEL.test(lines[k])) k--;
    if (k < 1 || !KINDS[lines[k]]) return;
    // Над видом одна строка у волшебной вещи и две у редкой. Вторая строка чужая, если это хвост прошлого объявления.
    const two = k >= 2 && !NOISE.test(lines[k - 2]) && !END.test(lines[k - 2]) && !STATE.test(lines[k - 2]) && !/^Showing \d/i.test(lines[k - 2]);
    starts.push({ from: two ? k - 2 : k - 1, kind: k, level: i, name: two ? lines[k - 2] : "", base: lines[k - 1] });
  });
  return starts.map((s, n) => {
    const all = lines.slice(s.kind + 1, starts[n + 1]?.from ?? lines.length), props = [], mods = [];
    let i = 0;
    while (i < all.length && LABEL.test(all[i]) && !END.test(all[i])) props.push(all[i++].replace(/^Evasion:/, "Evasion Rating:"));
    for (; i < all.length && !END.test(all[i]); i++) if (!TIER.test(all[i]) && !STATE.test(all[i])) mods.push(all[i].replace(LED, ""));
    const tail = all.slice(i), rest = tail.join("\n");
    // Руны продавца стоят первыми, последняя из них помечена «Bonded:».
    const bonded = mods.reduce((a, l, k) => (/^Bonded:/i.test(l) ? k : a), -1);
    mods.forEach((l, k) => { if (k <= bonded) mods[k] = /^Bonded:/i.test(l) ? "" : `${l} (rune)`; });
    const note = rest.match(/[~-]\s?(b\/o|price)\s+([\d.,/]+)\s+([a-z][a-z-]*)/i), sum = rest.match(/^Sum:\s*([\d.,]+)/im), who = rest.match(/([^\s:[\]()]+#\d{3,5})/);
    const rarity = s.name ? (UNIQUES.has(s.name) ? "Unique" : "Rare") : mods.length ? "Magic" : "Normal";
    const text = [[`Item Class: ${KINDS[lines[s.kind]]}`, `Rarity: ${rarity}`, s.name, s.base].filter(Boolean).join("\n"), props.join("\n"), mods.filter(Boolean).join("\n"), ...all.filter((l) => STATE.test(l)), note ? `Note: ~${note[1].toLowerCase()} ${note[2]} ${note[3].toLowerCase()}` : ""].filter(Boolean).join("\n--------\n");
    return { text, sum: sum ? parseFloat(sum[1].replace(/,/g, "")) : null, seller: who ? who[1] : "" };
  });
}
module.exports = { isPage, pageItems };
