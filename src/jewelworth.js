"use strict";
// Ценность самоцвета для других игроков. Цен на редкие самоцветы нет, поэтому отвечаем на один вопрос: складываются ли свойства в один билд.
// Деление на билды наше, из самих свойств: кому нужен урон луками, тому не нужны копья и приспешники (VAL-J1, VAL-J2).
const { plainRef } = require("./item");

// Что требует свойство. Без метки оно годится любому.
const TAGS = [
  ["minion", /minion|companion|offering|allies|presence area/i, "приспешники"], ["totem", /totem/i, "тотемы"], ["trap", /\btraps?\b/i, "ловушки"], ["hazard", /hazard/i, "опасные зоны"],
  ["crossbow", /crossbow|grenade/i, "самострелы"], ["bow", /\bbows?\b|quiver/i, "луки"], ["spear", /spear/i, "копья"], ["mace", /\bmaces?\b/i, "булавы"], ["sword", /\bswords?\b/i, "мечи"],
  ["staff", /quarterstaves|quarterstaff/i, "боевые посохи"], ["dagger", /dagger/i, "кинжалы"], ["focus", /equipped focus/i, "фокусы"], ["shield", /equipped shield|block chance/i, "щиты"], ["parry", /parry|parried/i, "парирование"],
  ["shape", /shapeshift|plant skills/i, "превращения"], ["thorns", /thorns/i, "шипы"], ["warcry", /warcr|empowered attacks/i, "кличи"], ["banner", /banner|glory/i, "знамёна"], ["herald", /herald/i, "вестники"], ["mark", /\bmark skills/i, "метки"],
  ["curse", /curse/i, "проклятия"], ["meta", /meta skills|triggered spells/i, "мета-умения"], ["corpse", /corpse/i, "трупы"], ["charm", /charm/i, "обереги"], ["odd", /sand disk|fissure|shade|fragment skills|ambush/i, "особые умения"],
  ["spell", /spell|cast speed/i, "заклинания"], ["attack", /\battack|accuracy|\brage\b/i, "атаки"], ["melee", /melee|aftershock/i, "ближний бой"], ["projectile", /projectile|pierce/i, "снаряды"],
  ["fire", /fire|ignite|flammability/i, "огонь"], ["cold", /\bcold|freeze buildup|chill/i, "холод"], ["lightning", /lightning|shock/i, "молния"], ["chaos", /chaos|poison|wither/i, "хаос и яд"], ["phys", /physical|bleed|impale|armour break|broken armour|break #% increased/i, "физический урон"],
  ["es", /energy shield/i, "энергощит"], ["evasion", /evasion/i, "уклонение"], ["armour", /increased armour$/i, "броня"],
];
const NAME = Object.fromEntries(TAGS.map(([id, , name]) => [id, name]));
// «Поджог, шок и охлаждение» сразу: это про любую стихию.
const WIDE = /Ignite, Shock and Chill|Armour, Evasion and Energy Shield/;
const BUILDS = [
  ["лучники", "bow attack projectile fire cold lightning phys chaos mark herald evasion es charm"],
  ["арбалетчики", "crossbow attack projectile fire cold lightning phys herald evasion armour"],
  ["копейщики", "spear attack melee projectile fire cold lightning phys parry shield mark herald evasion charm"],
  ["билды с булавой", "mace attack melee fire phys shield armour warcry totem banner"],
  ["мечники", "sword attack melee fire phys shield armour warcry banner evasion"],
  ["билды с боевым посохом", "staff attack melee projectile fire cold lightning phys evasion es herald"],
  ["билды с кинжалом", "dagger attack melee chaos phys cold evasion es mark"],
  ["билды с превращением", "shape attack melee fire cold lightning phys armour es warcry"],
  ["маги огня", "spell fire focus es curse meta"], ["маги холода", "spell cold focus es curse meta"], ["маги молнии", "spell lightning focus es curse meta"], ["маги хаоса", "spell chaos focus es curse corpse meta"], ["физические заклинания", "spell phys focus es curse corpse meta"],
  ["призыватели", "minion focus es shield"], ["билды на тотемах", "totem attack spell projectile fire phys armour"], ["ловушки", "trap spell attack fire cold lightning phys es evasion"], ["билды на шипах", "thorns shield armour phys"],
].map(([name, tags]) => ({ name, tags: new Set(tags.split(" ")) }));
// Ради чего самоцвет покупают: урон, крит, скорость, пробивание, сильные эффекты. Остальное приятная мелочь.
const STRONG = /Damage(?! Reduction)|Critical|(Attack|Cast) Speed|additional Projectile|Chain an additional|Equipped Quiver|maximum Energy Shield$|Magnitude of (Poison|Bleeding|Ailments|Shock)|(Ignite|Withered) Magnitude|Curse Magnitudes|Effect of (Small|Notable) Passive/i;
const WEAK = /Damage is taken|Damage taken|Damaging Ailments? (on|deal)|Parry Damage|Thorns damage|if you've dealt|while you have an active Charm|Ambushing|Minions have .* Resistance/i;
const ELEMENTS = ["fire", "cold", "lightning", "chaos", "phys"]; // билд усиливает что-то одно
const WAYS = ["attack", "spell"]; // тотемы и ловушки бывают и такие, и такие, но в одном билде что-то одно
// Такое ценят и в одиночку, но сколько это стоит, без цен не скажешь.
const PRIZED = /^#% to Maximum (Fire|Cold|Lightning|Chaos|all Elemental) Resistance|^#% increased (maximum Life|Movement Speed)$|^# to Spirit$|^#% of Damage is taken from Mana before Life$/i;
const ENOUGH = 3;

// «Приспешники атакуют и творят чары быстрее» нужно призывателю: сам он при этом ни атаковать, ни творить чары не обязан.
const tagsOf = (ref) => { const all = WIDE.test(ref) ? [] : TAGS.filter(([, re]) => re.test(ref)).map(([id]) => id); return all.includes("minion") ? all.filter((t) => !["attack", "spell"].includes(t)) : all; };
// Больше всего свойств, которые вместе нужны этому билду.
function fitting(mods, build) {
  const own = mods.filter((m) => m.tags.every((t) => build.tags.has(t)));
  const only = (list, of) => of.map((x) => list.filter((m) => m.tags.every((t) => t === x || !of.includes(t))));
  return only(own, WAYS).flatMap((list) => only(list, ELEMENTS)).sort((a, b) => b.length - a.length)[0];
}
function jewelWorth(item) {
  const mods = item.mods.map((m) => { const ref = plainRef(m.ref); return { text: m.text, ref, tags: tagsOf(ref), minor: !STRONG.test(ref) || WEAK.test(ref) }; });
  const main = mods.filter((m) => !m.minor), fits = BUILDS.map((b) => ({ name: b.name, mods: fitting(main, b) })).sort((a, b) => b.mods.length - a.mods.length);
  const top = fits[0].mods.length, builds = fits.filter((f) => f.mods.length === top && top >= ENOUGH).map((f) => f.name), good = (list) => list.map((m) => ({ text: m.text, ref: m.ref, mark: "" })), worthy = mods.filter((m) => !m.minor || PRIZED.test(m.ref)).map((m) => m.text);
  if (top >= ENOUGH) return { main: worthy, level: "hope", why: `свойств для одного билда: ${top}`, builds: builds.length > 3 ? [] : builds, good: good(fits[0].mods), rules: ["VAL-J1"] };
  const prized = mods.filter((m) => PRIZED.test(m.ref));
  if (prized.length) return { main: worthy, level: "check", label: "Не уверен в цене", why: `такое свойство ценят отдельно: ${prized[0].text}`, builds: [], good: good(prized), rules: ["VAL-J3"] };
  // Непонятое свойство важно, только если с ним набралось бы на один билд.
  if (item.unknown.length && top + item.unknown.length >= ENOUGH) return { main: worthy, level: "check", label: "Не уверен в цене", why: "одно из свойств мне незнакомо, остальные друг другу подходят", builds: [], good: [], rules: ["VAL-00"] };
  const sides = [...new Set(mods.flatMap((m) => m.tags.slice(0, 1)))].map((t) => NAME[t]), split = top < main.length && sides.length > 1;
  const why = split ? `свойства для разных билдов: ${sides.slice(0, 3).join(", ")}` : !main.length ? "одни мелкие свойства" : item.rarity === "magic" ? "свойств мало, у редких самоцветов их до четырёх" : top > 1 ? "одному билду полезны только два свойства" : top ? "одному билду полезно только одно свойство" : "свойства для редких умений";
  return { main: worthy, level: "plain", label: "Рядовой", why, builds: [], good: [], rules: ["VAL-J2"] };
}
module.exports = { jewelWorth, tagsOf };
