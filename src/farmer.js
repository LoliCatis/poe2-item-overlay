"use strict";
// Билд Lightning Arrow Farmer (Fubgun), этап Early: порядок талантов и чего персонажу ещё не хватает.
// Порядок узлов составлен по гайду. Чего из файла персонажа не видно, о том не говорим.
const LEVEL = 73, CHAOS = 30, CAP = 75, RUN = 30, CHARMS = 2, AMULET = 30;
const ORDER = [49220, 27705, 48773, 44776, 1841, 9405, 59720, 21336];
const GEM_LEVELS = [[19, 84], [18, 78], [17, 72], [16, 66], [15, 64]]; // уровень камня и какой уровень персонажа он просит
const MAIN = ["Lightning Arrow", "Lightning Rod"];
// Кому билд вообще предлагать: тот же класс и то же главное умение.
const suits = (build) => !!build && build.className === "Deadeye" && (build.skills || []).some((s) => s.name === "Lightning Arrow");
const sum = (item, re) => (item?.mods || []).filter((m) => re.test(m.ref)).reduce((n, m) => n + m.value, 0);

const MIRAGE = 60; // столько духа просит «Призрачный лучник»
const MANA = /^Recover #% of maximum Mana on Kill$/, MANA_KILL = 2;

// Требования к одному состоянию персонажа. Нынешнее и запланированное не смешиваем: каждое считаем отдельно.
// r: сопротивления этого состояния, worn: что в нём надето, charms: мест под обереги, drop: сколько игра снимет после кампании.
function gear({ r, worn, charms, drop }) {
  const out = new Map(), at = (place) => worn.find((w) => w.place === place), boots = at("Boots"), run = boots && sum(boots, /^#% increased Movement Speed$/), jewels = worn.filter((w) => w.slot === "jewel");
  for (const k of ["fire", "cold", "lightning"]) { const v = Math.round(r[k] - drop); if (v < CAP) out.set(k, v); }
  const chaos = Math.round(r.chaos);
  if (chaos < CHAOS) out.set("chaos", chaos);
  if (at("Amulet") && sum(at("Amulet"), /^# to Spirit$/) < AMULET) out.set("amulet", sum(at("Amulet"), /^# to Spirit$/));
  if (boots && run < RUN) out.set("boots", run);
  if (charms != null && charms < CHARMS) out.set("belt", charms);
  const best = Math.max(0, ...jewels.flatMap((w) => w.mods.filter((m) => MANA.test(m.ref)).map((m) => m.value)));
  if (best < MANA_KILL) out.set("jewel", best);
  return out;
}
// plan: то же со всеми шагами плана, { now: сопротивления, worn, charms }, если он посчитан.
// free: свободный дух по расчёту движка. Ответ на строку: state «now» не закрыто и планом, «plan» план это закроет.
function missing({ level, now, plan = null, drop = 0, worn = [], skills = [], free = null, charms = null, gem = (n) => n }) {
  const out = [], need = (key, title, more, state = "now") => out.push({ key, title, more, state });
  const skill = (n) => skills.find((s) => s.name === n);
  if (skills.length && !skill("Projected Mirage") && free != null) {
    need("mirage", `Вставь «${gem("Projected Mirage")}»`, free >= MIRAGE ? `Нужно ${MIRAGE} духа, свободно ${Math.round(free)}. В него «${gem("Lightning Arrow")}».` : `Нужно ${MIRAGE} духа, а свободно ${Math.round(free)}. Сначала найди дух.`);
  }
  const best = GEM_LEVELS.find(([, asks]) => level >= asks)?.[0];
  const low = best ? MAIN.map(skill).filter((s) => s && s.level < best) : [];
  if (low.length) need("levels", `Подними до ${best} уровня: ${low.map((s) => `«${gem(s.name)}»`).join(", ")}`, `В файле персонажа ${low.map((s) => s.level).join(" и ")}. Следующий уровень камня попросит больше уровня персонажа.`);
  const rod = skill("Lightning Rod");
  if (rod && !rod.supports.includes("Heavy Projectiles II")) need("rod", `В «${gem("Lightning Rod")}» добавь «${gem("Heavy Projectiles II")}»`, "Четвёртой поддержкой. В «Стреле молнии» оставь прежнюю цепь.");
  const today = gear({ r: now, worn, charms, drop }), then = plan && gear({ r: plan.now, worn: plan.worn || worn, charms: plan.charms ?? charms, drop });
  const WORDS = {
    fire: (v) => [`Огонь ${v}% из ${CAP}%`], cold: (v) => [`Холод ${v}% из ${CAP}%`], lightning: (v) => [`Молния ${v}% из ${CAP}%`],
    chaos: (v) => [`Хаос ${v}% из ${CHAOS}%`, "Ищи на кольцах, сапогах и нагруднике."],
    amulet: () => [`Амулет от ${AMULET} духа`, "Без него не хватит на все умения билда."],
    boots: (v) => [`Сапоги от ${RUN}% скорости бега`, `На надетых ${v}%.`],
    belt: (v) => [`Пояс на ${CHARMS} оберега`, `Сейчас мест под обереги: ${v}.`],
    jewel: (v) => ["Самоцвет с маной за убийство", `Строка «восстанавливает ${MANA_KILL}% маны при убийстве»${v ? `, а на твоём ${String(v).replace(".", ",")}%` : ""}. Без неё мана кончается.`],
  };
  for (const [k, v] of today) {
    const [title, more] = WORDS[k](v), closes = then && !then.has(k), res = ["fire", "cold", "lightning"].includes(k);
    need(k, title, [res ? `Это сейчас${drop ? `, с поправкой на конец кампании, где игра снимет ${drop}%` : ""}.` : more, closes ? "План ниже это закроет." : res && then && then.get(k) !== v ? `Со всем планом ${then.get(k)}%.` : ""].filter(Boolean).join(" "), closes ? "plan" : "now");
  }
  // Бывает и наоборот: сейчас хватает, а план это отнимет.
  for (const [k, v] of then || []) if (!today.has(k)) need(k, WORDS[k](v)[0], "Сейчас хватает, а с планом ниже хватать перестанет.", "plan");
  return { level: LEVEL, left: Math.max(0, LEVEL - level), list: out };
}
module.exports = { ORDER, LEVEL, suits, missing };
