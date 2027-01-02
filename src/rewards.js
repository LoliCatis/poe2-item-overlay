"use strict";
// Постоянные награды кампании: что получено, что похоже на пропущенное и что ещё впереди.
// В дереве 1.0 каждая награда это отдельный узел, и импорт Path of Building хранит, какие из них взяты.
// Узлы и названия: дерево Path of Building и https://github.com/repoe-fork/poe2, области: data/Russian/world_areas.json.
// Где что лежит, сверено по нескольким спискам для версии 1.0, в данных игры этого нет:
// Русских имён боссов в открытых данных нет, поэтому они даны как в английской игре.
// allthings.how, showgamer.com, outputlag.com, metabot.gg, mgn.gg.
const TREE = "1_0"; // для этого дерева проверены номера узлов
const ENDGAME = 7; // награды экспедиции после кампании

// bonus: что даёт. pick: варианты на выбор, по номеру эффекта.
const REWARDS = [
  { id: 34570, act: 1, zone: "Клирфелл", name: "Голова волка зимы", how: "убить Beira и использовать её трофей", bonus: "+10% к сопротивлению холоду", resist: { cold: 10 } },
  { id: 46213, act: 1, zone: "Фрейторн", name: "Череп с камнем", how: "убить The King in the Mists и использовать череп", bonus: "+30 к духу" },
  { id: 17386, act: 1, zone: "Замок Огам", name: "Сущность Сретения", how: "убить Candlemass и использовать сущность", bonus: "+20 к здоровью" },
  { id: 22820, act: 2, zone: "Долина Титанов", name: "Клановые реликвии", how: "принести к алтарю реликвии из областей Кет и Костяные ямы", pick: { 59392: "место под оберег и +30% к зарядам оберегов", 53229: "место под оберег и +30% к длительности оберегов" } },
  { id: 49308, act: 2, zone: "Шпили Дешара", name: "Сёстры Гарухан", how: "нажать на святилище сестёр", bonus: "+10% к сопротивлению молнии", resist: { lightning: 10 } },
  { id: 49123, act: 3, zone: "Машинариум Джиквани", name: "Ядро пламени", how: "убить Blackjaw в боковой комнате и использовать ядро", bonus: "+10% к сопротивлению огню", resist: { fire: 10 } },
  { id: 52660, act: 3, zone: "Ядовитые крипты", name: "Вытяжка из яда", how: "найти яд трупной змеи и отнести его Servi в лагерь", pick: { 51539: "+25% к порогу оглушения", 1322: "+30% к порогу стихийных состояний", 23584: "+25% к скорости восстановления маны" } },
  { id: 14354, act: 3, zone: "Болото Азак", name: "Изъеденный кристаллом череп", how: "убить Ignagduk и использовать череп", bonus: "+30 к духу" },
  { id: 61963, act: 4, zone: "Остров Вакапану", name: "Урок каруи", how: "убить Great White One и отнести акулий плавник", pick: { 53541: "+30% к броне, уклонению и энергетическому щиту", 28333: "отклонение от уклонения, броня против стихий, быстрее щит" } },
  { id: 9654, act: 4, zone: "Глаз Хинекоры", name: "Глаз Хинекоры", how: "найти место покоя Navali", bonus: "+5% к максимуму маны" },
  { id: 30762, act: 4, zone: "Залы мёртвых", name: "Татуировка Тахоа", how: "пройти испытание Тахоа", pick: { 27836: "+5 к ловкости", 24890: "+5% к сопротивлению молнии" } },
  { id: 61559, act: 4, zone: "Залы мёртвых", name: "Татуировка Тасалио", how: "пройти испытание Тасалио", pick: { 29191: "+5 к интеллекту", 37405: "+5% к сопротивлению холоду" } },
  { id: 7855, act: 4, zone: "Залы мёртвых", name: "Татуировка Нгамаху", how: "пройти испытание Нгамаху", pick: { 28411: "+5 к силе", 47471: "+5% к сопротивлению огню" } },
  { id: 64768, act: 4, zone: "Заброшенная тюрьма", name: "Богиня правосудия", how: "открыть ключом часовню и подойти к статуе", pick: { 37114: "+30% к здоровью от флаконов", 57480: "+30% к мане от флаконов" } },
  { id: 48343, act: 5, zone: "Водохранилища", name: "Загадочный флакон", how: "расчистить затор, вернуться к Elwynian в убежище и выпить флакон", bonus: "+5% к максимуму здоровья" },
  { id: 55625, act: 5, zone: "Заражённая крипта", name: "Череп с кристальной коркой", how: "уничтожить Heart of the Blight и использовать череп", bonus: "+40 к духу" },
  { id: 44745, act: ENDGAME, name: "Дар Воране", how: "экспедиция после кампании", bonus: "+5% к сопротивлению всем стихиям", resist: { fire: 5, cold: 5, lightning: 5 } },
  { id: 57906, act: ENDGAME, name: "Дар Медведю", how: "экспедиция после кампании", bonus: "+5% к максимуму здоровья и маны" },
  { id: 7753, act: ENDGAME, name: "Дар Утреду", how: "экспедиция после кампании", bonus: "+10 к духу" },
];
const PICKED = { 24890: { lightning: 5 }, 37405: { cold: 5 }, 47471: { fire: 5 } }; // стихии среди наград с выбором
// Ещё по два очка талантов дают эти места. Их дают книги специализации. Какие взяты, импорт не хранит, видно только общее число потраченных.
const POINTS = [
  { act: 1, zone: "Охотничьи угодья", how: "убить The Crowbell" }, { act: 1, zone: "Фермерские земли Огама", how: "вернуть Уне лютню" },
  { act: 2, zone: "Кет", how: "убить Kabala" }, { act: 2, zone: "Дешар", how: "найти прощальное письмо и отнести его Shambrin" },
  { act: 3, zone: "Развалины в джунглях", how: "убить Mighty Silverfist" }, { act: 3, zone: "Аггорат", how: "положить жертвенное сердце на алтарь" },
  { act: 4, zone: "Конец странствия", how: "найти окутанный туманом том" }, { act: 4, zone: "Испытание предков", how: "пройти до конца" },
  { act: 5, zone: "Великая арена", how: "убить Thrax" }, { act: 5, zone: "Притон удовольствий", how: "убить Armando" },
  { act: 6, zone: "Сон Орианы", how: "убить Oriana" }, { act: 6, zone: "Убежище в зиккурате", how: "поговорить с Doryani после финала" },
];
const QUEST_POINTS = POINTS.length * 2;
// С этого уровня областей начинается следующая глава: персонаж такого уровня прошлую уже прошёл.
const DONE = { 1: 16, 2: 33, 3: 46, 4: 54, 5: 61, 6: 65 };
const NAMES = { fire: "Огонь", cold: "Холод", lightning: "Молния" }, CAP = 75;

