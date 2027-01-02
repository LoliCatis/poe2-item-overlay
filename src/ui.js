"use strict";
// Общее для обоих окон. Текст вещи приходит извне, поэтому только textContent.
const SVG = "http://www.w3.org/2000/svg";
const RANK = { trash: 1, mid: 2, good: 3, top: 4 };

function el(tag, cls, text, ...kids) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  e.append(...kids.filter((k) => k != null && k !== false));
  return e;
}
function icon(name) {
  const svg = document.createElementNS(SVG, "svg"), p = document.createElementNS(SVG, "path");
  svg.setAttribute("viewBox", "0 0 512 512");
  svg.setAttribute("aria-hidden", "true");
  p.setAttribute("d", window.ICONS[name] || window.ICONS.other);
  svg.append(p);
  return svg;
}
function pips(grade) {
  const n = RANK[grade];
  return el("span", "pips", null, ...(n ? [1, 2, 3, 4].map((i) => el("i", i <= n ? "on" : "")) : []));
}
const upper = (s) => (s ? s[0].toUpperCase() + s.slice(1) : "");

// Порядок важен: сверху более точные признаки.
const STAT_ICONS = [
  [/all Elemental Res|Fire and Cold|Fire and Lightning|Cold and Lightning/, "all"],
  [/Flask|Recover|Charges?\b/i, "flask"], [/Fire/, "fire"], [/Cold/, "cold"], [/Lightning/, "lightning"], [/Chaos/, "chaos"],
  [/Movement Speed/, "move"], [/Attack Speed|Cast Speed|Skill Speed/, "speed"],
  [/Projectile|Arrow|Bow|Pierce/, "arrow"], [/Accuracy/, "accuracy"], [/Physical|Damage/, "physical"],
  [/Evasion|Deflection/, "evasion"], [/Armour/, "armour"], [/Energy Shield/, "es"],
  [/Stun/, "stun"], [/Spirit/, "spirit"], [/Life/, "life"], [/Mana/, "mana"], [/Rarity/, "rarity"],
  [/Dexterity|all Attributes/, "dex"], [/Strength/, "str"], [/Intelligence/, "int"],
];
const statIcon = (ref) => (STAT_ICONS.find(([re]) => re.test(ref || "")) || [0, "other"])[1];

// --- Числа ---
const number = (n) => Math.round(n).toLocaleString("ru").replace(/\s/g, "\u00a0");
const exactly = (n, d = 1) => String(Math.round(n * 10 ** d) / 10 ** d).replace(".", ",").replace("-", "−");
const percent = (n) => { const v = Math.round(n || 0); return v ? `${v > 0 ? "+" : "−"}${Math.abs(v)}%` : "так же"; };
const trend = (n) => (Math.round(n || 0) > 0 ? "up" : Math.round(n || 0) < 0 ? "down" : "even");
const signed = (n, d = 0) => `${n > 0 || !Math.round(Math.abs(n) * 10 ** d) ? "+" : "−"}${d ? exactly(Math.abs(n), d) : number(Math.abs(n))}`;

// --- Вывод ---
// Он всегда один. Есть совет по вещи, значит крупно он, а качество статов поясняет его мелко.
// Два стиля: разговорный и обычный. Выбирают в настройках, сами оценки от него не меняются.
const TALK = {
  rude: { one: { trash: "Говно", mid: "Так себе", good: "Годно", top: "Имба" }, many: { trash: "говно", mid: "так себе", good: "годные", top: "имба" } },
  plain: { one: { trash: "Слабо", mid: "Средне", good: "Хорошо", top: "Отлично" }, many: { trash: "слабые", mid: "средние", good: "хорошие", top: "отличные" } },
};
let talk = TALK.rude;
const setTalk = (plain) => { talk = plain ? TALK.plain : TALK.rude; };
const GRADES_SAID = new Set(["Отлично", "Хорошо", "Так себе", "Говно"]); // так оценки называет judge.js
const markOf = (s) => (GRADES_SAID.has(s.label) ? talk.one[s.grade] || s.label : s.label);
const BASE_WORD = { trash: "слабая", mid: "средняя", good: "хорошая", top: "лучшая" };
const verdictBox = (ic, { label, tone, why, early }, ...extra) => el("div", `verdict ${tone}`, null, el("span", "medal", null, icon(ic)),
  el("div", "", null, el("span", "word", label), why ? el("span", "why-not", upper(why)) : null, early ? el("span", "early", "Ещё считаю, вывод может измениться") : null, ...extra));
