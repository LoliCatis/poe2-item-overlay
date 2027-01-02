"use strict";
const { gain, START } = require("./aims");
const { MAIN } = require("./places");
// Какие бывают билды и насколько каждый стат полезен. Ниже важность от 0 до 10 для Lightning Arrow Deadeye на прокачке.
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

// Где сейчас персонаж. penalty: сколько сопротивлений стихиям снимает игра, −50% в шестой главе и −60% после неё.
// К гайду это не относится: этап у персонажа один, какой бы билд ни был выбран.
const STAGES = { leveling: { name: "В кампании", penalty: -50 }, farmer: { name: "После кампании", penalty: -60 } };
// Штраф растёт с каждой главой, а на какой игрок, видно по уровню: [с какого уровня, штраф, сколько стихий там хватает].
// Уровни это начало глав в данных игры. Сколько хватает, наша оценка: новичку незачем гнаться за пределом.
const ACTS = [[1, 0, 0], [16, -10, 20], [33, -20, 30], [46, -30, 45], [54, -40, 60], [61, -50, 75]];
const actAt = (level) => { const [, penalty, enough] = ACTS.filter(([from]) => from <= (level || 100)).at(-1); return { penalty, enough }; };
// Гайды: ориентир, по которому можно смотреть вещи. Числа персонажа они не меняют.
// weights: важности статов. Если их нет, берём пользу для самого персонажа и говорим об этом.
const GUIDES = {
  leveling: { title: "Lightning Arrow Deadeye leveling", author: "Fubgun", skill: "Lightning Arrow", guide: GUIDE, weights: WEIGHTS },
  farmer: { title: "Lightning Arrow Farmer", author: "Fubgun", skill: "Lightning Arrow", guide: "https://mobalytics.gg/poe-2/builds/lightning-arrow-farmer-fubgun", weights: null,
    // Из гайда, вариант Early: столько духа на амулете просит полный набор его умений.
    needs: { amuletSpirit: 30 },
    // Цели полного набора, вариант Early. Одни на поиск и на «Комплект». Сопротивления считаем после кампании.
    set: { title: "Farmer Early", dps: 375, // урон в секунду его лука: Obliterator Bow с качеством 20% и средними числами свойств ниже
      res: 75, chaos: 30, run: 30, spirit: 30, charms: 2, attrs: { str: 35, dex: 90, int: 20 },
      // Свойства вещей варианта Early из файла гайда. У «Adds # to #» это середина. Обязательное отдельно: его поиск требует сразу.
      // В гайде у лука «+2 ко всем умениям атак». Обычным свойством на лук выпадают только умения снарядов, для Стрелы молнии это то же самое.
      gear: {
        bow: [["# to Level of all Projectile Skills", 2], ["#% increased Physical Damage", 155], ["Adds # to # Physical Damage", 28.5], ["Adds # to # Lightning Damage", 24.5]],
        quiver: [["# to Level of all Projectile Skills", 1], ["#% increased Attack Speed", 14], ["#% increased Projectile Speed", 36], ["#% increased Damage with Bow Skills", 36], ["Adds # to # Lightning damage to Attacks", 30.5]],
        helmet: [["# to maximum Life", 140], ["#% to Fire Resistance", 26], ["#% to Chaos Resistance", 20], ["# to Evasion Rating", 108]],
        body_armour: [["#% increased Evasion Rating", 92], ["#% to Cold Resistance", 31], ["#% to Chaos Resistance", 24], ["# to Evasion Rating", 142], ["# to Dexterity", 25]],
        gloves: [["#% increased Attack Speed", 14], ["Adds # to # Lightning damage to Attacks", 24.5], ["Adds # to # Cold damage to Attacks", 20.5], ["Adds # to # Physical Damage to Attacks", 14]],
        boots: [["#% increased Movement Speed", 35], ["# to maximum Life", 100], ["#% to Lightning Resistance", 31], ["#% to Cold Resistance", 21], ["# to Evasion Rating", 80], ["# to Dexterity", 28]],
        amulet: [["# to Level of all Projectile Skills", 3], ["# to maximum Life", 120]],
        belt: [["# to maximum Life", 120], ["# to Strength", 31], ["#% to Fire Resistance", 31], ["#% to Cold Resistance", 31]],
        ring: [["Adds # to # Cold damage to Attacks", 20.5], ["Adds # to # Lightning damage to Attacks", 21], ["Adds # to # Physical Damage to Attacks", 10.5], ["#% to Chaos Resistance", 12]],
      },
      // Мелочи, которые на сайте ищут по названию: в урон и живучесть движка они не входят.
      small: [{ name: "Флакон маны", type: "Ultimate Mana Flask", ref: "explicit.stat_173226756", min: 50 }, { name: "Оберег от хаоса", type: "Amethyst Charm" }, { name: "Оберег от заморозки", type: "Thawing Charm" }, { name: "Оберег от замедления", type: "Silver Charm" }] } },
};
const ready = (target) => !!GUIDES[target]?.weights;

