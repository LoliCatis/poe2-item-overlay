"use strict";
// Путевой камень: насколько его свойства опасны именно этому персонажу. Числа персонажа считает движок, свойства и их пределы из файлов игры.
// Не зная чисел движка, судим по сопротивлениям. Трудность самой карты и хватит ли урона, не считаем и говорим об этом.
const DATA = require("./data/loot.json");
const { plural } = require("./words");

const plainNumbers = (l) => l.replace(/\s*\((implicit|augmented|enchant|усилено)\)/gi, "").replace(/(\d)\(-?[\d.,]+-+[\d.,]+\)/g, "$1").replace(/\s+/g, " ").trim();
const norm = (l) => plainNumbers(l).replace(/\d+(?:[.,]\d+)?/g, "#").replace(/[+−-]#/g, "#").toLowerCase();

const NAME = { fire: "огонь", cold: "холод", lightning: "молния" }, ELEMENTS = Object.keys(NAME);
const BLOW = { physical: "физические удары", fire: "удары огнём", cold: "удары холодом", lightning: "удары молнией", chaos: "удары хаосом" };
const low = (r) => [...ELEMENTS].sort((a, b) => r[a] - r[b])[0];
const say = (grade, text) => () => [grade, text];
// Пока идёт кампания, сопротивления на картах ниже тех, что видны в окне: говорим об этом прямо.
const owns = (name, v, me, only = "") => (me.later ? `после кампании ${name} будет ${v}%` : `${name} у тебя ${only}${v}%`);
const against = (key, name) => (r, me) => (r[key] >= 75 ? ["good", `${owns(name, r[key], me)}, сопротивление на пределе`] : [r[key] < 50 ? "trash" : "mid", owns(name, r[key], me, "всего ")]);
const weakest = (what) => (r, me) => [r[low(r)] < 75 ? "trash" : "mid", `${what}, а ${owns(NAME[low(r)], r[low(r)], me)}`];
// Сколько снимает проклятие карты, в файлах игры не сказано. Берём наименьшее, что Path of Building ставит этому умению. Запас сверх предела спасает.
const WEAK = 30;
function cursed(r, caps) {
  const room = (k) => r[k] - WEAK - (caps?.[k] ?? 75), k = [...ELEMENTS].sort((a, b) => Math.min(0, room(a)) - Math.min(0, room(b)) || r[a] - r[b])[0], was = Math.min(caps?.[k] ?? 75, r[k]);
  return room(k) >= 0 ? ["good", "запаса сопротивлений хватит и под проклятием"] : ["trash", `под проклятием ${NAME[k]} ${Math.round(was)}% станет примерно ${Math.round(Math.min(was, r[k] - WEAK))}%`];
}
// trash: опасно, mid: учти, good: не страшно. Числа персонажа берём, где они есть, остальное правила самой игры.
const RULES = {
  MonsterDamageAsFire: against("fire", "огонь"), MonsterDamageAsCold: against("cold", "холод"), MonsterDamageAsLightning: against("lightning", "молния"),
  MonsterDamageAsChaos: (r, me) => [r.chaos >= 60 ? "good" : r.chaos < 30 ? "trash" : "mid", owns("хаос", r.chaos, me)],
  MonstersElementalPenetration: weakest("сопротивления станут слабее"), PlayerMaximumResists: weakest("предел сопротивлений упадёт"), PlayerElementalWeakness: (r, me) => cursed(r, me.caps),
  MonsterDamageIncrease: say("mid", "бьют больнее любым уроном"), MonsterSpeedIncrease: say("mid", "от быстрых труднее уйти"), MonsterCritIncrease: say("mid", "бывают внезапные сильные удары"),
  PlayerRecoveryRate: say("mid", "здоровье восстанавливается медленнее"),
  PlayerFlaskChargeGain: (r, me) => (dry(me) ? [me.mana.seconds < DRY ? "trash" : "mid", `флаконы копятся медленнее, а маны у тебя на ${me.mana.seconds} с стрельбы`] : ["mid", "флаконы копятся медленнее"]),
  PlayerCooldownRecovery: say("mid", "умения с перезарядкой готовы реже"), PlayerTemporalChains: say("mid", "ты действуешь медленнее"), PlayerEnfeeble: say("mid", "ты наносишь меньше урона"),
  MonsterBleeding: say("mid", "поможет оберег от кровотечения"), MonsterPoisoning: say("mid", "поможет оберег от отравления"), MonsterElementAilmentChance: say("mid", "чаще лёд, шок и поджог"),
  MonsterStunBuildup: say("mid", "чаще оглушают"), SpreadBurningGround: say("mid", "не стой на горящей земле"), SpreadChilledGround: say("mid", "на льду ты медленнее"), SpreadShockedGround: say("mid", "на ней ты получаешь больше урона"),
  MonsterLifeIncrease: say("good", "дольше убивать"), MonsterElementalResistances: say("good", "дольше убивать стихиями"), MonsterArmoured: say("good", "защищает их от физического урона"), MonsterEvasive: say("good", "чаще промахи"),
  MonsterEnergyShield: say("good", "дольше убивать"), MonsterStunAilmentThreshold: say("good", "труднее оглушить и заморозить"), MonsterArmourBreak: say("good", "важно только с бронёй"),
  MonsterAccuracy: (r, me) => (me.evade != null && me.evade < DODGE ? ["good", "на уклонение ты не опираешься"] : ["mid", "уклонение спасает реже"]),
  MonstersBaseSelfCriticalMultiplier: say("good", "криты слабее"), MonstersCurseEffectOnSelf: say("good", "проклятия слабее"), Effectiveness: say("mid", "монстры сильнее, но и награда больше"),
};
const DRY = 30, SHORT = 60, DODGE = 30; // секунд стрельбы без флакона; процент уклонения, на который уже рассчитывают
const dry = (me) => me.mana?.seconds != null && me.mana.seconds < SHORT;

// --- Насколько больнее станет ---
// Доля полученного урона меняется вместе с сопротивлением, добавочный урон ложится поверх основного. Вернёт для каждого типа, во сколько раз удар больнее, и какой удар ещё переживёшь.
const EXTRA = { MonsterDamageAsFire: "fire", MonsterDamageAsCold: "cold", MonsterDamageAsLightning: "lightning", MonsterDamageAsChaos: "chaos" };
const COUNTED = new Set([...Object.keys(EXTRA), "MonsterDamageIncrease", "MonstersElementalPenetration", "PlayerMaximumResists"]);
function blows(me, mods, boss = null) {
  const sum = (ref) => mods.filter((m) => m.ref === ref).reduce((a, m) => a + m.value, 0);
  const weak = sum("Curse"), pen = sum("MonstersElementalPenetration"), cap = sum("PlayerMaximumResists"), more = 1 + sum("MonsterDamageIncrease") / 100;
  const was = {}, now = {}, hold = {};
  for (const k of Object.keys(BLOW)) {
    const top = me.caps?.[k] ?? 75, ele = ELEMENTS.includes(k), had = k === "physical" ? 0 : Math.min(top, me.resists[k]), got = k === "physical" ? 0 : Math.min(top - cap, me.resists[k] - (ele ? weak : 0));
    was[k] = had; now[k] = ele && got > 0 ? Math.max(0, got - pen) : got;
    // Движок мерил с сопротивлениями нынешнего этапа, переводим на те, что будут на карте.
    hold[k] = me.hits[k] * (100 - (k === "physical" ? 0 : Math.min(top, me.measured[k]))) / (100 - had);
  }
  const taken = (k, r) => (100 - was[k]) / (100 - r[k]) * hold[k];
  const extra = mods.filter((m) => EXTRA[m.ref]).reduce((a, m) => a + m.value / 100 / taken(EXTRA[m.ref], now), 0);
  const left = Object.fromEntries(Object.keys(BLOW).map((k) => [k, 1 / (more * (1 / taken(k, now) + extra))]));
  const pain = Object.fromEntries(Object.keys(BLOW).map((k) => [k, hold[k] / left[k]]));
  const first = (o, sign, of = Object.keys(o)) => [...of].sort((a, b) => sign * (o[a] - o[b]))[0], before = first(hold, 1);
  // Крепкое место пусть слабеет: считаем только те удары, что становятся почти так же опасны, как самый слабый, и если запаса против босса немного.
  const worst = first(pain, -1, Object.keys(BLOW).filter((k) => left[k] < hold[before] * NEAR && (!boss || left[k] < boss * SPARE)));
  return { was, now, hold, left, pain, worst, top: pain[worst] ?? 1, weak: first(left, 1), before };
}
const HURT = 1.12, SORE = 1.3, DEADLY = 1.6, NEAR = 1.5, HIDE = 1.2, SPARE = 2.5, TIGHT = 1.25; // во сколько раз больнее: учти, осторожно, отложи. Пороги наши, в игре не мерили
const ready = (me) => !!(me.hits && me.measured && Object.keys(BLOW).every((k) => me.hits[k] > 0));
const more = (x) => `${Math.round((x - 1) * 100)}%`;
function hurt(b) {
  const k = b.worst, r = k !== "physical" && Math.round(b.was[k]) !== Math.round(b.now[k]) ? `: сопротивление ${Math.round(b.was[k])}% станет ${Math.round(b.now[k])}%` : "";
  return `${BLOW[k]} больнее на ${more(b.top)}${r}`;
}
// Сильный удар босса карты. Так его оценивает Path of Building: урон монстра этого уровня, полтора за размах и вчетверо за босса. Это ориентир, не точное число из игры.
const MONSTER = [212, 219, 226, 233, 240, 248, 256, 263, 271, 280, 288, 297, 306, 315, 324, 334, 344, 354];
const bossHit = (tier) => (tier > 0 && MONSTER[tier - 1] ? MONSTER[tier - 1] * 1.5 * 4 : null);
const round = (n) => (Math.round(n / 50) * 50).toLocaleString("ru");

// --- Сочетания: по одному терпимо, вместе усиливают друг друга ---
const ANY_HIT = [...Object.keys(EXTRA), "MonsterDamageIncrease", "MonstersElementalPenetration"], TOUGH = ["MonsterLifeIncrease", "MonsterElementalResistances", "MonsterEnergyShield", "PlayerEnfeeble"];
const PAIRS = [
  { a: ["PlayerFlaskChargeGain"], b: TOUGH, when: dry, say: (me) => `маны на ${me.mana.seconds} с стрельбы, монстры живут дольше, а флаконы копятся медленнее` },
  { a: TOUGH, b: TOUGH, when: (me) => me.mana?.seconds < DRY, say: (me) => `монстры живут дольше, а маны у тебя на ${me.mana.seconds} с стрельбы` },
  { a: ["PlayerRecoveryRate"], b: ["MonsterBleeding", "MonsterPoisoning", "SpreadBurningGround"], say: () => "здоровье уходит постоянно, а возвращается медленнее" },
  { a: ["PlayerRecoveryRate"], b: ["PlayerFlaskChargeGain"], say: () => "и здоровье, и флаконы восстанавливаются медленнее" },
  { a: ["MonsterSpeedIncrease"], b: ["SpreadChilledGround", "PlayerTemporalChains"], say: () => "монстры быстрее, а ты медленнее: не уйти" },
  { a: ["MonsterAccuracy"], b: ["MonsterSpeedIncrease", "MonsterCritIncrease"], when: (me) => me.evade >= DODGE, say: () => "уклонение спасает реже, а бьют чаще и сильнее" },
  { a: ["MonsterCritIncrease"], b: ANY_HIT, when: (me, b) => !b || b.top >= HURT, say: () => "криты складываются с добавочным уроном" },
  { a: ["PlayerElementalWeakness"], b: ["MonstersElementalPenetration", "PlayerMaximumResists", ...Object.keys(EXTRA).slice(0, 3)], say: () => "проклятие и другое свойство вместе бьют по сопротивлениям" },
  { a: ["SpreadShockedGround"], b: ANY_HIT, when: (me, b) => !b || b.top >= HURT, say: () => "на заряженной земле удары ещё больнее" },
];
const pairs = (refs, me, b) => PAIRS.filter((p) => (!p.when || p.when(me, b)) && p.a.some((x) => refs.includes(x) && p.b.some((y) => y !== x && refs.includes(y)))).map((p) => p.say(me));

const HARD = ["MonsterDamageIncrease", "MonsterSpeedIncrease", "MonsterCritIncrease", "PlayerRecoveryRate", "Effectiveness"];
const MARK = { trash: "Опасно", mid: "Учти", good: "Не страшно" }, ORDER = ["trash", "mid", "good", "unknown"];
// Одно свойство: насколько опасно само по себе.
function rule(mod, me, boss) {
  if (!ready(me) || !COUNTED.has(mod.ref)) return RULES[mod.ref](me.resists, me);
  const b = blows(me, [mod], boss);
  return b.top < 1.01 ? ["good", "слабых мест не задевает"] : [b.top >= SORE ? "trash" : b.top >= HURT ? "mid" : "good", hurt(b)];
}
const first = (text) => Number((text.match(/\d+(?:[.,]\d+)?/) || ["0"])[0].replace(",", "."));
// Строки, которые свойствами не бывают: пояснения, уровень, подсказка игры.
const NOT_MOD = /^(?:-+$|[{(]|$|(?:Item Level|Уровень предмета|Requires|Требуется|Note|Примечание)|Can be used|Travel to|Можно использовать|Используйте|Путь |Corrupted$|Осквернено$|Mirrored$|Отражено$|Unidentified|Неопознано)/i;
const ILVL = /^(?:Item Level|Уровень предмета): /i, TALK = /\d|монстр|игрок|област|monster|player|area/i;
// Какие строки камня могут быть свойствами. До уровня предмета идут только его характеристики, сразу после него сами свойства: там незнакомо всё, чего нет в файлах игры.
// Ниже лежат пояснения игры. Их дословно не знаем, поэтому там настораживают только строки с числами или про монстров, игроков и область.
function modLines(map) {
  const parts = [[]];
  for (const l of map.body) { if (/^-+$/.test(l)) parts.push([]); else parts.at(-1).push(l); }
  const list = parts.filter((p) => p.length), at = list.findIndex((p) => p.some((l) => ILVL.test(l)));
  return list.slice(at + 1).flatMap((p, i) => { const sure = (at >= 0 && !i && !map.plain) || p.some((l) => DATA.maps[norm(l)]);
    return p.map((text) => ({ text, odd: !NOT_MOD.test(text) && (sure || (TALK.test(text) && (at >= 0 || !/: /.test(text)))) })); });
}
// --- Что проверить перед входом ---
// Берём только то, с чем игрок может что-то сделать до входа. charm: оберег, который от этого спасает, надетый второй раз не советуем.
const READY = [
  ["PlayerFlaskChargeGain", (me) => (dry(me) ? "флакон маны заряжен" : "флаконы заряжены")], ["MonsterStunBuildup", "оберег от оглушения", "Stone Charm"], ["MonsterBleeding", "оберег от кровотечения", "Staunching Charm"], ["MonsterPoisoning", "оберег от яда", "Antidote Charm"],
  ["SpreadBurningGround", "оберег от поджога", "Dousing Charm"], ["SpreadChilledGround", "оберег от заморозки", "Thawing Charm"], ["MonsterElementAilmentChance", "оберег от заморозки", "Thawing Charm"], ["SpreadShockedGround", "оберег от шока", "Grounding Charm"],
  ["PlayerElementalWeakness", "запас стихий сверх предела"], ["PlayerRecoveryRate", "флакон здоровья заряжен"], ["PlayerTemporalChains", "флаконы заряжены"],
];
const CHECKS = 3;
function checksOf(stats, me) {
  const of = (g) => stats.filter((s) => s.grade === g).map((s) => s.ref), refs = [...of("trash"), ...of("mid")];
  const all = refs.map((ref) => READY.find(([r]) => r === ref)).filter((x) => x && !(x[2] && me.charms?.includes(x[2]))).map(([, say]) => (typeof say === "function" ? say(me) : say));
  return [...new Set(all)].slice(0, CHECKS);
}
// --- Ради чего идти ---
// Верхние строки камня: игра складывает их из наград самих свойств. Нет строк в тексте, складываем сами.
const TOP = { rare: /^(?:Monster Rarity|Редкость монстров): \+?(\d+)%/im, stones: /^(?:Waystone Drop Chance|Шанс выпадения путевого камня): \+?(\d+)%/im, rarity: /^(?:Item Rarity|Редкость предметов): \+?(\d+)%/im,
  pack: /^(?:(?:Monster )?Pack Size|Размер групп монстров): \+?(\d+)%/im, power: /^(?:Monster Effectiveness|Эффективность монстров): \+?(\d+)%/im };
const LIVES = /^(?:Revives Available|Доступно возрождений): (\d+)/im;
function paid(text, mods) {
  const own = Object.fromEntries(Object.entries(TOP).map(([k, re]) => [k, text.match(re)]).filter(([, m]) => m).map(([k, m]) => [k, +m[1]]));
  if (Object.keys(own).length) return own;
  const sum = {};
  for (const m of mods) for (const [k, n] of Object.entries(DATA.pays[m.ref] || {})) sum[k] = (sum[k] || 0) + n;
  return sum;
}
// Третье число: сколько в среднем даёт одно свойство. Без него камни с их большими процентами всегда были бы первыми.
const PAY = [["rare", "редких монстров", 21], ["rarity", "редкость вещей", 13], ["pack", "монстров в группах", 8], ["stones", "путевых камней", 15]];
const payLine = (p, from, to, word) => { const l = PAY.filter(([k]) => p[k]).sort(([a, , x], [b, , y]) => p[b] / y - p[a] / x).slice(from, to).map(([k, name]) => `${name} +${p[k]}%`); return l.length ? `${word}: ${l.join(", ")}` : ""; };
// me: { resists: после кампании, level, caps, hits и measured: удары, которые переживёшь, и сопротивления, с которыми их мерил движок, mana, evade }
function judgeMap(map, me) {
  const { level } = me;
  const base = { name: map.name, base: map.tier ? `Путевой камень, уровень ${map.tier}` : "Путевой камень", icon: "move", rarity: "other", stats: [], facts: [] };
  const stop = (label, why, tone) => ({ ...base, advice: { label, why, tone } });
  if (/^(Unidentified|Неопознано)/m.test(map.text)) return stop("Сначала опознай", "свойства скрыты, среди них могут быть опасные", "mid");
  const mods = [], stats = [], strange = [], boss = bossHit(map.tier);
  let reward = 0;
  for (const { text: raw, odd } of modLines(map)) {
    const key = DATA.maps[norm(raw)];
    if (key === "Reward") { reward++; continue; }
    if (key && RULES[key]) {
      if (mods.some((m) => m.ref === key)) continue;
      const mod = { ref: key, value: first(plainNumbers(raw)) }, [grade, use] = rule(mod, me, boss);
      mods.push(mod);
      stats.push({ text: plainNumbers(raw), ref: key, grade, label: MARK[grade], use, weight: 1, range: "" });
    } else if (odd) strange.push(plainNumbers(raw));
  }
  for (const text of strange) stats.push({ text, grade: "unknown", label: "Не распознал", weight: 0 });
  stats.sort((a, b) => ORDER.indexOf(a.grade) - ORDER.indexOf(b.grade));
  const sure = ready(me), b = sure ? blows(me, mods, boss) : null, together = pairs(mods.map((m) => m.ref), me, b);
  const bad = stats.filter((s) => s.grade === "trash"), some = stats.filter((s) => s.grade === "mid").length, hard = stats.filter((s) => HARD.includes(s.ref)).length, area = map.tier && 64 + map.tier, ahead = area && level && area - level;
  const thin = b && boss && b.left[b.weak] < boss, slim = thin && b.hold[b.before] < boss;
  // Под проклятием удар босса может стать смертельным, хотя без него запас был.
  const hex = b && boss && !thin && mods.some((m) => m.ref === "PlayerElementalWeakness") ? blows(me, [...mods, { ref: "Curse", value: WEAK }], boss) : null, doom = hex && hex.left[hex.weak] < boss * 0.85;
  const blow = "по прикидке сильный удар босса может убить";
  // На карточке только то, что решает: сколько попыток, ради чего идти, держишь ли босса. Числа и оговорки открывает F7.
  const pay = paid(map.text, mods), lives = map.text.match(LIVES), tries = lives && +lives[1] + 1, tight = b && boss && !thin && b.left[b.weak] < boss * TIGHT;
  const need = tries === 1 ? "Одна попытка: умрёшь, и карта закроется" : "";
  const facts = [payLine(pay, 0, 2, "Добыча"), tight && "По прикидке удар босса близок к твоему пределу.", ahead >= 3 && `Монстры ${area} уровня, это на ${ahead} выше твоего.`, !stats.length && !reward && "Свойств нет: идти безопаснее, но и добычи меньше."].filter(Boolean);
  const notes = [tries === 1 ? "После смерти в карту не вернуться: всё, что осталось на земле, пропадёт, а для новой попытки нужен другой камень." : tries && `Попыток на карту: ${tries}.`,
    payLine(pay, 2, 9, "Ещё добыча"), pay.power && `Эффективность монстров +${pay.power}%: они крепче, зато опыта и вещей с них больше.`,
    b && boss && `Прикидка по обычному боссу карты ${64 + map.tier} уровня, не по конкретному бою. Его сильный удар около ${round(boss)}: так Path of Building считает урон монстра этого уровня, ×1,5 за размах и ×4 за босса. Берём худший случай, весь удар одного типа.`,
    b && boss && `Слабее всего ты держишь ${BLOW[b.weak]}: до ${round(b.left[b.weak])} за раз${b.hold[b.before] - b.left[b.weak] >= 50 ? `, без этих свойств до ${round(b.hold[b.before])}` : ""}. Настоящий удар может быть и сильнее.`,
    hex && doom && `Под проклятием переживёшь до ${round(hex.left[hex.weak])}.`, together.length > 1 && `Ещё: ${together.slice(1).join("; ")}.`,
    stats.length && `Сужу по ${sure ? "защите и мане" : "сопротивлениям"} после кампании. Хватит ли урона, не считаю.`].filter(Boolean);
  const heavy = !b || b.top >= HURT || thin; // пара свойств откладывает карту, только если и удары стали заметно больнее
  const checks = checksOf(stats, me), no = (why) => ({ label: "Не иди", tone: "trash", why }), slow = (why) => ({ label: checks.length ? "Можно с подготовкой" : "Можно, но осторожно", tone: "mid", why });
  const rest = bad.filter((s) => !sure || !COUNTED.has(s.ref)); // посчитанные движком уже внутри общего числа
  const advice = b?.top >= DEADLY ? no(hurt(b)) : thin && !slim && b.left[b.weak] < boss * 0.85 ? no(blow) : doom ? no("по прикидке под проклятием сильный удар босса может убить") : heavy && (together.length > 1 || (together.length && (bad.length || b?.top >= SORE))) ? no(together[0])
    : rest.length > 1 ? no(`для тебя опасны ${plural(rest.length, "свойство", "свойства", "свойств")}`) : hard > 2 ? no(`${plural(hard, "тяжёлое свойство", "тяжёлых свойства", "тяжёлых свойств")} сразу, вместе они складываются`)
    : b?.top >= SORE ? slow(hurt(b)) : rest.length ? slow(rest[0].use) : together.length ? slow(together[0]) : thin ? slow(blow) : some > (sure ? 2 : 1) ? slow(`${plural(some, "неприятное свойство", "неприятных свойства", "неприятных свойств")} сразу, вместе они складываются`)
      : strange.length ? { label: "Не уверен", tone: "unknown", why: "понял не все свойства, прочитай их сам" } : ahead >= 3 ? slow("монстры заметно выше уровнем") : { label: "Можно идти", tone: "good", why: "опасного для тебя в свойствах нет" };
  return { ...base, wide: true, lined: true, advice, stats, facts, notes, need, checks: advice.tone === "mid" || (tries === 1 && advice.tone !== "trash") ? checks : [] };
}

// --- Строка поиска для тайника ---
// Игра прячет вещи, где есть любой из кусков: "!кусок|кусок". Кусок берём покороче, но не меньше 8 букв: совсем короткий нашёлся бы в названии камня или в пояснении игры.
const LIMIT = 250, GROUPS = ["1–5", "6–10", "11–15", "16"];
const groupOf = (tier) => (tier > 15 ? 3 : tier > 10 ? 2 : tier > 5 ? 1 : 0);
const cut = new Map();
function piece(ref, lang) {
  const key = `${lang}${ref}`;
  if (cut.has(key)) return cut.get(key);
  const own = DATA.tops[ref][lang].toLowerCase(), others = Object.entries(DATA.maps).filter(([, r]) => r !== ref).map(([line]) => line);
  const words = own.split("#").flatMap((part) => { const w = part.replace(/[+%-]/g, " ").trim().split(/\s+/).filter(Boolean); return w.flatMap((_, i) => w.slice(i).map((_, n) => w.slice(i, i + n + 1).join(" "))); });
  const found = words.filter((w) => w.length > 7 && own.includes(w) && !/[^а-яёa-z ,]/.test(w) && !others.some((o) => o.includes(w))).sort((a, b) => a.length - b.length)[0] || null;
  cut.set(key, found);
  return found;
}
// Свойства, с которыми камень лучше не брать на камнях этой группы. Берём худшее число группы.
function risky(me, group) {
  const boss = bossHit([5, 10, 15, 16][group]);
  return Object.entries(DATA.tops).filter(([ref, [tops, , ru]]) => RULES[ref] && (tops[group] || !ru.includes("#")))
    .map(([ref, [tops, , ru]]) => { const [grade, use] = rule({ ref, value: tops[group] }, me, boss); return { ref, text: ru.replace("#", tops[group]), grade, use, top: ready(me) && COUNTED.has(ref) ? blows(me, [{ ref, value: tops[group] }], boss).top : 1 }; })
    .filter((x) => x.grade === "trash" || x.top >= HIDE).sort((a, b) => b.top - a.top);
}
function search(me, group, lang = 2) {
  const list = [], all = risky(me, group).map((x) => ({ ...x, piece: piece(x.ref, lang) })).filter((x) => x.piece);
  const line = (l) => `"!${l.map((x) => x.piece).join("|")}"`;
  for (const x of all) if (line([...list, x]).length <= LIMIT) list.push(x);
  return { group, groups: GROUPS, list: list.map(({ text, use }) => ({ text, use })), line: list.length ? line(list) : "" };
}
module.exports = { judgeMap, search, piece, blows, groupOf, plainNumbers, RULES, NAME, LIMIT, GROUPS };
