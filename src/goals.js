"use strict";
// К какому билду персонаж готовится и чего тот потребует. Требования принадлежат гайду: у другого персонажа их нет.
const { GUIDES } = require("./build");

const SPIRIT = "# to Spirit";
const sum = (item, ref) => (item?.mods || []).reduce((n, m) => n + (m.ref === ref ? m.value : 0), 0);
// Гайд выбран сам или персонаж играет тем же главным умением, что и гайд на после кампании.
function goalOf(profile) {
  const g = GUIDES.farmer;
  return g.needs && (profile.target === "farmer" || (profile.mainSkill && profile.mainSkill === g.skill)) ? { ...g, id: "farmer" } : null;
}
const title = (g) => `«${g.title}»`;
// Что пропадёт из нужного будущему билду, если снять old ради item.
function owed(goal, item, old) {
  const need = goal?.needs.amuletSpirit;
  if (!need || item.slot !== "amulet" || !old) return [];
  const had = sum(old, SPIRIT), has = sum(item, SPIRIT);
  return had >= need && has < need ? [`для ${title(goal)} нужен амулет от ${need} духа, а здесь ${has || "духа нет"}`] : [];
}
// Вещь уже закрывает требование: почему её нельзя продавать.
function saves(goal, item) {
  const need = goal?.needs.amuletSpirit, has = sum(item, SPIRIT);
  return need && item.slot === "amulet" && has >= need ? `${has} духа на нём нужны для ${title(goal)}` : "";
}
module.exports = { goalOf, owed, saves };