// Польза без гайда. Урон и живучесть от каждого свойства меряет движок на самом персонаже (worth, см. room.js),
// а здесь только то, чего в этих двух числах не видно.
const LIFE = { "# to maximum Life": 7 };
const PLAIN = { ...ATTRS, "# to Dexterity": 3, "# to Strength": 3, "# to Intelligence": 3, ...SUSTAIN, "#% increased Rarity of Items found in Map": 2, "# to Stun Threshold": 1, "Leeches #% of Physical Damage as Mana": 3, "Leeches #% of Physical Damage as Life": 3 };
const SHOTS = { "#% increased Projectile Speed": 2, "#% Surpassing chance to Pierce a target": 2 };
const ALWAYS = {
  ...Object.fromEntries(MAIN.map((s) => [s, s === "sceptre" ? { ...PLAIN, "# to Spirit": 5 } : PLAIN])), shield: { ...PLAIN, ...LIFE }, focus: PLAIN,
  bow: { ...PLAIN, "Bow Attacks fire # additional Arrows": 5, "Bow Attacks have #% Surpassing chance to fire an additional Projectile": 5 },
  quiver: { ...PLAIN, "Bow Attacks have #% Surpassing chance to fire an additional Projectile": 5, ...SHOTS },
  gloves: { ...PLAIN, ...LIFE }, ring: { ...PLAIN, ...LIFE }, helmet: { ...PLAIN, ...LIFE },
  amulet: { ...PLAIN, ...LIFE, "# to Spirit": 5 }, body_armour: { ...PLAIN, ...LIFE, "# to Spirit": 5 },
  belt: { ...PLAIN, ...LIFE, "#% increased Flask Life Recovery rate": 3, "#% increased Flask Mana Recovery rate": 3, "#% increased Flask Charges gained": 3, "Flasks gain # charges per Second": 3 },
  boots: { ...PLAIN, ...LIFE, "#% increased Movement Speed": 10 },
};
// Самое полезное на этом месте свойство получает 10, остальные по отношению к нему. STRONG: прибавка в процентах,
// с которой свойство вообще может быть самым важным: иначе на бедном месте важной стала бы мелочь.
// MUCH: с этой прибавки свойство важно само по себе. Иначе рядом с физическим уроном лука (+60%) и скорость атаки с её +15% выглядела бы мелочью.
const STRONG = 4, MUCH = 15, NOTHING = 0.3;
function worthWeights(list = {}, focus = "even") {
  const gains = Object.entries(list).map(([ref, e]) => [ref, gain(e, focus)]);
  const top = Math.min(MUCH, Math.max(STRONG, ...gains.map((g) => g[1])));
  return Object.fromEntries(gains.map(([ref, g]) => [ref, g < NOTHING ? 0 : Math.max(1, Math.min(10, Math.round((g / top) * 100) / 10))]));
}
const larger = (...lists) => lists.reduce((all, list) => { for (const [k, v] of Object.entries(list)) all[k] = Math.max(all[k] ?? 0, v); return all; }, {});
// Чего в ответе нет, пользу того без гайда никто не мерил, и это не то же, что «не нужно».
function weightsFor(slot, profile) {
  if (ready(profile.target)) return { ...resistWeights(profile), ...GUIDES[profile.target].weights[slot] };
  return larger(ALWAYS[slot] || {}, worthWeights(profile.worth?.[slot], profile.focus), resistWeights(profile));
}
// Сколько процентов даёт именно это значение свойства. null: без гайда не меряли или судим по гайду.
function realGain(slot, ref, value, profile) {
  const e = !ready(profile.target) && profile.worth?.[slot]?.[ref];
  return e && e.at > 0 ? (gain(e, profile.focus) * value) / e.at : null;
}
const measured = (profile, weights, ref) => ready(profile.target) || ref in weights;

