"use strict";
// Данные для Главной и подбора: показатели, десять мест, что требует внимания и один следующий шаг.
// Своих расчётов здесь нет: только то, что уже посчитал движок, разложенное для окна.
const PLACES = [["bow", "Weapon 1"], ["quiver", "Weapon 2"], ["helmet", "Helmet"], ["body_armour", "Body Armour"], ["gloves", "Gloves"], ["boots", "Boots"], ["belt", "Belt"], ["amulet", "Amulet"], ["ring", "Ring 1"], ["ring", "Ring 2"]];
const ELEMENTS = ["fire", "cold", "lightning"], RESISTS = [...ELEMENTS, "chaos"];
const NAME = { fire: "Огонь", cold: "Холод", lightning: "Молния", chaos: "Хаос" };
const DRY = 30, SLOW = 25; // секунд стрельбы без фляг; скорость бега, ниже которой неудобно
const round = (n) => (Number.isFinite(n) ? Math.round(n) : null);

function resist(key, all, cap) {
  const full = round(all), top = round(cap) ?? 75;
  return full == null ? null : { v: Math.min(full, top), full, cap: top, over: Math.max(0, full - top) };
}
// Показатели персонажа. Чего движок не посчитал, того нет: ноль вместо пустоты читался бы как ответ.
function sheetOf(n, now, drop = 0) {
  const part = (less) => Object.fromEntries(RESISTS.map((k) => [k, resist(k, (k === "chaos" ? n?.chaos : n?.full?.[k]) ?? (now?.[k] ?? null), n?.cap?.[k])]).map(([k, r]) => [k, r && less && k !== "chaos" ? resist(k, r.full - less, r.cap) : r]).filter((x) => x[1]));
  return { now: { ...(n || {}), resists: part(0) }, later: drop ? { resists: part(drop) } : null };
}
// Длинную строку искомого свойства называем одним-двумя словами.
const WORDS = [[/брони также применяется/i, "Броня от стихий"], [/сопротивлени\S* (?:к )?хаос|сопротивлению хаос/i, "Хаос"], [/сопротивлени\S* всем/i, "Все стихии"], [/сопротивлени\S* огн/i, "Огонь"], [/сопротивлени\S* холод/i, "Холод"], [/сопротивлени\S* молни/i, "Молния"],
  [/максимуму здоровья/i, "Здоровье"], [/максимуму маны/i, "Мана"], [/скорост\S* (?:передвижения|бега)/i, "Бег"], [/скорост\S* атаки/i, "Скорость атаки"], [/уровню всех (?:камней )?умений/i, "Уровень умений"],
  [/урона от огня/i, "Урон огнём"], [/урона от холода/i, "Урон холодом"], [/урона от молнии/i, "Урон молнией"], [/физического урона/i, "Физический урон"], [/урон\S* от стихий/i, "Урон стихиями"],
  [/отклонени/i, "Отклонение"], [/брони и уклонени/i, "Броня и уклонение"], [/уклонени/i, "Уклонение"], [/брон/i, "Броня"], [/дух/i, "Дух"], [/ловкост/i, "Ловкость"], [/сил/i, "Сила"], [/интеллект/i, "Интеллект"], [/урон/i, "Урон"]];
const shortWant = (text) => WORDS.find(([re]) => re.test(text))?.[1] || null;
// Ради чего искать: главная польза места, одним-двумя словами.
const USES = [[/^Бег$/, "бегать быстрее"], [/^Скорость атаки$/, "темп стрельбы"], [/^(Урон|Физический|Уровень)/, "урон"], [/^(Огонь|Холод|Молния|Хаос|Все стихии|Броня от стихий)$/, "закрыть стихии"], [/^Здоровье$/, "запас здоровья"], [/^(Броня|Уклонение|Отклонение)/, "защита"]];
function useOf(seek, gain) {
  const all = seek.map((w) => USES.find(([re]) => re.test(w))?.[1]).filter(Boolean);
  if (all.includes("бегать быстрее")) return "бегать быстрее";
  return (gain?.damage > gain?.life && all.find((u) => u === "урон" || u === "темп стрельбы")) || all[0] || null;
}
const seekOf = (want, n = 3) => [...new Set((want || []).map(shortWant).filter(Boolean))].slice(0, n);