// Что награда изменит сейчас и после кампании, когда игра снимет ещё drop процентов стихий.
function helps(resist, now, drop) {
  return Object.entries(resist || {}).map(([key, n]) => {
    const have = now[key], later = have - drop, name = NAMES[key];
    if (!Number.isFinite(have)) return "";
    if (later >= CAP) return `${name} уже ${have}%, это с запасом. Награда позволит носить вещи без этого сопротивления`;
    if (have >= CAP) return `${name} сейчас на пределе, но после кампании без награды останется ${later}%, а с ней ${later + n}%`;
    return `${name} сейчас ${have}%, станет ${have + n}%`;
  }).filter(Boolean).join(". ");
}
// talents: узлы из файла { tree, nodes, picks }. told: отмеченное игроком { узел: выбор или 0 }. used: потраченные очки, их считает движок.
function rewards({ talents, imported, level, now, drop = 0, told = {}, no = [], used = null }) {
  if (!talents || !imported) return { unknown: "Награды видно только у персонажа, импортированного из игры в Path of Building." };
  if (talents.tree !== TREE) return { unknown: "Дерево талантов в файле другой версии. Какие награды взяты, по нему сказать не могу." };
  const list = REWARDS.map((r) => {
    const has = talents.nodes.includes(r.id), mine = !has && r.id in told;
    const state = has ? "import_confirmed" : mine ? "user_confirmed" : r.act !== ENDGAME && level >= DONE[r.act] ? "verification_required" : "upcoming";
    const pick = r.pick && (has ? talents.picks[r.id] : told[r.id]);
    return { id: r.id, act: r.act, zone: r.zone || "", name: r.name, how: r.how, state, endgame: r.act === ENDGAME, resist: r.resist || PICKED[pick] || null,
      // Отметка отслужила: награда уже есть в самом импорте и второй раз не считается.
      closed: has && r.id in told, denied: state === "verification_required" && no.includes(r.id),
      bonus: r.bonus || r.pick[pick] || (has ? "выбор не записан" : Object.values(r.pick).join(" или ")),
      picks: r.pick && !has ? Object.entries(r.pick).map(([id, text]) => ({ id: +id, text, resist: PICKED[id] || null })) : null,
      helps: has || mine || r.act === ENDGAME ? "" : helps(r.resist, now, drop) };
  });
  const spent = used == null || !level ? null : Math.max(0, Math.min(QUEST_POINTS, used - (level - 1)));
  return { list, points: { total: QUEST_POINTS, spent, left: spent == null ? null : QUEST_POINTS - spent, places: POINTS.map((p) => ({ ...p, ahead: !(level >= DONE[p.act]) })) } };
}
// Сопротивление от наград, которые игрок отметил, а импорт не знает. Нужно, пока движок не посчитал их сам.
function resistOf(told, talents) {
  const out = {};
  for (const { id, pick } of forEngine(told, talents)) for (const [k, n] of Object.entries(REWARDS.find((r) => r.id === id).resist || PICKED[pick] || {})) out[k] = (out[k] || 0) + n;
  return out;
}
// Отметки игрока: только настоящие награды и только существующий выбор.
function cleanTold(raw) {
  const out = {};
  for (const r of REWARDS) {
    const v = raw && Object.hasOwn(raw, r.id) ? Number(raw[r.id]) : null;
    if (v !== null && (r.pick ? r.pick[v] : v === 0)) out[r.id] = v;
  }
  return out;
}
const forEngine = (told, talents) => Object.entries(told).filter(([id]) => talents?.tree === TREE && !talents.nodes.includes(+id)).map(([id, pick]) => ({ id: +id, ...(pick ? { pick } : {}) }));

module.exports = { REWARDS, rewards, resistOf, cleanTold, forEngine, QUEST_POINTS };