function verdict(r, ...extra) {
  const a = r.advice || { label: r.label, tone: r.grade, why: "" }, known = r.grade !== "unknown" && !r.meters;
  return verdictBox(r.icon || r.slot, a, known ? el("div", "own", null, el("span", "", "Статы:"), el("b", r.grade, talk.many[r.grade]), el("span", r.grade, null, pips(r.grade))) : null, ...extra);
}
// Обычный выстрел называем отдельно, только если он меняется заметно иначе.
const splits = (e) => e.hit != null && Math.abs(e.hit - e.damage) >= 1;
// Две главные цифры: урон и живучесть.
function hero(e, small, name = "Урон") {
  const cell = (name, n, a, b) => el("div", trend(n), null, el("span", "", name), el("strong", Math.round(n || 0) ? "" : "none", percent(n)),
    a != null && b != null && !small ? el("small", "", `${number(a)} → ${number(b)}`) : null);
  const damage = cell(name, e.damage, e.was?.damage, e.now?.damage);
  if (splits(e)) damage.append(el("small", "", `без временных эффектов ${percent(e.hit)}`));
  return el("div", `hero${small ? " small" : ""}`, null, damage, cell("Живучесть", e.life, e.was?.endure, e.now?.endure));
}
// Что изменится, строками: название, было, станет, разница. Урон и живучесть уже показаны крупно.
const RESIST = { fire: "Огонь", cold: "Холод", lightning: "Молния", chaos: "Хаос" };
const COMFORT_ICON = { speed: "speed", run: "move", arrows: "arrow", pierce: "arrow", flight: "arrow", lifekill: "life", manakill: "mana", gems: "other", charms: "belt", rarity: "rarity" };
function changes(v) {
  if (v.rows) return v.rows;
  const rows = [], e = v.exact;
  const add = (ic, name, from, to, by, good = to - from) => { if (from != null && to != null && good) rows.push({ icon: ic, name, from, to, by, good }); };
  const whole = (ic, name, a, b) => { if (a != null && b != null && Math.round(a) !== Math.round(b)) add(ic, name, number(a), number(b), signed(b - a), b - a); };
  if (e?.was) {
    const { was, now } = e, boss = was.boss > 0 ? (now.boss / was.boss - 1) * 100 : 0;
    if (Math.abs(boss) >= 0.5) add("physical", "Урон по боссу", number(was.boss), number(now.boss), `${signed(boss, 1)}%`, boss);
    whole("life", "Здоровье", was.life, now.life);
    whole("mana", "Мана", was.pool, now.pool);
    whole("spirit", "Дух", was.spirit, now.spirit);
    if (was.mana && now.mana && Math.abs(now.mana.net - was.mana.net) >= 0.5) add("mana", "Мана в бою", exactly(was.mana.net), exactly(now.mana.net), `${signed(now.mana.net - was.mana.net, 1)}/с`, now.mana.net - was.mana.net);
    if (was.evade != null && now.evade != null && Math.round(was.evade) !== Math.round(now.evade)) add("evasion", "Шанс уклониться", `${Math.round(was.evade)}%`, `${Math.round(now.evade)}%`, signed(now.evade - was.evade), now.evade - was.evade);
  }
  for (const x of v.resists || []) add(x.key, RESIST[x.key], `${x.from}%`, `${x.to}%`, signed(x.to - x.from), x.to - x.from);
  for (const x of v.extra || v.comfort || []) {
    if (x.from === x.to) continue;
    const digits = x.id === "speed" && x.unit !== "%" ? 2 : 1, name = x.name || { speed: "Скорость атаки", run: "Скорость бега", arrows: "Число снарядов", pierce: "Пробивание целей", flight: "Скорость снарядов", lifekill: "Здоровье за убийство", manakill: "Мана за убийство", gems: "Бонус к уровню камней", charms: "Места под обереги", rarity: "Редкость находок" }[x.id];
    add(COMFORT_ICON[x.id], x.id === "speed" && x.unit !== "%" ? "Атак в секунду" : name, exactly(x.from, digits) + (x.unit || ""), exactly(x.to, digits) + (x.unit || ""),
      x.id === "speed" && x.from ? `${signed((x.to / x.from - 1) * 100, 1)}%` : signed(x.to - x.from, digits) + (x.unit || ""), x.to - x.from);
  }
  return rows;
}
// Пропадающее без замены: эти слова видны и в коротком виде.
const gone = (v) => [...(v.special || []).map((s) => `Пропадёт особое свойство: ${s}`), ...(!v.exact && v.lost ? v.lost.map((s) => `Потеряешь: ${s}`) : [])];
function changeTables(v) {
  const rows = changes(v), group = (title, tone, list, texts = []) => (list.length || texts.length ? el("table", `change ${tone}`, null, el("caption", "", title),
    ...list.map((r) => el("tr", "", null, el("th", "", null, icon(r.icon), r.name), el("td", "", r.from), el("td", "to", r.to), el("td", "by", r.by))),
    ...texts.map((t) => { const td = el("td", "", t); td.colSpan = 4; return el("tr", "text", null, td); })) : null);
  return [group(v.past ? "Стало лучше" : "Станет лучше", "up", rows.filter((r) => r.good > 0), (v.gained || []).map((s) => `Появится: ${s}`)), group(v.past ? "Стало хуже" : "Станет хуже", "down", rows.filter((r) => r.good < 0), gone(v))];
}
// В таблице потеря урона по боссу уже есть, а в коротком виде таблицы нет.
const warnings = (v, brief = false) => [v.weak, ...(v.exact?.warn || []).filter((w) => brief || !/^По боссу/.test(w)), v.falls?.length && `Опасно низко станет: ${v.falls.join(", ")}`].filter(Boolean).map((w) => el("div", "warn", w));

