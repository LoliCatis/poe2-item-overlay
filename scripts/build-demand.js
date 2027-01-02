"use strict";
// Кому какие свойства нужны. Знания правим здесь, программа читает src/data/demand.json. Запуск: node scripts/build-demand.js
// Вес: 3 ради этого вещь и ищут, 2 очень полезно, 1 приятно. Источники и степень уверенности: Knowledge/Market/SOURCES.md.
// Состав списка архетипов взят из обзоров сборок 1.0 (SRC-10, SRC-11). Веса свойств выведены из умений этих сборок, страницы их не называют: уверенность средняя.
const fs = require("fs"), path = require("path"), DATA = require("../src/data/market.json");
const L = (x) => `# to Level of all ${x} Skills`;
const LIFE = "# to maximum Life", ES = "# to maximum Energy Shield", MANA = "# to maximum Mana", SPIRIT = "# to Spirit", RUN = "#% increased Movement Speed";
const res = (x) => `#% to ${x} Resistance`, toAttacks = (x) => `Adds # to # ${x} to Attacks`, adds = (x) => `Adds # to # ${x}`;
const LOCAL_ES = ["#% increased Energy Shield", "#% increased Evasion and Energy Shield", "#% increased Armour and Energy Shield", "#% increased Armour, Evasion and Energy Shield"];
const LOCAL_EV = ["#% increased Evasion Rating", "#% increased Armour and Evasion", "#% increased Evasion and Energy Shield", "#% increased Armour, Evasion and Energy Shield"];
const LOCAL_AR = ["#% increased Armour", "#% increased Armour and Evasion", "#% increased Armour and Energy Shield", "#% increased Armour, Evasion and Energy Shield"];
const all = (list, w) => Object.fromEntries(list.map((r) => [r, w]));
const MARTIAL = ["sword1", "sword2", "axe1", "axe2", "mace1", "mace2", "spear", "dagger", "claw", "quarterstaff", "flail", "bow", "crossbow", "talisman"];
// SRC-12: https://www.poe-vault.com/poe2/warrior/titan/stampede-build-guide, SRC-13: https://rankedboost.com/path-of-exile-2/armour/ (1.0.1). Прочитаны 2027-01-02.
const AR_ELE = "#% of Armour also applies to Elemental Damage";
const GEAR = ["body_armour", "helmet", "gloves", "boots", "shield", "focus", "ring", "amulet", "belt", "quiver", "jewel"];
const attack = { "#% increased Attack Speed": 2, "#% increased Critical Hit Chance": 2, "#% to Critical Damage Bonus": 2, "#% increased Critical Damage Bonus": 2, "#% increased Attack Damage": 2 };
const spell = { [L("Spell")]: 3, "#% more Spell Damage": 3, "#% increased Spell Damage": 2, "#% increased Cast Speed": 2, [MANA]: 1, "#% increased Mana Regeneration Rate": 1 };
const element = (en) => ({ ...spell, [L(`${en} Spell`)]: 3, [`#% increased ${en} Damage`]: 2, [`Gain #% of Damage as Extra ${en} Damage`]: 2, "#% increased Exposure Effect": 1, "#% increased Elemental Damage": 2, [`Damage Penetrates #% ${en} Resistance`]: 2 });
const CAST = ["wand", "staff", ...GEAR];

