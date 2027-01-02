"use strict";
// Разбирает текст, который игра кладёт в буфер обмена, на русском и английском.
const LINES = require("./data/lines.json");
const BASES = require("./data/bases.json");
const { isMartial } = require("./places");
const FLASKS = Object.entries(require("./data/flasks.json")).flatMap(([en, b]) => [[en.toLowerCase(), b.kind], [b.ru.toLowerCase(), b.kind]]);

const CLASSES = {
  "Bows": "bow", "Луки": "bow",
  "Quivers": "quiver", "Колчаны": "quiver",
  "One Hand Swords": "sword1", "Одноручные мечи": "sword1", "Two Hand Swords": "sword2", "Двуручные мечи": "sword2",
  "One Hand Axes": "axe1", "Одноручные топоры": "axe1", "Two Hand Axes": "axe2", "Двуручные топоры": "axe2",
  "One Hand Maces": "mace1", "Одноручные булавы": "mace1", "Two Hand Maces": "mace2", "Двуручные булавы": "mace2",
  "Spears": "spear", "Копья": "spear", "Flails": "flail", "Кистени": "flail", "Daggers": "dagger", "Кинжалы": "dagger", "Claws": "claw", "Когти": "claw",
  "Quarterstaves": "quarterstaff", "Боевые посохи": "quarterstaff", "Talismans": "talisman", "Талисманы": "talisman", "Crossbows": "crossbow", "Самострелы": "crossbow",
  "Wands": "wand", "Жезлы": "wand", "Staves": "staff", "Посохи": "staff", "Sceptres": "sceptre", "Скипетры": "sceptre", "Foci": "focus", "Фокусы": "focus",
  "Shields": "shield", "Щиты": "shield", "Tower Shields": "shield", "Ростовые щиты": "shield", "Bucklers": "shield", "Баклеры": "shield", "Crest Shields": "shield", "Гербовые щиты": "shield", "Targes": "shield", "Тарджеты": "shield", "Тарджи": "shield",
  "Rings": "ring", "Кольца": "ring",
  "Amulets": "amulet", "Амулеты": "amulet",
  "Belts": "belt", "Пояса": "belt",
  "Body Armours": "body_armour", "Нательные доспехи": "body_armour",
  "Helmets": "helmet", "Шлемы": "helmet",
  "Gloves": "gloves", "Перчатки": "gloves",
  "Boots": "boots", "Обувь": "boots",
  "Life Flasks": "life_flask", "Флаконы жизни": "life_flask",
  "Mana Flasks": "mana_flask", "Флаконы маны": "mana_flask",
  "Charms": "charm", "Обереги": "charm",
  "Jewels": "jewel", "Самоцветы": "jewel",
};
const RARITY = {
  Normal: "normal", Magic: "magic", Rare: "rare", Unique: "unique",
  "Обычный": "normal", "Волшебный": "magic", "Редкий": "rare", "Уникальный": "unique",
};
const PROPS = {
  "Armour": "armour", "Броня": "armour",
  "Evasion Rating": "evasion", "Уклонение": "evasion",
  "Energy Shield": "es", "Энергетический щит": "es",
  "Physical Damage": "phys", "Физический урон": "phys",
  "Elemental Damage": "ele", "Урон от стихий": "ele",
  "Lightning Damage": "ele", "Урон от молнии": "ele",
  "Cold Damage": "ele", "Урон от холода": "ele",
  "Fire Damage": "ele", "Урон от огня": "ele",
  "Chaos Damage": "chaos", "Урон хаосом": "chaos", "Урон от хаоса": "chaos",
  "Attacks per Second": "aps", "Атак в секунду": "aps",
  "Quality": "quality", "Качество": "quality",
  "Item Level": "ilvl", "Уровень предмета": "ilvl",
};
const MARK = /\s*\((implicit|rune|added rune|enchant|crafted|fractured|desecrated)\)$/;
const RUNE = /\((?:added )?rune\)$/;
const UNSCALABLE = /\s+—\s+(Unscalable Value|Неизменяемое значение)$/;
const NUMBER = /[+-]?\d+(?:[.,]\d+)?(?:\(-?\d[^)]*\))?/g;
// В русских данных у редкости находок два имени: на вещи «#% повышение редкости найденных предметов».
const ALIAS = { "#% increased Rarity of Items found": "#% increased Rarity of Items found in Map" };
const BASE_NAMES = Object.keys(BASES).sort((a, b) => b.length - a.length);