// --- Свойства ---
// Слово справа отвечает, хорош ли стат. Под текстом видно почему: как выпал, нужен ли, что меняется.
// Ненужное собрано одним абзацем внизу, чтобы не мешало.
const ROLL = { trash: "слабо", mid: "средне", good: "хорошо", top: "отлично" };
function statList(stats, delta = true) {
  const main = stats.filter((s) => (s.weight || !s.ref || s.grade === "unknown") && s.label !== "Не для тебя"), junk = stats.filter((s) => !main.includes(s));
  const list = el("ul", "stats", null, ...main.map((s) => {
    const text = el("div", "", null, s.text);
    if (s.weight) {
      const diff = (delta && s.delta && s.deltaText) || s.range;
      text.append(el("div", "sub", null, s.quality ? el("span", `roll ${s.quality}`, `выпало ${ROLL[s.quality]}${s.tier ? `, T${s.tier}` : ""}`) : null,
        el("span", "", s.use), diff ? el("span", delta && s.delta > 0 ? "up" : delta && s.delta < 0 ? "down" : "", diff) : null));
    }
    return el("li", s.grade, null, icon(statIcon(s.ref)), text, el("span", "mark", markOf(s)));
  }));
  return [main.length ? list : null, junk.length ? el("p", "junk", `Билду не нужно: ${junk.map((s) => s.text).join("; ")}`) : null];
}
// Обычный вид: одно свойство, одна строка и одно слово.
function statLines(stats) {
  const main = stats.filter((s) => s.weight || !s.ref || s.grade !== "unknown" || s.label === "Не учтено"), idle = (s) => !s.weight && ["Не нужно", "Не для тебя"].includes(s.label);
  const list = main.filter((s) => !idle(s)), junk = stats.length - list.length;
  return [list.length ? el("ul", "lines", null, ...list.map((s) => el("li", s.grade, null, icon(statIcon(s.ref)), el("span", "", s.text), s.label ? el("span", "mark", markOf(s)) : null))) : null,
    junk && list.length ? el("p", "junk", `Ненужных тебе свойств: ${junk}`) : null];
}
// Низкий экран: те же статы одной строкой значков, ненужные пропущены.
const statStrip = (stats) => el("div", "strip", null, ...stats.filter((s) => s.weight).map((s) => { const i = el("span", s.grade, null, icon(statIcon(s.ref))); i.title = s.text; return i; }));

// --- Достоверность и билд ---
const SURE = { high: ["Точность высокая", "good"], medium: ["Точность средняя", "mid"], low: ["Точность приблизительная", "down"], none: ["Не посчитано", "unknown"] };
const sureLine = (s) => (s ? el("div", "sure", null, el("b", SURE[s.level][1], SURE[s.level][0]), el("span", "", `: ${s.text}`)) : null);
const byWhom = (g) => (g.author ? `${g.title}, автор ${g.author}` : g.title);
const BORROWED = "Важностей статов у этого гайда пока нет, показываю пользу для твоего персонажа";

// Пора надевать: дальше игрок нажмёт F5.
const puts = (r) => !!r.advice?.go;