// Скорость бега поиск требует сам, в пример она не входит: её называем первой.
function wanted(r) {
  const must = seekOf((r?.shop?.must || []).filter((t) => /скорост\S* бега/i.test(t)), 1), all = seekOf(r?.want, 9), hurts = (w) => /урон/i.test(w) || w === "Скорость атаки";
  // Место берут ради урона: тогда урон и называем первым, а не сопротивления.
  const first = r?.damage > r?.life ? [...all.filter(hurts), ...all.filter((w) => !hurts(w))] : all, seek = [...new Set([...must, ...first])].slice(0, 3);
  return { seek, use: useOf(seek, r) };
}
// Пример не лучше надетого: место в конец, минусами не пугаем.
const settled = (g) => !!g && !(g.damage >= 0.5 || g.life >= 0.5 || g.boss >= 0.5);
// Ровно десять мест: сначала те, что посчитаны, по пользе, потом остальные.
function slotsOf(room, worn, waiting) {
  const rows = PLACES.map(([slot, place]) => {
    const r = (room || []).find((x) => x.place === place), w = (worn || []).find((x) => x.place === place);
    return { place, slot, worn: w ? { id: w.id ?? null, name: w.name } : null, gain: r ? { damage: r.damage, life: r.life } : null, main: null, ...wanted(r), why: r?.want || [], about: (r?.about || []).filter((t) => !t.startsWith("столько дала бы вещь")), best: null, shop: r?.shop || null, rank: !r ? null : settled(r) ? -1e6 + r.gain : r.gain, done: settled(r), waiting: !r && !!waiting };
  }).sort((a, b) => (b.rank ?? -1e9) - (a.rank ?? -1e9));
  return rows.map(({ rank, ...r }, i) => ({ ...r, n: i + 1 }));
}

// Что требует внимания, самое срочное сверху. Каждая строка ведёт туда, где это исправляют.
function alertsOf({ sheet, next = [], check = 0, old = false, manual = false }) {
  const out = [], add = (key, level, text, more, tab) => out.push({ key, level, text, more, tab }), now = sheet.now;
  const s = now.mana?.seconds;
  if (s != null && s < DRY) add("mana", "bad", `Маны хватит на ${s} с стрельбы`, `Без фляг и убийств уходит на ${String(Math.abs(now.mana.net)).replace(".", ",")} в секунду больше, чем возвращается.`, "pick");
  const low = ELEMENTS.map((k) => [k, now.resists[k]]).filter(([, r]) => r && r.full < r.cap).sort((a, b) => a[1].v - b[1].v);
  for (const [k, r] of low) add(k, r.v < 45 ? "bad" : "warn", `${NAME[k]} ${r.v}%, предел ${r.cap}%`, null, "runes");
  const later = !low.length && sheet.later ? ELEMENTS.map((k) => [k, sheet.later.resists[k]]).filter(([, r]) => r && r.full < r.cap) : [];
  if (later.length) add("later", "warn", `После кампании просядут: ${later.map(([k]) => NAME[k].toLowerCase()).join(", ")}`, later.map(([k, r]) => `${NAME[k]} станет ${r.v}%`).join(", "), "runes");
  const chaos = now.resists.chaos;
  if (chaos && chaos.v < 30) add("chaos", "warn", `Хаос всего ${chaos.v}%`, null, "pick");
  if (now.run != null && now.run < SLOW) add("run", "warn", `Скорость бега +${now.run}%`, null, "pick");
  if (check) add("check", "warn", `Не отмечено наград: ${check}`, null, "rewards");
  if (old && !manual) add("old", "warn", "Персонаж давно не обновлялся", null, "sync");
  return out;
}

// Один следующий шаг: первый из плана, а если план пуст, место с самой большой прибавкой.
function nextOf(full, slots, names) {
  const s = full?.steps?.[0];
  if (s) return { kind: s.kind, step: s, e: s.e, slot: s.slot || null, id: s.id ?? null, place: s.place || null };
  const top = full && slots.find((x) => x.gain && x.n === 1 && (x.gain.damage >= 1 || x.gain.life >= 1));
  return top ? { kind: "find", step: null, e: top.gain, slot: top.slot, id: null, place: top.place } : null;
}

const AIMS = [["clear", "Зачистка"], ["boss", "Боссы"], ["farm", "Быстрый фарм"], ["life", "Выживаемость"], ["loot", "Добыча"], ["even", "Баланс"], ["guide", "По гайду"], ["custom", "Свой"]];
// out: то, что уже собрано для окна. Готовые поля не трогаем.
function board(out, { numbers, drop = 0, check = 0 }) {
  const sheet = out.sheet || sheetOf(numbers, out.now, drop), slots = Array.isArray(out.slots) ? out.slots : slotsOf(out.room, out.worn, out.exact?.on || out.exact?.busy);
  return { sheet, slots, alerts: out.alerts || alertsOf({ sheet, check, old: out.fresh?.old, manual: out.profile?.manual }), nextOne: out.nextOne !== undefined ? out.nextOne : nextOf(out.full, slots) };
}
module.exports = { board, sheetOf, slotsOf, alertsOf, nextOf, seekOf, useOf, settled, PLACES, AIMS };