// Свойство утерянного самоцвета: обычное, но с приставкой. Словарь знает не все такие пары, поэтому узнаём само свойство отдельно.
const RADIAL = [["Small Passive Skills in Radius also grant ", "Малые пассивные умения в радиусе также дают: "], ["Notable Passive Skills in Radius also grant ", "Значимые пассивные умения в радиусе также дают: "]];
const plainRef = (ref) => { const wide = RADIAL.find(([en]) => ref.startsWith(en)); return wide ? ref.slice(wide[0].length) : ref; };

// Русский текст стата по его английскому имени, числа подставляем свои.
const RU = {};
for (const [text, [ref, sign]] of Object.entries(LINES.ru)) if (!sign && !RU[ref]) RU[ref] = text;
for (const [from, to] of Object.entries(ALIAS)) if (RU[from]) RU[to] = RU[from];
// По-русски похищение на самом луке и на кольце написано одинаково, а свойства это разные.
const ON_WEAPON = Object.fromEntries(["Life", "Mana"].map((x) => [`Leech #% of Physical Attack Damage as ${x}`, `Leeches #% of Physical Damage as ${x}`]));
for (const [from, to] of Object.entries(ON_WEAPON)) RU[to] ||= RU[from];
function russian(ref, values) {
  const wide = !RU[ref] && RADIAL.find(([en]) => ref.startsWith(en));
  if (wide) { const t = russian(ref.slice(wide[0].length), values); return `${wide[1]}${t[0].toLowerCase()}${t.slice(1)}`; }
  let i = 0;
  const t = (RU[ref] || ref).replace(/#/g, () => String(Math.round((values[i++] ?? 0) * 100) / 100).replace(".", ","));
  const plus = /^# (к|to) |^#% (к|to) /.test(RU[ref] || ref) && values[0] > 0 ? "+" : "";
  return plus + t[0].toUpperCase() + t.slice(1);
}

function slotOf(itemClass, base) {
  const key = BASES[base] ? base : BASE_NAMES.find((b) => BASES[b] !== "jewel" && base.includes(b));
  const flask = !CLASSES[itemClass] && !key && FLASKS.find(([n]) => base.toLowerCase().includes(n));
  return CLASSES[itemClass] || (flask && (flask[1] === "charm" ? "charm" : `${flask[1]}_flask`)) || (key && BASES[key]) || (/jewel|самоцвет/i.test(itemClass) ? "jewel" : null);
}
// Основа самоцвета по-английски. У волшебных она внутри имени и с маленькой буквы.
const JEWELS = { "вневременной самоцвет": "Timeless Jewel", "утерянный рубин": "Time-Lost Ruby", "утерянный изумруд": "Time-Lost Emerald", "утерянный сапфир": "Time-Lost Sapphire", "утерянный алмаз": "Time-Lost Diamond",
  "рубин": "Ruby", "изумруд": "Emerald", "сапфир": "Sapphire", "алмаз": "Diamond" };
const JEWEL_RU = Object.fromEntries(Object.entries(JEWELS).map(([ru, en]) => [en, ru[0].toUpperCase() + ru.slice(1)]));
function jewelBase(name) {
  const low = name.toLowerCase();
  return (Object.entries(JEWELS).find(([ru, en]) => low.includes(ru) || low.includes(en.toLowerCase())) || [])[1] || null;
}
const RADIUS = [[/^(Very Large|Очень больш)/i, "Very Large"], [/^(Small|Мал)/i, "Small"], [/^(Medium|Средн)/i, "Medium"], [/^(Large|Больш)/i, "Large"]];

// В начале бывает метка кодировки или пустая строка, \s убирает и то и другое.
const isItem = (text) => /^\s*(Item Class|Класс предмета):\s/.test(text);
const looksLikeItem = (text) => isItem(text) || (/^-{8}\r?$/m.test(text) && /^\s*(Rarity|Редкость):/m.test(text));
const num = (s) => parseFloat(s.replace(",", "."));
const ranges = (s) =>
  [...s.matchAll(/(\d+(?:[.,]\d+)?)\s*[-–]\s*(\d+(?:[.,]\d+)?)/g)].reduce((sum, m) => sum + (num(m[1]) + num(m[2])) / 2, 0);

// «+15(11-15)% к сопротивлению холоду» -> { ref: "#% to Cold Resistance", value: 15 }
function matchLine(raw) {
  const line = raw.replace(UNSCALABLE, "").replace(MARK, "").replace(/\s+/g, " ").trim();
  const found = [...line.matchAll(NUMBER)];
  const count = Math.min(found.length, 5);
  // Часть чисел бывает постоянной частью текста («за каждые 10 ловкости»).
  for (let mask = 0; mask < 1 << count; mask++) {
    let out = "", at = 0;
    const values = [];
    found.forEach((m, i) => {
      out += line.slice(at, m.index);
      if (mask & (1 << i)) out += m[0];
      else { out += "#"; values.push(num(m[0])); }
      at = m.index + m[0].length;
    });
    out = (out + line.slice(at)).toLowerCase();
    const hit = LINES.ru[out] || LINES.en[out];
    if (hit) {
      const avg = values.length ? values.reduce((a, b) => a + b, 0) / values.length : 1;
      return { ref: ALIAS[hit[0]] || hit[0], value: avg * (hit[1] || 1), values, text: line.replace(/(\d)\(-?\d[^)]*\)/g, "$1") };
    }
  }
  const low = line.toLowerCase(), wide = RADIAL.flatMap(([en, ru]) => [[en, en], [en, ru]]).find(([, start]) => low.startsWith(start.toLowerCase()));
  const inner = wide && matchLine(line.slice(wide[1].length));
  return inner ? { ...inner, ref: wide[0] + inner.ref, text: line.replace(/(\d)\(-?\d[^)]*\)/g, "$1") } : null;
}

