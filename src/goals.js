"use strict";
// К какому билду персонаж готовится и чего тот потребует. Требования принадлежат гайду: у другого персонажа их нет.
const { GUIDES } = require("./build");

const SPIRIT = "# to Spirit";
const sum = (item, ref) => (item?.mods || []).reduce((n, m) => n + (m.ref === ref ? m.value : 0), 0);
// Только по явному выбору: включён сам гайд или игрок отметил, что готовится к нему. По умению не угадываем.
function goalOf(profile) {
  const id = [profile.target, profile.goal].find((x) => Object.hasOwn(GUIDES, x || "") && GUIDES[x].needs);
  return id ? { ...GUIDES[id], id } : null;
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
// Слово совета будущая цель не меняет: только просит не продавать снятое.
const KEEP_OLD = new Set(["Надень", "Надень с оговоркой", "Вероятно лучше", "Предварительно интересно", "Спорная замена", "Рискованно", "Норм", "Придержи"]);
const keepOld = (label, why, goal, old) => (KEEP_OLD.has(label) && old ? `${why}. Снятый не продавай: ${saves(goal, old)}` : why);
module.exports = { keepOld, goalOf, owed, saves };