// --- Вещи с сайта торговли: общее для окна и карточки поверх сайта ---
const HANDS = ["sword1", "axe1", "mace1", "spear", "flail", "dagger", "claw", "sword2", "axe2", "mace2", "quarterstaff", "crossbow", "talisman", "bow", "staff", "wand", "sceptre", "quiver", "shield", "focus"], OFFHAND = ["quiver", "shield", "focus"], TWOHAND = ["sword2", "axe2", "mace2", "quarterstaff", "crossbow", "talisman", "staff"];
const PLACES = { bow: "Лук", crossbow: "Самострел", sword1: "Одноручный меч", sword2: "Двуручный меч", axe1: "Одноручный топор", axe2: "Двуручный топор", mace1: "Одноручная булава", mace2: "Двуручная булава", spear: "Копьё", flail: "Кистень", dagger: "Кинжал", claw: "Коготь", quarterstaff: "Боевой посох", talisman: "Талисман", wand: "Жезл", staff: "Посох", sceptre: "Скипетр",
  quiver: "Колчан", shield: "Щит", focus: "Фокус", body_armour: "Нагрудник", helmet: "Шлем", gloves: "Перчатки", boots: "Сапоги", amulet: "Амулет", ring: "Кольцо", belt: "Пояс", jewel: "Самоцветы", life_flask: "Флакон жизни", mana_flask: "Флакон маны", charm: "Оберег" };
