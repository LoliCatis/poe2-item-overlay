"use strict";
// Валюта, усилители, предзнаменования, камни умений и путевые камни. Только подсказка: эти вещи не надевают и в историю не пишут.
// Цену добавляет appraise.js, здесь её нет: в файлах игры цен не бывает.
const DATA = require("./data/loot.json"), GEMS = require("./data/gems.json"), SUPPORTS = require("./data/supports.json");
const { options, potential } = require("./potential");
const { judge } = require("./judge");
const { plural } = require("./words");
const { knows } = require("./market");
const { judgeMap, plainNumbers, NAME } = require("./waystone");

const BY_NAME = new Map();
for (const [en, [ru, kind, text, runes]] of Object.entries(DATA.things)) for (const n of [en, ru]) if (!BY_NAME.has(n.toLowerCase())) BY_NAME.set(n.toLowerCase(), { en, ru, kind, text, runes });
const RU_GEM = Object.fromEntries(Object.entries(GEMS).map(([en, ru]) => [ru.toLowerCase(), en]));
const GEM_CLASS = /^(Skill Gems|Support Gems|Meta Gems|Камни умений|Камни поддержки|Мета-камни)/i;
const MAP = /^(Waystones|Путевые камни)$/i, MAP_NAME = /(?:Waystone \(Tier |Путевой камень \(Ур\. )(\d+)\)/i;

const lines = (text) => text.replace(/\u200b/g, "").trim().split(/\r?\n/).map((l) => l.trim());

// Сколько штук в стопке: «Размер стопки: 5/20».
const stackOf = (text) => parseInt(((text.match(/^(?:Stack Size|Размер стопки): ([\d\s\u00a0.,]+)\//m) || [])[1] || "1").replace(/\D/g, ""), 10) || 1;
// Узнаём по разделу из шапки или по точному имени. Ничего не узнали, значит это обычная вещь.
function readLoot(text) {
  const all = lines(text), head = all.slice(0, Math.max(0, all.indexOf("--------"))), body = all.slice(head.length);
  const itemClass = (head[0] || "").split(": ").slice(1).join(": "), names = head.slice(1).filter((l) => !/^(Rarity|Редкость): /.test(l));
  const tier = names.map((n) => n.match(MAP_NAME)).find(Boolean);
  if (MAP.test(itemClass) || tier) return { kind: "map", name: names[0] || "", tier: tier ? +tier[1] : +((text.match(/^(?:Waystone Tier|Уровень путевого камня): (\d+)/m) || [])[1] || 0), text, body, plain: /^(Rarity|Редкость): (Normal|Обычный)/m.test(text) };
  if (GEM_CLASS.test(itemClass)) { const en = names.map((n) => (GEMS[n] ? n : RU_GEM[n.toLowerCase()])).find(Boolean); return { kind: "gem", name: names[0] || "", en: en || names[0] || "" }; }
  const thing = names.map((n) => BY_NAME.get(n.toLowerCase())).find(Boolean);
  if (thing) return { ...thing, name: thing.ru, stack: stackOf(text) };
  // Остальное, что продают на обмене: ключи, осколки, неогранённые камни. Сказать можем только цену.
  const other = !/^(Rarity|Редкость): (Normal|Magic|Rare|Unique|Обычный|Волшебный|Редкий|Уникальный)\s*$/m.test(text) && names.find(knows);
  // У неогранённого камня уровень бывает отдельной строкой, а цена у каждого уровня своя.
  const level = (text.match(/^(?:Level|Уровень): (\d+)/m) || [])[1], exact = other && level && [`${other} (Level ${level})`, `${other} (уровень ${level})`].find(knows);
  return other ? { kind: "other", name: exact || other, en: exact || other, text: "", stack: stackOf(text) } : null;
}

// --- Валюта ---
// Куда потратить: смотрим только на надетое, о котором знаем, сколько в нём свободных мест.
function spend(en, worn, profile) {
  // Слабую вещь сфера не спасёт: годятся те, о которых и карточка сказала бы «Можно улучшить».
  const fine = (w) => { const r = judge(w, profile, []); if (r.grade === "unknown") unsure.push(w.name); return ["good", "top"].includes(r.grade) && potential(w, r, profile, null)?.label === "Можно улучшить"; };
  const rows = [], o = (w) => options(w, profile), rare = /^(Greater|Perfect) /.test(en);
  const unsure = [];
  let weak = 0;
  const places = (f) => [f.prefix && plural(f.prefix, "префикс", "префикса", "префиксов"), f.suffix && plural(f.suffix, "суффикс", "суффикса", "суффиксов")].filter(Boolean).join(" и ");
  const orb = (ru, hint, dear = true) => {
    for (const w of worn) { const x = o(w); if (!(x?.orb === ru && x.adds.length)) continue; if (dear && !fine(w)) { weak++; continue; } rows.push({ name: w.name, why: `свободно: ${places(x.free)}. Тебе полезны ${x.adds.length} из ${x.possible} возможных свойств` }); }
    const blind = worn.filter((w) => o(w)?.blind).length;
    return { rows, unsure, empty: weak > unsure.length ? "Свободное место есть только на слабых вещах, на них её жалко. Подожди хорошую находку." : unsure.length ? "О вещах со свободным местом твёрдо судить не могу." : hint, blind, rare, dear };
  };
  const quality = (slots, ru) => {
    for (const w of worn) if (slots.includes(w.slot) && !w.corrupted && o(w)?.quality === ru) rows.push({ name: w.name, why: `качество ${w.props.quality || 0}% из 20%` });
    return { rows, empty: "У надетого качество уже полное. Оставь для следующей находки.", sure: true };
  };
  if (/Exalted Orb$/.test(en) && /^(Greater |Perfect )?Exalted/.test(en)) return orb("Сфера возвышения", "Среди надетого не вижу редкой вещи со свободным местом.");
  if (/^(Greater |Perfect )?Regal Orb$/.test(en)) return orb("Сфера царей", "Она делает волшебную вещь редкой, а таких с двумя свойствами на тебе не вижу.");
  if (/^(Greater |Perfect )?Orb of Augmentation$/.test(en)) return orb("Сфера усиления", "Нужна волшебная вещь с одним свойством, на тебе таких не вижу.", false);
  if (en === "Blacksmith's Whetstone") return quality(["bow"], "Точильный камень");
  if (en === "Armourer's Scrap") return quality(["body_armour", "helmet", "gloves", "boots"], "Деталь доспеха");
  return null;
}
const TIPS = [
  [/^Vaal Orb$/, "Осторожно", "mid", "На надетое не трать: результат непредсказуем, а осквернённую вещь больше не изменить."],
  [/^(Greater |Perfect )?Chaos Orb$/, "Осторожно", "mid", "Она меняет случайное свойство и может убрать хорошее. Бери вещь, где слабых свойств больше, чем хороших."],
  [/^Orb of Annulment$/, "Осторожно", "mid", "Убирает случайное свойство, хорошее тоже может. На надетое не трать."],
  [/^Orb of Chance$/, "Осторожно", "mid", "Вещь либо станет уникальной, либо исчезнет. Используй только на обычной, которую не жалко."],
  [/^Divine Orb$/, "Придержи", "mid", "Меняет числа в пределах тех же свойств. Имеет смысл на вещи, которую будешь носить долго."],
  [/^Orb of Alchemy$/, "Для находок", "good", "Сделает редкой хорошую основу: обычную или волшебную. На редкой вещи не сработает."],
  [/^(Greater |Perfect )?Orb of Transmutation$/, "Для находок", "good", "Начни с обычной вещи на хорошей основе, дальше сфера усиления и сфера царей."],
  [/^Непредсказуемым образом/, "Осторожно", "mid", "Работает на осквернённом и может как добавить, так и отнять."],
  [/^Lesser Jeweller's Orb$/, "Для камня умения", "good", "Делает ровно 3 гнезда. Нужна, только если у камня их меньше."],
  [/^Greater Jeweller's Orb$/, "Для камня умения", "good", "Делает ровно 4 гнезда. Нужна, только если у камня их меньше. Сначала главное умение."],
  [/^Perfect Jeweller's Orb$/, "Придержи", "mid", "Делает ровно 5 гнёзд. Оставь для камня, который не будешь менять."],
  [/^Artificer's Orb$/, "Для снаряжения", "good", "Добавит гнездо под руну. Сначала вещь, которую не собираешься скоро менять."],
  [/^Gemcutter's Prism$/, "Для камня умения", "good", "Сначала камень главного умения."],
  [/^Улучшает волшебный предмет до редкого, добавляя гарантированное/, "Для находок", "good", "Нужна волшебная вещь: она станет редкой и точно получит свойство этой сущности."],
  [/^Удаляет случайное свойство и усиливает редк/, "Осторожно", "mid", "Для редкой вещи: добавит известное свойство, но уберёт случайное другое, хорошее тоже может."],
  [/^Scroll of Wisdom$/, "Опознаёт", "good", "Опознавай редкие вещи на хорошей основе, затем F4."],
];
function judgeCurrency(t, { worn, profile }) {
  const s = spend(t.en, worn, profile), tip = TIPS.find(([re]) => re.test(t.en) || re.test(t.text)), base = { name: t.ru, base: t.kind === "omen" ? "Предзнаменование" : "Валюта", icon: "rarity", rarity: "other", stats: [], facts: [], notes: t.text ? [t.text] : [] }; // описание игра показывает сама
  if (!s) return { ...base, advice: tip ? { label: tip[1], tone: tip[2], why: tip[3] } : { label: "Для справки", tone: "unknown", why: "куда выгоднее потратить, не сужу" } };
  const blind = s.blind ? [`Надетых вещей, о которых не знаю, есть ли свободное место: ${s.blind}. Нажми на них ${profile.hotkey}.`] : [];
  if (s.unsure?.length) blind.push(`Место есть и на этих вещах, но понял я на них не всё, реши сам: ${s.unsure.map((n) => `«${n}»`).join(", ")}.`);
  if (!s.rows.length) return { ...base, advice: { label: "Придержи", tone: "mid", why: s.empty }, facts: [...base.facts, ...blind] };
  const random = s.sure ? [] : ["Свойство выпадет случайное. На хорошей вещи хуже не станет, но место займёт."];
  const dear = !s.dear ? [] : ["Сфера ценная: трать, только если вещь будешь носить долго."];
  return { ...base, advice: s.dear && s.rare ? { label: "Придержи", tone: "mid", why: `это усиленная сфера, оставь её для лучшей вещи. Из надетого подошла бы «${s.rows[0].name}»` } : { label: "Есть куда потратить", tone: "good", why: `например, «${s.rows[0].name}»` }, facts: [...base.facts, ...dear, ...random, ...blind],
    stats: s.rows.map((r) => ({ text: r.name, ref: "", grade: "good", label: "Подходит", use: r.why, weight: 1, range: "" })) };
}

// --- Руны и прочие усилители ---
const FITS = { bow: ["Bow", "Crossbow Bow or Spear", "Martial Weapon", "Martial Weapon Wand or Staff", "Martial Or Caster Weapon"], helmet: ["Helmet", "Armour"], body_armour: ["Body Armour", "Armour"], gloves: ["Gloves", "Armour"], boots: ["Boots", "Armour"] };
const SLOT = { bow: "Лук", helmet: "Шлем", body_armour: "Нагрудник", gloves: "Перчатки", boots: "Сапоги" };
const ELEMENT = { fire: /сопротивлению огню/i, cold: /сопротивлению холоду/i, lightning: /сопротивлению молнии/i, chaos: /сопротивлению хаосу/i };
function judgeRune(t, { resists, later }) {
  // Места с одинаковым действием сводим в одну строку.
  const same = new Map();
  for (const [slot, keys] of Object.entries(FITS)) { const text = ["All", ...keys].flatMap((k) => t.runes?.[k] || []).join("; "); if (text) same.set(text, [...(same.get(text) || []), SLOT[slot]]); }
  const stats = [...same].map(([text, slots]) => ({ text: `${slots.map((s, i) => (i ? s.toLowerCase() : s)).join(", ")}: ${text}`, ref: "", weight: 0, grade: "unknown", label: "", key: Object.keys(ELEMENT).find((k) => ELEMENT[k].test(text)) }));
  const base = { name: t.ru, base: "Усилитель в гнездо вещи", icon: "jewel", rarity: "other", stats, facts: [], notes: ["Из гнезда её не вынуть, только заменить другой."] };
  if (!stats.length) return { ...base, advice: { label: "Тебе не подходит", tone: "trash", why: "она для другого оружия или щита" } };
  const key = stats.map((s) => s.key).find(Boolean), names = { ...NAME, chaos: "хаос" }, has = (k) => (later ? `после кампании ${names[k]} будет ${resists[k]}%` : `${names[k]} у тебя ${resists[k]}%`);
  if (key && resists[key] < 75) return { ...base, advice: { label: "Пригодится", tone: "good", why: `${has(key)}, до предела есть куда расти` } };
  if (key) return { ...base, advice: { label: "Пока не нужна", tone: "mid", why: `${has(key)}, это предел` } };
  return { ...base, advice: { label: "Можно вставить", tone: "good", why: "подходит к твоему снаряжению, эффекты ниже" } };
}

// --- Камни умений ---
function judgeGem(t, { gems }) {
  const ru = GEMS[t.en] || t.name, base = { name: ru, base: SUPPORTS[t.en] != null ? "Камень поддержки" : "Камень умения", icon: "other", rarity: "other", stats: [], facts: [], notes: SUPPORTS[t.en] ? [SUPPORTS[t.en]] : [] };
  if (SUPPORTS[t.en] == null) return { ...base, advice: { label: "Для справки", tone: "unknown", why: "камни умений целиком пока не сравниваю, поддержки к ним есть на вкладке «Умения»" } };
  if (!gems?.groups) return { ...base, advice: { label: "Посчитаю в окне", tone: "unknown", why: "открой вкладку «Умения», и я сравню её с твоими" } };
  const held = gems.groups.filter((g) => g.held.some((h) => h.name === ru)), fit = gems.groups.flatMap((g) => g.options.filter((o) => o.name === ru).map((o) => ({ g, o })));
  const mine = held.length ? [`Уже стоит в умениях: ${held.map((g) => g.name).join(", ")}.`] : [];
  const unsure = gems.groups.flatMap((g) => g.blind.filter((o) => o.name === ru).map((o) => ({ g, o })));
  if (!fit.length && unsure.length) return { ...base, facts: [...base.facts, ...mine], advice: { label: "Сравнить нельзя", tone: "unknown", why: unsure[0].o.limited ? `${unsure[0].g.name}: ${unsure[0].o.limited}` : `${unsure[0].g.name}: пользу «${unsure[0].o.instead}», вместо которой она встанет, расчёт не видит` } };
  if (!fit.length) return { ...base, facts: [...base.facts, ...mine], advice: { label: held.length ? "Уже используешь" : "Среди лучших нет", tone: held.length ? "good" : "unknown", why: held.length ? "" : "для твоих умений нашлись замены лучше, или её пользу расчёт не видит" } };
  return { ...base, facts: [...base.facts, ...mine], advice: { label: fit[0].o.clean ? "Можно поставить" : "Размен", tone: fit[0].o.clean ? "good" : "mid", why: `${fit[0].g.name}: вместо «${fit[0].o.instead}» урон +${Math.round(fit[0].o.sure) < Math.round(fit[0].o.gain) ? `${Math.round(fit[0].o.sure)}…` : ""}${Math.round(fit[0].o.gain)}%${fit[0].o.costs.length ? `, но ${(fit[0].o.risk && fit[0].o.costs.find((c) => /электризует/.test(c))) || fit[0].o.costs[0]}` : ""}` } };
}

// now: { resists: после кампании, level, worn, profile, gems }
const judgeOther = (t) => ({ name: t.name, base: "Продаётся на обмене", icon: "rarity", rarity: "other", stats: [], facts: [], advice: { label: "Для справки", tone: "unknown", why: "пользу для твоего билда не считаю" } });
const judgeLoot = (t, now) => ({ ...{ map: judgeMap, rune: judgeRune, gem: judgeGem, other: judgeOther }[t.kind]?.(t, now) || judgeCurrency(t, now), loot: true, slot: "", grade: "unknown" });
module.exports = { readLoot, judgeLoot };