// Одно свойство бывает в несколько строк: «Меняется каждые 5 секунд: …». По частям смысл другой.
function takeMod(lines, i) {
  for (const n of [4, 3, 2, 1]) {
    const part = lines.slice(i, i + n);
    if (part.length < n || (n > 1 && part.some((l) => /^[{(]/.test(l)))) continue;
    const hit = matchLine(part.join(" "));
    if (hit) return { hit, used: n };
  }
  return { hit: null, used: 1 };
}

// Игра пишет на флаконе готовые числа, уже со всеми его свойствами: «Восстанавливает 1310 здоровья за 4 с», «Тратит 10 из 75 зарядов».
const FLASK_SLOT = /_flask$|^charm$/;
function readFlask(item, line) {
  const clean = line.replace(/\((augmented|усилено)\)/gi, ""), n = (clean.match(/\d+(?:[.,]\d+)?/g) || []).map(num), put = (o) => { item.flask = { ...item.flask, ...o }; };
  if (/заряд|charges/i.test(clean)) { if (n.length === 2) put({ use: n[0], max: n[1] }); }
  else if (/^(Recovers|Восст)/i.test(clean) && n.length === 2) put({ amount: n[0], seconds: n[1] });
  else if (/^(Lasts|Длит|Действ)/i.test(clean) && n.length === 1) put({ seconds: n[0] });
}

function parseItem(text) {
  if (!isItem(text)) return null;
  const sections = text.replace(/\u200b/g, "").trim().split(/\r?\n-{8}\r?\n/).map((s) => s.split(/\r?\n/).map((l) => l.trim()).filter(Boolean));
  const head = sections.shift();
  const after = (l) => (l || "").split(": ").slice(1).join(": ");
  const itemClass = after(head[0]);
  const rarity = RARITY[after(head[1])] || "other";
  // Под шапкой игра может написать «Вы не можете использовать этот предмет…».
  let names = head.slice(2);
  if (names.length && /^(You cannot use|Вы не можете использовать)/.test(names[0])) {
    names = names.slice(1);
    if (!names.length && sections.length) names = sections.shift();
  }
  const base = names[names.length - 1] || "";
  const slot = slotOf(itemClass, base);

  const item = {
    itemClass, rarity, slot,
    name: names[0] || "", base: names.length > 1 ? base : "",
    props: {}, requires: {}, mods: [], unknown: [], unidentified: false,
    v: 3, // со второй версии запись хранит качество и многострочные свойства, с третьей гнёзда и отметку рун
  };
  // Гнёзда под руны. Строки нет, значит нет и гнёзд: игра пишет её всегда.
  item.sockets = 0;
  const advanced = /^\{.+\}$/m.test(text);
  let seenLevel = false;
  for (const section of sections) {
    let inMod = false, tier = 0;
    const before = item.mods.length, silent = [];
    for (let i = 0; i < section.length; i++) {
      const line = section[i];
      if (/^(Twice Corrupted|Corrupted|Sanctified|Осквернено|Дважды осквернено|Освящено|Неизменяемый|Отражено|Mirrored)$/.test(line)) { item.corrupted = true; continue; }
      if (/^(Unidentified|Неопознано)/.test(line)) { item.unidentified = true; continue; }
      if (/^[^:]{1,20}: ~(b\/o|price)\s/i.test(line)) continue; // цена, которую продавец написал на вещи: «Note: ~b/o 5 exalted»
      if (/^(?:[^:]{1,20}:\s*)?\d+\s*[xх×]?\s*(Сфера хаоса|Сфера возвышения|Божественная сфера|Chaos Orb|Exalted Orb|Divine Orb)$/i.test(line)) continue; // то же словами
      if (/^(?:дань|tribute|золото|gold):\s*\d[\d\s.,]*$/i.test(line) || /^(?:[^:\d]{1,20}:\s*)?\d[\d\s.,]*[xх×]?\s*(?:дан[ьи]|(?:ritual )?tribute|золот[оа]|gold)$/i.test(line)) continue; // цена у торговцев игры: дань ритуала или золото
      const req = line.match(/^(?:Requires|Требуется): (.+)$/);
      if (req) {
        const r = req[1];
        const pick = (re) => { const m = r.match(re); return m ? parseInt(m[1], 10) : 0; };
        item.requires = {
          level: pick(/(?:Level|Уровень)[^\d,]*(\d+)/),
          str: pick(/(\d+)[^\d,]*(?:Str|Сил)/),
          dex: pick(/(\d+)[^\d,]*(?:Dex|Ловк)/),
          int: pick(/(\d+)[^\d,]*(?:Int|Инт)/),
        };
        continue;
      }
      const holes = !inMod && line.match(/^(?:Sockets|Гн[её]зда): ([S ]+)$/);
      if (holes) { item.sockets = holes[1].replace(/ /g, "").length; continue; }
      // Строка про гнёзда есть, но записана незнакомо: это «не знаю», а не «пустых нет».
      if (!inMod && /^(?:Rune Sockets|Sockets|Гн[её]зд[а-яё]*)[^:]*:/i.test(line)) { item.sockets = null; item.socketsUnread = true; continue; }
      const prop = !inMod && line.match(/^([^:{]+): (.+)$/);
      if (prop && PROPS[prop[1]]) {
        const key = PROPS[prop[1]];
        if (key === "ilvl") { item.props.ilvl = parseInt(prop[2], 10); seenLevel = true; }
        else if (["phys", "ele", "chaos"].includes(key)) item.props[key] = (item.props[key] || 0) + ranges(prop[2]);
        else item.props[key] = num(prop[2]);
        continue;
      }
      if (FLASK_SLOT.test(slot) && !inMod && !seenLevel) readFlask(item, line);
      const radius = slot === "jewel" && !inMod && line.match(/^(?:Radius|Радиус): (.+)$/);
      if (radius) { item.props.radius = (RADIUS.find(([re]) => re.test(radius[1])) || [])[1]; continue; }
      if (/^\{.+\}$/.test(line)) {
        inMod = true;
        // Занятые места считаем по заголовкам игры: одно свойство бывает в две строки.
        const kind = /префикс|prefix/i.test(line) ? "prefix" : /суффикс|suffix/i.test(line) ? "suffix" : "";
        if (kind) { item.affixes ||= { prefix: 0, suffix: 0 }; item.affixes[kind]++; }
        // Тир пишет сама игра, сами его не угадываем.
        tier = parseInt((line.match(/\((?:Tier|Уровень): (\d+)\)/) || [])[1], 10) || 0;
        continue;
      }
      if (line.startsWith("(")) continue;
      const marked = MARK.test(line);
      if (!(inMod || marked || (!advanced && seenLevel))) continue;
      const { hit, used } = takeMod(section, i);
      i += used - 1;
      // От руны это свойство или своё: по рунам видно, сколько гнёзд занято.
      const rune = RUNE.test(line.replace(UNSCALABLE, ""));
      if (rune && !hit) item.runeUnknown = true;
      if (hit) item.mods.push({ ...hit, ...(tier ? { tier } : {}), ...(rune ? { rune } : {}) });
      else if (inMod || marked || /\d/.test(line)) item.unknown.push(line.replace(/(\d)\(-?\d[^)]*\)/g, "$1"));
      else silent.push(line);
    }
    // Свойство без чисел в тексте без подробностей узнаём по соседям: пояснения игра пишет отдельным блоком.
    // Художественное описание уникальной вещи тоже стоит отдельно, сюда оно не попадёт.
    if (item.mods.length > before && ["rare", "magic", "unique"].includes(rarity)) item.unknown.push(...silent);
  }
  if (isMartial(slot)) for (const m of item.mods) m.ref = ON_WEAPON[m.ref] || m.ref;
  return item;
}

module.exports = { RADIAL, plainRef, jewelBase, JEWEL_RU, isItem, looksLikeItem, parseItem, matchLine, takeMod, slotOf, russian, RARITY };