const say = (e) => [`урон ${percent(e.damage)}`, `живучесть ${percent(e.life)}`].join(", ");
const placeName = (slot, place) => (slot === "ring" ? `Кольцо ${place === "Ring 2" ? "справа" : "слева"}` : PLACES[slot] || (place === "Weapon 2" ? "Вторая рука" : place === "Weapon 1" ? "Оружие" : "Вещь"));
// Классы и восхождения, как их пишет русская игра.
const CLASS_NAMES = {"Marauder": "Дикарь", "Witch": "Ведьма", "Ranger": "Охотница", "Duelist": "Дуэлянт", "Shadow": "Тень", "Templar": "Жрец", "Warrior": "Воин", "Sorceress": "Чародейка", "Huntress": "Копейщица", "Mercenary": "Наёмник", "Monk": "Монах", "Druid": "Друид", "Oracle": "Оракул", "Shaman": "Шаман", "Master at Arms": "Мастер оружия", "Knight": "Рыцарь", "Amazon": "Амазонка", "Spirit Walker": "Ходящая среди духов", "Ritualist": "Ритуалист", "Tactician": "Тактик", "Witchhunter": "Охотник на ведьм", "Gemling Legionnaire": "Легионер каменитов", "Martial Artist": "Мастер боевых искусств", "Invoker": "Заклинатель стихий", "Acolyte of Chayula": "Служитель Чаюлы", "Deadeye": "Снайпер", "Pathfinder": "Следопыт", "Assassin": "Убийца", "Infiltrator": "Лазутчик", "Stormweaver": "Ткач бурь", "Chronomancer": "Хрономант", "Disciple of Varashta": "Ученица Варашты", "Titan": "Титан", "Warbringer": "Вестник войны", "Smith of Kitava": "Кузнец Китавы", "Infernalist": "Инферналист", "Blood Mage": "Маг крови", "Lich": "Лич", "Abyssal Lich": "Лич Бездны"};
const MANY = (n, one, few, many) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? one : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? few : many}`;
const MONEY_NAMES = { exalted: ["экзальт", "экзальта", "экзальтов"], divine: ["дивайн", "дивайна", "дивайнов"], chaos: ["сфера хаоса", "сферы хаоса", "сфер хаоса"] };
const short = (n) => String(Math.round(n * (n < 10 ? 10 : 1)) / (n < 10 ? 10 : 1)).replace(".", ",");
const asked = (a) => { const w = MONEY_NAMES[a.currency]; return !w ? `${short(a.amount)} ${a.currency}` : Number.isInteger(a.amount) ? MANY(a.amount, ...w) : `${short(a.amount)} ${w[1]}`; };
// Что станет хуже: игрок должен увидеть это до покупки.
const DROPS = { fire: "огонь", cold: "холод", lightning: "молния", chaos: "хаос" };
function dropsOf(x) {
  const { was, now } = x.compare.exact, out = [];
  if (was?.fire == null || !now) return [...x.hidden];
  for (const [k, n] of Object.entries(DROPS)) if (was[k] - now[k] >= 1) out.push(`${n} ${Math.round(was[k])} → ${Math.round(now[k])}%`);
  for (const [k, n] of [["life", "здоровье"], ["pool", "мана"], ["spirit", "дух"]]) { const a = was[k], b = now[k]; if (Number.isFinite(a) && Number.isFinite(b) && a - b >= 1) out.push(`${n} ${Math.round(a)} → ${Math.round(b)}`); }
  for (const v of x.compare.extra || []) if (v.drop > 0.5) out.push(`${v.name.toLowerCase()} ${short(v.from)} → ${short(v.to)}${v.unit || ""}`);
  return [...out, ...x.hidden];
}
// Какую вещь со страницы брать. Выбирает main.js (src/pick.js), здесь только слова. Пока не посчитаны все, победителя не называем.
function pageAnswer(r, exact) {
  const n = MANY(r.all, "вещи", "вещей", "вещей"), { best, beyond } = r, said = (title, tone, text = "", more = []) => ({ title, tone, text, more });
  if (!r.done && !r.waiting && !exact.on && !exact.busy) return said("Сравнить пока не могу", "unknown", "Сначала загрузи персонажа: открой окно, на Главной показано, как.");
  if (r.waiting || (!r.done && r.fits && exact.busy)) return { ...said("Примеряю вещи на тебя", "unknown", `Осталось ${r.waiting || r.fits} из ${r.all}.`), waiting: true };
  const rest = [r.fits > r.done && `Не смог примерить: ${r.fits - r.done}.`, r.dear && `Дороже твоего предела: ${r.dear}.`, r.unpriced && `Без понятной цены: ${r.unpriced}.`].filter(Boolean);
  if (r.none) return said("Пока ничего не бери", "trash", `${r.none}.`, rest);
  if (!best && beyond) return said("Не покупай: лучшее не по бюджету", "mid", `${beyond.name}: ${beyond.cost == null ? "цена непонятна" : `около ${MANY(Math.round(beyond.cost), "экзальта", "экзальтов", "экзальтов")}`}. ${upper(say(beyond.compare.exact))}.`, rest);
  if (!best) return said("Ничего не покупай", "trash", `Твоя лучше всех ${n} с этой страницы.`, rest);
  const late = best.tall ? `Наденешь с ${best.level} уровня.` : "", how = `На странице сайта найди ${best.ask?.seller ? "продавца" : "вещь"} через Ctrl+F и нажми Travel to Hideout.`;
  // Новый набор: судим по целям гайда, а цифры движка ещё со старыми вещами.
  if (best.set != null) return { ...said(best.instead ? `Не спеши: ${best.name}` : `Купи: ${best.name}`, best.instead ? "mid" : "good", best.instead ? `На все деньги выгоднее: ${best.instead.join(", ")}.` : late), best, price: best.ask ? asked(best.ask) : "цены нет", gains: best.instead ? "Лучшая на этой странице" : "Лучшая для нового набора", drops: [], seller: best.ask?.seller || "",
    more: [`Сейчас, со старыми вещами: ${say(best.compare.exact)}.${dropsOf(best).length ? ` Потеряешь: ${dropsOf(best).join(", ")}.` : ""}`, `${placeName(best.slot, best.compare.place)}. Лучшая из ${n}.`, how, "Надень, наведи и нажми F5: следующий поиск учтёт её.", ...rest].filter(Boolean) };
  const { ask } = best, part = r.sure && best.advice.label !== "Надень", drops = dropsOf(best); // «с оговоркой»: лучше, но не даром
  return { ...said(`${!r.sure ? "Не спеши" : part ? "Можно купить" : "Купи"}: ${best.name}`, r.sure && !part ? "good" : "mid", late), best, price: ask ? asked(ask) : "цены нет", gains: upper(say(best.compare.exact)), drops, seller: ask?.seller || "",
    more: [(!r.sure || part) && upper(best.advice.why.replace(/^урон [^а-я]+живучесть [^а-я]+но /i, "")), `${placeName(best.slot, best.compare.place)} вместо «${best.compare.name || "пустого места"}». Лучшая из ${n}.`, `На странице сайта найди ${ask?.seller ? "продавца" : "вещь"} через Ctrl+F и нажми Travel to Hideout.`, ...rest].filter(Boolean) };
}
const pageLines = (a) => [a.text ? el("p", "", a.text) : null, a.best ? el("p", "sum", null, el("strong", "", a.price), ` ${a.gains}`) : null, a.drops?.length ? el("p", "warn", `Потеряешь: ${a.drops.join(", ")}`) : null, a.seller ? el("p", "", `Продавец: ${a.seller}`) : null].filter(Boolean);
