"use strict";
// Билд Lightning Arrow Farmer (Fubgun), этап Early: порядок талантов и чего персонажу ещё не хватает.
// Порядок узлов и бюджет духа составлены по гайду. Чего из файла персонажа не видно, о том не говорим.
const LEVEL = 73, CHAOS = 30, CAP = 75, RUN = 30, CHARMS = 2, AMULET = 30;
const ORDER = [49220, 27705, 48773, 44776, 1841, 9405, 59720, 21336];
const SPIRIT = { "Wind Dancer": 30, "Herald of Thunder": 30, "Projected Mirage": 60 };
const GEM_LEVELS = [[19, 84], [18, 78], [17, 72], [16, 66], [15, 64]]; // уровень камня и какой уровень персонажа он просит
const MAIN = ["Lightning Arrow", "Lightning Rod"];
// Кому билд вообще предлагать: тот же класс и то же главное умение.
const suits = (build) => !!build && build.className === "Deadeye" && (build.skills || []).some((s) => s.name === "Lightning Arrow");
const sum = (item, re) => (item?.mods || []).filter((m) => re.test(m.ref)).reduce((n, m) => n + m.value, 0);

// after: сопротивления со всем планом улучшений, если он посчитан. drop: сколько игра снимет после кампании.
function missing({ level, now, after = null, drop = 0, worn = [], skills = [], spirit = null, charms = null, gem = (n) => n }) {
  const out = [], need = (key, title, more) => out.push({ key, title, more });
  const at = (place) => worn.find((w) => w.place === place), skill = (n) => skills.find((s) => s.name === n);
  if (skills.length && !skill("Projected Mirage") && spirit != null) {
    const free = spirit - Object.keys(SPIRIT).filter(skill).reduce((n, k) => n + SPIRIT[k], 0);
    need("mirage", `Вставь «${gem("Projected Mirage")}»`, free >= 60 ? `Нужно 60 духа, свободно ${Math.round(free)}. В него «${gem("Lightning Arrow")}».` : `Нужно 60 духа, а свободно ${Math.round(free)}. Сначала найди дух.`);
  }
  const best = GEM_LEVELS.find(([, asks]) => level >= asks)?.[0];
  const low = best ? MAIN.map(skill).filter((s) => s && s.level < best) : [];
  if (low.length) need("levels", `Подними до ${best} уровня: ${low.map((s) => `«${gem(s.name)}»`).join(", ")}`, `В файле персонажа ${low.map((s) => s.level).join(" и ")}. Следующий уровень камня попросит больше уровня персонажа.`);
  const rod = skill("Lightning Rod");
  if (rod && !rod.supports.includes("Heavy Projectiles II")) need("rod", `В «${gem("Lightning Rod")}» добавь «${gem("Heavy Projectiles II")}»`, "Четвёртой поддержкой. В «Стреле молнии» оставь прежнюю цепь.");
  const r = after || now;
  for (const [k, name] of [["fire", "Огонь"], ["cold", "Холод"], ["lightning", "Молния"]]) { const v = Math.round(r[k] - drop); if (v < CAP) need(k, `${name} ${v}% из ${CAP}%`, `${after ? "Это уже со всем планом ниже" : "Это без новых рун и вещей"}${drop ? `, после кампании, где игра снимет ${drop}%` : ""}.`); }
  const chaos = Math.round(r.chaos ?? now.chaos);
  if (chaos < CHAOS) need("chaos", `Хаос ${chaos}% из ${CHAOS}%`, "Ищи на кольцах, сапогах и нагруднике.");
  if (at("Amulet") && sum(at("Amulet"), /^# to Spirit$/) < AMULET) need("amulet", `Амулет от ${AMULET} духа`, "Без него не хватит на все умения билда.");
  const boots = at("Boots");
  if (boots && sum(boots, /^#% increased Movement Speed$/) < RUN) need("boots", `Сапоги от ${RUN}% скорости бега`, `На надетых ${sum(boots, /^#% increased Movement Speed$/)}%.`);
  if (charms != null && charms < CHARMS) need("belt", `Пояс на ${CHARMS} оберега`, `Сейчас мест под обереги: ${charms}.`);
  const jewels = worn.filter((w) => w.slot === "jewel");
  if (!jewels.some((w) => w.mods.some((m) => /^Recover #% of maximum Mana on Kill$/.test(m.ref)))) need("jewel", "Самоцвет с маной за убийство", "Строка «восстанавливает 2% маны при убийстве». Без неё мана кончается.");
  return { level: LEVEL, left: Math.max(0, LEVEL - level), list: out };
}
module.exports = { ORDER, suits, missing };