const archetypes = [
  { id: "any", name: "любой билд", slots: GEAR, src: "SRC-08 SRC-09", wants: { [RUN]: 3, [LIFE]: 2, [res("Fire")]: 2, [res("Cold")]: 2, [res("Lightning")]: 2, [res("Chaos")]: 2, "#% to all Elemental Resistances": 2, [SPIRIT]: 3, "#% increased maximum Life": 2, "# to all Attributes": 2 } },
  { id: "bow", name: "лучники", slots: ["bow", ...GEAR], src: "SRC-10 SRC-11", wants: { ...attack, "#% increased Physical Damage": 3, [adds("Physical Damage")]: 2, [adds("Cold Damage")]: 2, [adds("Fire Damage")]: 2, [adds("Lightning Damage")]: 3, "#% increased Elemental Damage with Attacks": 2, [L("Projectile")]: 3, "Bow Attacks have #% Surpassing chance to fire an additional Projectile": 3, "#% increased Damage with Bow Skills": 2, "#% increased Critical Hit Chance for Attacks": 2, "#% increased Critical Damage Bonus for Attack Damage": 2, "#% Surpassing chance to Pierce a target": 1, [toAttacks("Physical Damage")]: 2, [toAttacks("Cold damage")]: 2, [toAttacks("Lightning damage")]: 2, [toAttacks("Fire damage")]: 2, "#% increased Projectile Damage": 2, "#% increased Damage with Bows": 2 } },
  { id: "crossbow", name: "арбалетчики", slots: ["crossbow", ...GEAR.filter((s) => s !== "quiver")], src: "SRC-10 SRC-11", wants: { ...attack, "#% increased Physical Damage": 3, [adds("Physical Damage")]: 2, [adds("Cold Damage")]: 2, [adds("Lightning Damage")]: 2, [adds("Fire Damage")]: 2, "#% increased Elemental Damage with Attacks": 2, [L("Projectile")]: 3, "Loads an additional bolt": 3, "Grenade Skills Fire an additional Projectile": 3, "#% increased Cooldown Recovery Rate for Grenade Skills": 2, [toAttacks("Cold damage")]: 2, [toAttacks("Lightning damage")]: 2, [toAttacks("Physical Damage")]: 2, "#% increased Projectile Damage": 2, "#% increased Damage with Crossbows": 2 } },
  { id: "melee", name: "ближний бой", slots: [...MARTIAL.filter((s) => s !== "bow" && s !== "crossbow"), ...GEAR.filter((s) => s !== "quiver")], src: "SRC-10 SRC-11", wants: { ...attack, "#% increased Physical Damage": 3, [adds("Physical Damage")]: 3, [L("Melee")]: 3, [toAttacks("Physical Damage")]: 2, "Leech #% of Physical Attack Damage as Life": 1, "#% increased Melee Damage": 2, "#% Surpassing chance for Slam Skills you use yourself to cause an Aftershock": 2, "#% increased Global Physical Damage": 2 } },
  { id: "elemental", name: "атаки стихиями", slots: [...MARTIAL, ...GEAR], src: "SRC-10 SRC-11", wants: { ...attack, [adds("Cold Damage")]: 3, [adds("Lightning Damage")]: 3, [adds("Fire Damage")]: 3, "#% increased Elemental Damage with Attacks": 3, [toAttacks("Cold damage")]: 2, [toAttacks("Lightning damage")]: 2, [toAttacks("Fire damage")]: 2, "#% increased Elemental Damage": 2 } },
  { id: "cold", name: "маги холода", slots: CAST, src: "SRC-10", wants: { ...element("Cold"), "#% increased Freeze Buildup": 1 } },
  { id: "lightning", name: "маги молнии", slots: CAST, src: "SRC-10", wants: { ...element("Lightning"), "#% increased chance to Shock": 1 } },
  { id: "fire", name: "маги огня", slots: CAST, src: "SRC-10", wants: { ...element("Fire"), "#% increased Flammability Magnitude": 1 } },
  { id: "chaos", name: "маги хаоса", slots: CAST, src: "SRC-10 SRC-11", wants: { ...spell, [L("Chaos Spell")]: 3, "#% increased Chaos Damage": 2, "#% increased Decay inflicted": 2, "#% increased Withered Magnitude": 2, "#% increased Curse Magnitudes": 1 } },
  { id: "physspell", name: "физические заклинания", slots: CAST, src: "SRC-10", wants: { ...spell, [L("Physical Spell")]: 3 } },
  { id: "critspell", name: "критические заклинания", slots: CAST, src: "SRC-10", wants: { ...spell, "#% increased Critical Hit Chance for Spells": 3, "#% increased Critical Spell Damage Bonus": 2, "#% increased Critical Hit Chance": 2, "#% increased Critical Damage Bonus": 2 } },
  { id: "poison", name: "яд и кровотечение", slots: [...MARTIAL, ...GEAR], src: "SRC-10 SRC-11", wants: { ...attack, "#% increased Physical Damage": 3, [adds("Physical Damage")]: 2, "#% increased Magnitude of Damaging Ailments you inflict": 3, "#% increased Chaos Damage": 2, "#% increased Magnitude of Poison you inflict": 2, "#% increased Magnitude of Bleeding you inflict": 2, [toAttacks("Physical Damage")]: 2 } },
  { id: "minion", name: "призыватели", slots: ["sceptre", "helmet", "amulet", "body_armour", "jewel"], src: "SRC-10 SRC-11", wants: { [L("Minion")]: 3, "#% increased Spirit": 3, [SPIRIT]: 3, "Allies in your Presence deal #% increased Damage": 3, "Minions have #% increased maximum Life": 2, "Allies in your Presence have #% increased Attack Speed": 2, "Allies in your Presence have #% increased Cast Speed": 2, "Allies in your Presence have #% increased Critical Hit Chance": 2, "Allies in your Presence have #% increased Critical Damage Bonus": 2, "Minions deal #% increased Damage": 2, "Minions have #% increased Attack and Cast Speed": 2, "Minions have #% increased Critical Hit Chance": 1 } },
  { id: "trap", name: "ловушки", slots: ["amulet", "jewel"], src: "SRC-10 SRC-11", wants: { [L("Trap")]: 3, "#% increased Trap Damage": 2, "#% increased Cooldown Recovery Rate for throwing Traps": 2, "#% increased Critical Hit Chance": 1 } },
  { id: "es", name: "билды на энергощите", slots: [...GEAR], src: "SRC-09", wants: { [ES]: 3, ...all(LOCAL_ES, 3), "#% increased maximum Energy Shield": 3, "#% increased Energy Shield Recharge Rate": 2, "#% faster start of Energy Shield Recharge": 2, "# to Intelligence": 1 } },
  { id: "evasion", name: "билды на уклонении", slots: ["body_armour", "helmet", "gloves", "boots", "shield", "amulet", "ring"], src: "HYP-01", wants: { ...all(LOCAL_EV, 2), "# to Evasion Rating": 2, "Gain Deflection Rating equal to #% of Evasion Rating": 2 } },
  // Броня против стихий: в гайде Stampede Titan это первый суффикс на шлеме, нагруднике и сапогах и второй на перчатках, цель там «upwards of 250%» (SRC-12).
  // Без такой строки броня стихийный удар не режет совсем (SRC-13). Цен в источниках нет, поэтому порог общий: две верхние ступени.
  { id: "armour", name: "билды на броне", slots: ["body_armour", "helmet", "gloves", "boots", "shield", "belt", "amulet"], src: "HYP-01 SRC-12 SRC-13", wants: { ...all(LOCAL_AR, 2), "# to Armour": 2, [AR_ELE]: 3, "#% additional Physical Damage Reduction": 2 } },
  { id: "mana", name: "билды на мане", slots: GEAR, src: "HYP-02", wants: { [MANA]: 2, "#% increased maximum Mana": 3, "#% increased Mana Regeneration Rate": 2, "#% of Damage taken Recouped as Mana": 2, "#% of Damage is taken from Mana before Life": 3 } },
  { id: "attributes", name: "сбор характеристик", slots: ["ring", "amulet"], src: "SRC-10", wants: { "# to all Attributes": 3, "# to Strength": 2, "# to Dexterity": 2, "# to Intelligence": 2 } },
  { id: "rarity", name: "фарм добычи", slots: ["helmet", "gloves", "boots", "ring", "amulet"], src: "SRC-09", wants: { "#% increased Rarity of Items found in Map": 3 } },
];
// Сочетания, которые ценятся больше, чем по отдельности. need: из каждой группы хотя бы одно.
const RESISTS = [res("Fire"), res("Cold"), res("Lightning"), "#% to all Elemental Resistances", res("Chaos")];
const combos = [
  { id: "SYN-01", slots: ["boots"], need: [[RUN], [LIFE, ES, ...LOCAL_ES], RESISTS], why: "скорость бега вместе с защитой и сопротивлением", src: "SRC-08" },
  { id: "SYN-02", slots: ["ring"], need: [["Physical Damage", "Cold damage", "Lightning damage", "Fire damage"].map(toAttacks), RESISTS], why: "урон к атакам и сопротивление на одном кольце", src: "SRC-09" },
  { id: "SYN-03", slots: ["ring", "belt", "amulet"], need: [[LIFE], RESISTS], why: "здоровье и сильное сопротивление вместе", src: "SRC-08" },
  { id: "SYN-04", slots: ["amulet"], need: [["Spell", "Melee", "Projectile", "Minion", "Trap"].map(L), [SPIRIT, LIFE, ES, "#% increased Critical Hit Chance", "#% increased Critical Damage Bonus", "#% increased Cast Speed"]], why: "уровень умений вместе со вторым сильным свойством", src: "SRC-08 SRC-09" },
  { id: "SYN-05", slots: ["wand", "staff", "focus"], need: [["Spell", "Cold Spell", "Fire Spell", "Lightning Spell", "Chaos Spell", "Physical Spell"].map(L), ["#% more Spell Damage", "#% increased Cast Speed", "#% increased Critical Hit Chance for Spells", "Gain #% of Damage as Extra Cold Damage", "Gain #% of Damage as Extra Fire Damage", "Gain #% of Damage as Extra Lightning Damage"]], why: "уровень заклинаний вместе с уроном или скоростью", src: "SRC-08" },
  { id: "SYN-06", slots: MARTIAL, need: [["#% increased Physical Damage"], [adds("Physical Damage"), "#% increased Attack Speed", "#% increased Critical Hit Chance", "#% to Critical Damage Bonus", L("Melee"), L("Projectile")]], why: "физический урон вместе со скоростью, критом или уровнем умений", src: "SRC-08" },
  { id: "SYN-07", slots: ["bow", "crossbow", "quiver"], need: [["Bow Attacks have #% Surpassing chance to fire an additional Projectile", "Loads an additional bolt", L("Projectile")], ["#% increased Attack Speed", adds("Lightning Damage"), adds("Cold Damage"), "#% increased Elemental Damage with Attacks", "#% increased Damage with Bow Skills", "#% increased Critical Hit Chance for Attacks"]], why: "лишние снаряды или уровень умений вместе с уроном", src: "SRC-08" },
  { id: "SYN-08", slots: ["helmet", "body_armour", "gloves", "boots"], need: [[...LOCAL_ES], [ES, ...RESISTS]], why: "много энергощита и ещё одно сильное свойство", src: "SRC-09" },
  { id: "SYN-09", slots: ["sceptre"], need: [["#% increased Spirit", L("Minion")], ["Allies in your Presence deal #% increased Damage", L("Minion"), "Minions have #% increased maximum Life", "Allies in your Presence have #% increased Attack Speed"]], why: "дух или уровень приспешников вместе с их уроном", src: "HYP-03" },
  { id: "SYN-10", slots: ["helmet", "gloves", "boots", "ring", "amulet"], need: [["#% increased Rarity of Items found in Map"], [LIFE, ES, ...RESISTS, RUN]], why: "редкость находок вместе с защитой", src: "SRC-09" },
  { id: "SYN-11", slots: ["body_armour", "helmet", "gloves", "boots", "shield"], need: [[AR_ELE], [LIFE, "# to Armour", ...LOCAL_AR, ...RESISTS, RUN]], why: "броня против стихий и ещё одно сильное свойство", src: "SRC-12 SRC-13" },
].filter((c) => c.need.every((g) => g.length));
// SYN-09: одно и то же свойство не может быть парой самому себе.
combos.find((c) => c.id === "SYN-09").need = [["#% increased Spirit"], combos.find((c) => c.id === "SYN-09").need[1]];