// Что урон и живучесть не показывают. Потерю этого называем отдельно, а игрок может запретить терять любое из них.
// field: что смотреть в расчёте движка, refs: свойства вещи. Скорость атаки уже есть в уроне, поэтому к нему её не прибавляем.
const COMFORT = [
  { id: "speed", name: "Скорость атаки", field: "rate", refs: ["#% increased Attack Speed"] },
  { id: "run", name: "Скорость бега", field: "run", refs: ["#% increased Movement Speed"] },
  { id: "arrows", name: "Число снарядов", field: "arrows", refs: ["Bow Attacks fire # additional Arrows", "Bow Attacks have #% Surpassing chance to fire an additional Projectile"] },
  { id: "pierce", name: "Пронзание целей", unit: "%", refs: ["#% Surpassing chance to Pierce a target"] },
  { id: "flight", name: "Скорость снарядов", unit: "%", refs: ["#% increased Projectile Speed"] },
  { id: "lifekill", name: "Здоровье за убийство", refs: ["Gain # Life per enemy killed"] },
  { id: "manakill", name: "Мана за убийство", refs: ["Gain # Mana per enemy killed"] },
  { id: "charms", name: "Места под обереги", field: "charms", refs: ["Has # Charm Slot"] },
  { id: "gems", name: "Бонус к уровню камней", refs: ["Spell", "Attack", "Projectile", "Elemental", "Fire", "Cold", "Lightning", "Chaos", "Physical", "Melee", "Minion", "Mark", "Curse"].map((kind) => `# to Level of all ${kind} Skills`) },
  { id: "rarity", name: "Редкость находок", unit: "%", refs: ["#% increased Rarity of Items found in Map", "#% increased Rarity of Items found"] },
];

const DEFAULT_PROFILE = {
  zoom: 100, scale: 100, opacity: 96, // вид карточки, в процентах
  min: 2, // прибавку меньше этой считаем незаметной
  risk: 10, // при такой потере живучести не советуем ничего
  keep: [], // что из COMFORT игрок не хочет терять
  pins: [], hold: [], // условия подбора комплекта: места, которые не трогать, и что не терять
  aim: "even", custom: { ...START }, // цель, одна на все советы: aims.js. custom: важность осей для «своей цели»
  skill: "", // пусто: самое развитое умение персонажа
  stage: "leveling",
  target: "me", // по чему смотреть вещи: me, гайд из GUIDES или свой билд из own
  goal: "", // гайд, к которому персонаж готовится: его требования напоминают, что не продавать
  grown: {}, readLog: false, logFile: "", // что взято из журнала игры, читать ли его (включает только сам игрок) и где он лежит
  levels: {}, own: [], kept: {}, // свои билды и настройки советов тех билдов, которые сейчас не выбраны
  level: 66, str: 83, dex: 122, int: 58,
  fire: 59, cold: 24, lightning: 41, chaos: 10,
  numbersAt: Date.parse("2027-01-01"), // когда эти цифры сверены с игрой
  hotkey: "F4", wearKey: "F5", viewKey: "F7", haveKey: "F6", listKey: "F3", pool: "own", full: false, spot: "tooltip", plain: false, pin: null,
};

// Новый игрок: о его персонаже мы ещё не знаем ничего. Числа выше остаются только для настроек, сохранённых старыми версиями.
// upto: null значит «вещи до моего уровня».
const FRESH = { level: 1, str: 0, dex: 0, int: 0, fire: 0, cold: 0, lightning: 0, chaos: 0, numbersAt: 0, refit: "", upto: null };
module.exports = { actAt, FRESH, COMFORT, WEIGHTS, STAGES, GUIDES, ready, weightsFor, worthWeights, realGain, measured, DEFAULT_PROFILE };
