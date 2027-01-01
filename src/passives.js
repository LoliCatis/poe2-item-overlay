"use strict";
// Русские названия талантов. В основном списке они по номерам, этих там нет: сверены поштучно с poe2db.tw/ru 2027-01-01.
const NAMES = require("./data/passives.json");
const MORE = {
  "Flow Like Water": "Течь как вода", "Mindful Awareness": "Осознанность", "Clean Shot": "Чистый выстрел", "Honed Instincts": "Отточенные инстинкты", "Vile Wounds": "Жестокие раны",
  Ricochet: "Рикошет", "Eagle Eye": "Орлиный глаз", "Catlike Agility": "Кошачья ловкость", Blur: "Быстрота", "Step Like Mist": "Ступать как туман", "Rustle of the Leaves": "Шелест листвы",
  "Deadly Swarm": "Смертоносный рой", "First Sting": "Первое жжение", "Calculated Hunter": "Расчётливый охотник", "Hard to Kill": "Неубиваемый", "Feel no Pain": "Не чувствовать боли",
  "Exposed Wounds": "Открытые раны", Relentless: "Неумолимый", Remorseless: "Беспощадный", "Prize of the Hunt": "Охотничья добыча", "Critical Overload": "Критическая перегрузка", "Open Mind": "Открытый разум",
  "Limitless Pursuit": "Бесконечная погоня", "Flow State": "Состояние потока", "Rapid Recharge": "Скорая перезарядка", "Scent of Blood": "Запах крови", "Raw Power": "Необузданная мощь",
  "Pure Energy": "Чистая энергия", "Elemental Force": "Сила стихий", "Power of the Storm": "Сила бури",
};
module.exports = { passive: (t) => NAMES[t?.id] || MORE[t?.name] || t?.name || "?" };