// Одно такое свойство уже повод проверить цену.
const alone = [
  { id: "VAL-A1", slots: ["boots"], ref: RUN, from: 35, why: "35% скорости бега бывает только на лучших сапогах", src: "SRC-08" },
  { id: "VAL-A2", slots: ["amulet"], ref: SPIRIT, from: 47, why: "дух почти предельный, такие амулеты ищут", src: "SRC-08" },
  ...["Spell", "Melee", "Projectile", "Minion", "Trap"].map((x, i) => ({ id: `VAL-A3${"abcde"[i]}`, slots: ["amulet"], ref: L(x), from: 3, why: "+3 к уровню умений на амулете", src: "SRC-08 SRC-09" })),
  { id: "VAL-A4", slots: ["helmet"], prop: "es", from: 500, why: "от 500 энергощита на шлеме", src: "SRC-09" },
  { id: "VAL-A5", slots: MARTIAL, ref: "#% increased Physical Damage", from: 155, why: "физического урона в сумме от 155%, как у двух верхних ступеней", src: "SRC-08 SRC-09" },
];
// Опечатка в названии свойства молча выключила бы правило: сверяем с таблицами игры.
const known = new Set(DATA.tables.flatMap((t) => Object.keys(t.mods).flatMap((k) => k.split(" + "))));
const used = [...archetypes.flatMap((a) => Object.keys(a.wants)), ...combos.flatMap((c) => c.need.flat()), ...alone.map((a) => a.ref).filter(Boolean)];
const lost = [...new Set(used.filter((r) => !known.has(r)))];
if (lost.length) { console.error("Нет в таблицах игры:", lost); process.exit(1); }
fs.writeFileSync(path.join(__dirname, "../src/data/demand.json"), `${JSON.stringify({ version: 1, patch: DATA.version, topBase: 65, archetypes, combos, alone }, null, 1)}\n`);
console.log(archetypes.length, "архетипов,", combos.length, "сочетаний,", alone.length, "одиночных");
