"use strict";
// Важность статов от 0 до 10 для Lightning Arrow Deadeye на прокачке.
// Порядок взят из гайда Fubgun «[1.0] Lightning Arrow Deadeye leveling»,
// сами числа подобраны вручную. Чего здесь нет, то билду не нужно (0).

const GUIDE = "https://mobalytics.gg/poe-2/builds/fubgun-deadeye-leveling";

const FLAT_ATTACK = {
  "Adds # to # Lightning damage to Attacks": 9,
  "Adds # to # Cold damage to Attacks": 9,
  "Adds # to # Fire damage to Attacks": 9,
  "Adds # to # Physical Damage to Attacks": 9,
};
const ATTRS = { "# to Dexterity": 4, "# to Strength": 2, "# to Intelligence": 2, "# to all Attributes": 4 };
const SUSTAIN = {
  "# Life Regeneration per second": 2,
  "Gain # Mana per enemy killed": 3,
  "Gain # Life per enemy killed": 2,
  "# to maximum Mana": 3,
  "#% increased Mana Regeneration Rate": 3,
};
const EVASION = {
  "# to Evasion Rating": 5,
  "#% increased Evasion Rating": 5,
  "#% increased Evasion and Energy Shield": 4,
  "#% increased Armour and Evasion": 4,
  "#% increased Armour, Evasion and Energy Shield": 4,
  "Gain Deflection Rating equal to #% of Evasion Rating": 4,
};
const COMMON = {
  ...ATTRS,
  ...SUSTAIN,
  "# to Accuracy Rating": 3,
  "#% increased Rarity of Items found in Map": 2,
  "# to Stun Threshold": 1,
};

const WEIGHTS = {
  bow: {
    "#% increased Physical Damage": 10,
    "Adds # to # Lightning Damage": 8,
    "Adds # to # Cold Damage": 8,
    "Adds # to # Fire Damage": 8,
    "Adds # to # Physical Damage": 8,
    "#% increased Attack Speed": 7,
    "# to Level of all Projectile Skills": 6,
    "#% increased Elemental Damage with Attacks": 6,
    "Bow Attacks have #% Surpassing chance to fire an additional Projectile": 5,
    "Bow Attacks fire # additional Arrows": 5,
    "# to Accuracy Rating": 3,
    "# to Dexterity": 3,
    "Gain # Mana per enemy killed": 3,
    "Gain # Life per enemy killed": 2,
  },
  quiver: {
    "# to Level of all Projectile Skills": 10,
    ...FLAT_ATTACK,
    "#% increased Attack Speed": 7,
    "#% increased Damage with Bow Skills": 6,
    "Bow Attacks have #% Surpassing chance to fire an additional Projectile": 6,
    "Gain # Mana per enemy killed": 4,
    "#% increased Projectile Speed": 3,
    "# to Dexterity": 3,
    "# to Accuracy Rating": 3,
    "Gain # Life per enemy killed": 2,
    "#% Surpassing chance to Pierce a target": 2,
  },
  gloves: { ...COMMON, ...EVASION, ...FLAT_ATTACK, "#% increased Attack Speed": 8, "# to maximum Life": 7 },
  ring: {
    ...COMMON,
    ...FLAT_ATTACK,
    "# to maximum Life": 7,
    "# to Evasion Rating": 3,
    "#% increased Lightning Damage": 4,
  },
  amulet: {
    ...COMMON,
    ...EVASION,
    "# to Level of all Projectile Skills": 9,
    "# to maximum Life": 8,
    "#% increased maximum Life": 7,
    "# to Spirit": 7,
  },
  belt: {
    ...COMMON,
    "# to maximum Life": 10,
    "# to Strength": 5,
    "#% increased Flask Life Recovery rate": 3,
    "#% increased Flask Mana Recovery rate": 3,
    "#% increased Flask Charges gained": 3,
    "Flasks gain # charges per Second": 3,
  },
  body_armour: { ...COMMON, ...EVASION, "# to maximum Life": 10, "# to Spirit": 7 },
  helmet: { ...COMMON, ...EVASION, "# to maximum Life": 10 },
  boots: { ...COMMON, ...EVASION, "#% increased Movement Speed": 10, "# to maximum Life": 9 },
};

// Чем дальше сопротивление от 75%, тем оно важнее.
const need = (now) => Math.max(1, Math.min(10, 2 + (75 - now) / 6));

