"use strict";
// Виды вещей и места, куда их надевают. Один список на всю программу: новый вид оружия добавляется только здесь и в data.
const ONE = ["sword1", "axe1", "mace1", "spear", "flail", "dagger", "claw"], TWO = ["sword2", "axe2", "mace2", "quarterstaff", "crossbow", "talisman", "bow", "staff"];
const MARTIAL = [...ONE, ...TWO.filter((s) => s !== "staff")]; // бьют сами, у них есть урон в секунду
const MAIN = [...ONE, ...TWO, "wand", "sceptre"], OFF = ["quiver", "shield", "focus"];
const WEAPONS = [...MAIN, ...OFF];
const M = "Weapon 1", O = "Weapon 2";
// Все места, где вещь вообще бывает. Куда она встанет у этого персонажа, решает placesFor.
const PLACES = {
  ...Object.fromEntries(MAIN.map((s) => [s, ONE.includes(s) || s === "sceptre" || s === "wand" ? [M, O] : [M]])), ...Object.fromEntries(OFF.map((s) => [s, [O]])),
  helmet: ["Helmet"], body_armour: ["Body Armour"], gloves: ["Gloves"], boots: ["Boots"], amulet: ["Amulet"], belt: ["Belt"], ring: ["Ring 1", "Ring 2"],
};
const isWeapon = (slot) => WEAPONS.includes(slot), isMartial = (slot) => MARTIAL.includes(slot);
// Вторая рука занята двуручным, лук берёт только колчан, а колчан только к луку. Исключения дают таланты: если такая пара уже надета, она законна.
function pairs(main, off) {
  if (!main) return off !== "quiver";
  if (off === "quiver") return main === "bow";
  if (TWO.includes(main)) return false;
  if (["shield", "focus", "sceptre"].includes(off)) return true;
  return ONE.includes(main) && ONE.includes(off) && off !== "spear";
}
// «Кровь гиганта» держит двуручный меч, топор или булаву одной рукой. Видим это по надетой паре, тогда и замена из той же тройки вторую руку не снимает.
const BIG = ["sword2", "axe2", "mace2"];
const giant = (main, off) => !!off && off !== "quiver" && BIG.includes(main);
const sameHold = (main, off, was, wasOff) => (was === main && wasOff === off) || (giant(main, off) && giant(was, wasOff));
function placesFor(slot, worn) {
  const all = PLACES[slot] || [];
  if (!isWeapon(slot) || !worn) return all;
  const at = (p) => worn.find((w) => w.place === p)?.slot, main = at(M), off = at(O), kind = (s) => (ONE.includes(s) ? "one" : s);
  return all.filter((p) => p === M || (off && kind(off) === kind(slot)) || (giant(main, off) && ["shield", "focus", "sceptre"].includes(slot)) || pairs(main, slot) && (!off || OFF.includes(slot)));
}
// Почему вещь этому персонажу сейчас не взять в руки.
const handsFull = (slot, worn) => (placesFor(slot, worn).length ? "" : slot === "quiver" ? "колчан работает только с луком" : worn.find((w) => w.place === M)?.slot === "bow" ? "с луком во второй руке держат только колчан" : "твоё оружие занимает обе руки");
// Что уйдёт с другой руки, если надеть эту вещь.
const frees = (slot, worn) => { const off = worn.find((w) => w.place === O), main = worn.find((w) => w.place === M)?.slot; return off && MAIN.includes(slot) && !pairs(slot, off.slot) && !sameHold(slot, off.slot, main, off.slot) ? off : null; };
// Какие вещи делят одно место: копьё сравнивают с надетым жезлом, а не только с копьём.
const shares = (item, worn) => { const at = placesFor(item.slot, worn); return isWeapon(item.slot) ? worn.filter((w) => at.includes(w.place)) : worn.filter((w) => w.slot === item.slot); };

// Вещи для одной руки соперничают между собой, какого бы вида ни были.
const groupOf = (slot, worn) => (isWeapon(slot) ? placesFor(slot, worn)[0] || `нельзя ${slot}` : slot);
// Что остаётся на персонаже, если вещи не помещаются в руки: двуручное оружие снимает вторую руку. native: пара из самого билда, она законна.
function settle(worn, native = []) {
  const at = (list, p) => list.find((w) => w.place === p)?.slot, main = at(worn, M), off = at(worn, O);
  if (!main || !off || pairs(main, off) || sameHold(main, off, at(native, M), at(native, O))) return worn;
  return worn.filter((w) => w.place !== O);
}

// Русские названия видов, одни на все тексты.
const NAMES = {
  helmet: "Шлем", body_armour: "Нагрудник", gloves: "Перчатки", boots: "Сапоги",
  sword1: "Одноручный меч", sword2: "Двуручный меч", axe1: "Одноручный топор", axe2: "Двуручный топор", mace1: "Одноручная булава", mace2: "Двуручная булава", spear: "Копьё", flail: "Кистень", dagger: "Кинжал", claw: "Коготь",
  quarterstaff: "Боевой посох", talisman: "Талисман", crossbow: "Самострел", bow: "Лук", wand: "Жезл", sceptre: "Скипетр", staff: "Посох", quiver: "Колчан", shield: "Щит", focus: "Фокус",
};
// Как руны зовут вид вещи в данных игры: каждая строка руны действует только на свои виды.
const EN = { sword1: ["One Hand Sword", "Sword"], sword2: ["Two Hand Sword", "Sword"], mace1: ["One Hand Mace", "One Hand Mace or Quarterstaff", "Maces or Talisman"], mace2: ["Two Hand Mace", "Maces or Talisman"], spear: ["Spear", "Crossbow Bow or Spear", "Quarterstaff or Spear"], dagger: ["Dagger"],
  quarterstaff: ["Quarterstaff", "One Hand Mace or Quarterstaff", "Quarterstaff or Spear"], talisman: ["Talisman", "Maces or Talisman"], crossbow: ["Crossbow", "Crossbow Bow or Spear"], bow: ["Bow", "Crossbow Bow or Spear"], wand: ["Wand", "Wand or Staff", "Caster Weapon"], staff: ["Staff", "Wand or Staff", "Caster Weapon"], sceptre: ["Sceptre", "Caster Weapon"],
  shield: ["Shield", "Armour"], focus: ["Focus", "Armour"], helmet: ["Helmet", "Armour"], body_armour: ["Body Armour", "Armour"], gloves: ["Gloves", "Armour"], boots: ["Boots", "Armour"] };
const augments = (slot) => [...(EN[slot] || []), ...(isMartial(slot) ? ["Martial Weapon"] : []), ...(isMartial(slot) || slot === "wand" || slot === "staff" ? ["Martial Weapon Wand or Staff"] : []), ...(MAIN.includes(slot) ? ["Martial Or Caster Weapon"] : [])];

module.exports = { NAMES, augments, groupOf, settle, ONE, TWO, MARTIAL, MAIN, OFF, WEAPONS, PLACES, isWeapon, isMartial, pairs, placesFor, handsFull, frees, shares };