function resistWeights({ fire, cold, lightning, chaos }) {
  const f = need(fire), c = need(cold), l = need(lightning);
  return {
    "#% to Fire Resistance": f,
    "#% to Cold Resistance": c,
    "#% to Lightning Resistance": l,
    "#% to Chaos Resistance": Math.min(6, need(chaos)),
    "#% to all Elemental Resistances": Math.min(10, f + c + l),
    "#% to Fire and Cold Resistances": Math.min(10, f + c),
    "#% to Fire and Lightning Resistances": Math.min(10, f + l),
    "#% to Cold and Lightning Resistances": Math.min(10, c + l),
  };
}

// Два этапа. penalty: сколько сопротивлений стихиям снимает игра, −50% в шестой главе и −60% после неё.
// Пока у этапа нет своих важностей, работают важности прокачки.
const STAGES = {
  leveling: { name: "Прокачка", title: "Lightning Arrow Deadeye leveling", author: "Fubgun", skill: "Lightning Arrow", penalty: -50, guide: GUIDE, weights: WEIGHTS },
  farmer: { name: "После кампании", title: "Lightning Arrow Farmer", author: "Fubgun", skill: "Lightning Arrow", penalty: -60, guide: "https://mobalytics.gg/poe-2/builds/lightning-arrow-farmer-fubgun", weights: null },
};
const ready = (stage) => !!STAGES[stage]?.weights;
const weightsFor = (slot, profile) => ({ ...resistWeights(profile), ...(STAGES[ready(profile.stage) ? profile.stage : "leveling"].weights[slot]) });

// Что важнее при размене. Числа: во сколько раз процент урона дороже процента живучести.
const FOCUS = { even: { name: "Поровну", damage: 1, life: 1 }, damage: { name: "Урон", damage: 2, life: 1 }, life: { name: "Живучесть", damage: 1, life: 2 } };

// Что урон и живучесть не показывают. Потерю этого называем отдельно, а игрок может запретить терять любое из них.
// field: что смотреть в расчёте движка, refs: свойства вещи. Скорость атаки уже есть в уроне, поэтому к нему её не прибавляем.
const COMFORT = [
  { id: "speed", name: "Скорость атаки", field: "rate", refs: ["#% increased Attack Speed"] },
  { id: "run", name: "Скорость бега", field: "run", refs: ["#% increased Movement Speed"] },
  { id: "arrows", name: "Число снарядов", field: "arrows", refs: ["Bow Attacks fire # additional Arrows", "Bow Attacks have #% Surpassing chance to fire an additional Projectile"] },
  { id: "pierce", name: "Пробивание целей", unit: "%", refs: ["#% Surpassing chance to Pierce a target"] },
  { id: "flight", name: "Скорость снарядов", unit: "%", refs: ["#% increased Projectile Speed"] },
  { id: "lifekill", name: "Здоровье за убийство", refs: ["Gain # Life per enemy killed"] },
  { id: "manakill", name: "Мана за убийство", refs: ["Gain # Mana per enemy killed"] },
  { id: "charms", name: "Места под обереги", field: "charms", refs: ["Has # Charm Slot"] },
  { id: "gems", name: "Бонус к уровню камней", refs: ["Spell", "Attack", "Projectile", "Elemental", "Fire", "Cold", "Lightning", "Chaos", "Physical", "Melee", "Minion", "Mark", "Curse"].map((kind) => `# to Level of all ${kind} Skills`) },
  { id: "rarity", name: "Редкость находок", unit: "%", refs: ["#% increased Rarity of Items found in Map", "#% increased Rarity of Items found"] },
];

const DEFAULT_PROFILE = {
  scale: 100, opacity: 96, // вид карточки, в процентах
  min: 2, // прибавку меньше этой считаем незаметной
  risk: 10, // при такой потере живучести не советуем ничего
  keep: [], // что из COMFORT игрок не хочет терять
  pins: [], hold: [], // условия подбора комплекта: места, которые не трогать, и что не терять
  focus: "even",
  skill: "", // пусто: берём из гайда, а если его в билде нет, то самое развитое умение
  stage: "leveling",
  level: 66, str: 83, dex: 122, int: 58,
  fire: 59, cold: 24, lightning: 41, chaos: 10,
  numbersAt: Date.parse("2027-01-01"), // когда эти цифры сверены с игрой
  hotkey: "F4", wearKey: "F5", viewKey: "F7", brief: false,
};

module.exports = { FOCUS, COMFORT, GUIDE, WEIGHTS, STAGES, ready, weightsFor, DEFAULT_PROFILE };
