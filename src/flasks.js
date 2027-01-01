"use strict";
// Флаконы и обереги. В урон и живучесть Path of Building они входят, только пока действуют, поэтому судим их по тому,
// что они делают: сколько вернут за раз, как быстро и надолго ли хватит зарядов. Формулы те же, что в PoB (Item.lua, flaskData).
const BASES = require("./data/flasks.json");
const { russian } = require("./item");
const { plural } = require("./words");

const SLOTS = { life: "life_flask", mana: "mana_flask", charm: "charm" };
const PLACES = { life_flask: ["Flask 1"], mana_flask: ["Flask 2"], charm: ["Charm 1", "Charm 2", "Charm 3"] };
const isFlask = (slot) => slot in PLACES;
const CAP = 75, NEAR = 5;

// Длинные имена раньше: «Возвышенный флакон» не должен попасть под короткое совпадение.
const FIND = Object.entries(BASES).flatMap(([en, b]) => [[en.toLowerCase(), en], [b.ru.toLowerCase(), en]]).sort((a, b) => b[0].length - a[0].length);
const baseOf = (item) => { const t = `${item.base} ${item.name}`.toLowerCase(); return (FIND.find(([n]) => t.includes(n)) || [])[1] || null; };

// Когда срабатывает оберег и что даёт, пока действует. Числа основ из Path of Building.
const CHARMS = {
  "Ruby Charm": { icon: "fire", short: "Огонь", when: "получаешь удар огнём", gives: "+25% к сопротивлению огню", key: "fire", resist: 25 },
  "Sapphire Charm": { icon: "cold", short: "Холод", when: "получаешь удар холодом", gives: "+25% к сопротивлению холоду", key: "cold", resist: 25 },
  "Topaz Charm": { icon: "lightning", short: "Молния", when: "получаешь удар молнией", gives: "+25% к сопротивлению молнии", key: "lightning", resist: 25 },
  "Amethyst Charm": { icon: "chaos", short: "Хаос", when: "получаешь удар хаосом", gives: "+18% к сопротивлению хаосу", key: "chaos", resist: 18 },
  "Thawing Charm": { icon: "cold", short: "Заморозка", when: "тебя заморозили", gives: "снимает заморозку и не даёт заморозить снова" },
  "Staunching Charm": { icon: "life", short: "Кровь", when: "у тебя кровотечение", gives: "снимает кровотечение и не даёт наложить его снова" },
  "Antidote Charm": { icon: "chaos", short: "Яд", when: "тебя отравили", gives: "снимает яд и не даёт отравить снова" },
  "Dousing Charm": { icon: "fire", short: "Поджог", when: "тебя подожгли", gives: "тушит и не даёт поджечь снова" },
  "Grounding Charm": { icon: "lightning", short: "Шок", when: "на тебе шок", gives: "снимает шок и не даёт наложить его снова" },
  "Stone Charm": { icon: "stun", short: "Оглушение", when: "тебя оглушили", gives: "не даёт оглушить снова" },
  "Silver Charm": { icon: "move", short: "Замедление", when: "тебя замедлили", gives: "замедление на тебя не действует" },
  "Golden Charm": { icon: "rarity", short: "Добыча", when: "убиваешь редкого или уникального врага", gives: "+15% к редкости находок" },
  "Cleansing Charm": { icon: "chaos", short: "Проклятие", when: "тебя прокляли", gives: "проклятия на тебя не действуют" },
};
const INC = ["#% increased Amount Recovered", "#% increased Life Recovered", "#% increased Mana Recovered"];
const KNOWN = new Set([...INC, "#% increased Recovery rate", "#% increased Duration", "#% increased Charges per use", "#% increased maximum Charges", "#% increased Charges gained", "Instant Recovery", "#% of Recovery applied Instantly"]);
const PRICE = { "Removes #% of Mana Recovered from Life when used": "здоровья", "Removes #% of Life Recovered from Mana when used": "маны" };

// Свойство помогает или мешает. Расход зарядов и плата здоровьем хороши, когда их меньше.
const pays = (x) => (PRICE[x.ref] || (x.ref === "#% increased Charges per use" ? x.value > 0 : x.value < 0) ? "trash" : "good");

// У вещей из импорта текст английский.
const words = (m) => (!/[а-я]/i.test(m.text) && m.ref ? russian(m.ref, m.values || [m.value]) : m.text);
// Всё, что делает флакон. Числа, написанные игрой, главнее наших.
function measure(item) {
  const name = baseOf(item), b = BASES[name];
  if (!b) return null;
  const sum = (...refs) => item.mods.filter((m) => refs.includes(m.ref)).reduce((n, m) => n + m.value, 0), quality = 1 + (item.props.quality || 0) / 100;
  const inc = (...refs) => 1 + sum(...refs) / 100, charm = b.kind === "charm";
  const instant = item.mods.some((m) => m.ref === "Instant Recovery") ? 100 : sum("#% of Recovery applied Instantly");
  const out = {
    base: name, kind: b.kind, level: b.level, instant,
    amount: Math.round(b.amount * quality * inc(...INC)),
    seconds: Math.round(b.seconds * inc("#% increased Duration") * (charm ? quality : 1) / inc("#% increased Recovery rate") * 10) / 10,
    use: Math.floor(b.use * inc("#% increased Charges per use")), max: Math.floor(b.max * inc("#% increased maximum Charges")),
    gained: inc("#% increased Charges gained"),
    extra: item.mods.filter((m) => !KNOWN.has(m.ref) && !PRICE[m.ref] && !/^Used when/.test(m.ref)).map((m) => ({ ref: m.ref, text: words(m), value: m.value })), ...item.flask,
  };
  out.times = Math.max(0, Math.floor(out.max / Math.max(1, out.use)));
  out.price = Object.entries(PRICE).filter(([ref]) => sum(ref)).map(([ref, of]) => ({ of, n: Math.round(out.amount * sum(ref) / 100) }))[0] || null;
  return out;
}

const number = (n) => Math.round(n).toLocaleString("ru").replace(/\s/g, "\u00a0"), tenth = (n) => String(Math.round(n * 10) / 10).replace(".", ",");
const words3 = (n, one, few, many) => plural(n, one, few, many).replace(/^\S+ /, "");
const times = (n) => `${n} ${n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? "раза" : "раз"}`;
const title = (m) => (m.kind === "charm" ? `${CHARMS[m.base].short}: ${CHARMS[m.base].gives}` : `${number(m.amount)} ${m.kind === "life" ? "здоровья" : "маны"} ${m.instant >= 100 ? "сразу" : `за ${tenth(m.seconds)} с`}`);
// Сколько сопротивления оберег добавит на самом деле: выше предела оно не работает.
function real(m, profile) {
  const c = CHARMS[m.base];
  if (!c?.key) return null;
  const now = profile[c.key];
  return Math.min(CAP, now + c.resist) - Math.min(CAP, now);
}
const NAME = { fire: "огонь", cold: "холод", lightning: "молния", chaos: "хаос" };

// То, чего нет среди крупных чисел, словами: для подробного вида и окна.
function facts(m, profile) {
  const out = [];
  if (m.kind === "charm") { if (real(m, profile) === 0) out.push(`Сейчас это сопротивление лишнее: ${NAME[CHARMS[m.base].key]} у тебя уже ${CAP}%, выше предела оно не действует.`); }
  else {
    if (m.instant > 0 && m.instant < 100) out.push(`Из них ${number(m.amount * m.instant / 100)} сразу.`);
    if (m.price) out.push(`За раз забирает ${number(m.price.n)} ${m.price.of}.`);
  }
  out.push(`Тратит ${m.use} из ${m.max} зарядов за раз.`);
  return out;
}

// Строки сравнения: сколько за раз, как быстро, сколько раз подряд и как скоро снова.
function against(old, now) {
  const rows = [], add = (icon, name, a, b, show, up = true) => { if (Math.abs(a - b) > 1e-9) rows.push({ icon, name, from: show(a), to: show(b), by: a ? `${b > a ? "+" : "−"}${Math.round(Math.abs(b / a - 1) * 100)}%` : "", good: up ? b - a : a - b, drift: (a ? (b / a - 1) * 100 : 100) * (up ? 1 : -1) }); };
  const icon = now.kind === "charm" ? CHARMS[now.base].icon : now.kind;
  if (now.kind === "charm") add(icon, "Действует", old.seconds, now.seconds, (n) => `${tenth(n)} с`);
  else {
    add(icon, "За один раз", old.amount, now.amount, number);
    const speed = (m) => m.amount * (m.instant / 100) + m.amount * (1 - m.instant / 100) / Math.max(1, m.seconds); // сколько вернёт первая секунда
    add("speed", "За первую секунду", speed(old), speed(now), number);
  }
  add("flask", "Хватит подряд", old.times, now.times, times);
  // Сколько зарядов с врагов нужно на одно применение.
  add("flask", "Зарядов на раз", old.use / old.gained, now.use / now.gained, tenth, false);
  add(now.kind === "life" ? "mana" : "life", `Забирает ${(now.price || old.price)?.of}`, old.price?.n || 0, now.price?.n || 0, number, false);
  return rows;
}
function weigh(old, now) {
  // Одинаковое свойство сравниваем и по величине: 10 маны вместо 70 это потеря.
  const total = (m, ref) => m.extra.filter((x) => x.ref === ref).reduce((n, x) => n + (x.value ?? 1), 0);
  const rows = against(old, now), more = (a, b) => a.extra.filter((x) => total(a, x.ref) > total(b, x.ref)), gained = more(now, old);
  const lost = more(old, now).map((x) => { const same = now.extra.find((y) => y.ref === x.ref); return { text: same ? `${x.text}, станет ${tenth(total(now, x.ref))}` : x.text }; });
  const up = rows.some((r) => r.drift >= NEAR) || gained.length > 0, down = rows.some((r) => r.drift <= -NEAR) || lost.length > 0;
  return { rows, lost: lost.map((x) => x.text), gained: gained.map((x) => x.text), kind: up && down ? "trade" : up ? "better" : down ? "worse" : "same" };
}
// Лучшая основа, открытая уровню: видно, насколько флакон отстал.
// Бледный флакон бывает только уникальным, его не ищут.
function topBase(kind, level) {
  return Object.values(BASES).filter((b) => b.kind === kind && b.level <= level && b.ru !== "Бледный флакон").sort((a, b) => b.amount - a.amount)[0];
}
// Сколько возвращает за секунду. Мгновенный флакон секундами не меряем.
const perSecond = (m) => (m.instant >= 100 ? null : m.amount / Math.max(0.1, m.seconds));
// Следующая ступень. Чистая основа без свойств часто слабее того, что уже надето, поэтому сравниваем и говорим прямо.
// now: даже без свойств она лучше нынешнего флакона.
function nextStep(m, best) {
  const name = best.ru.toLowerCase(), a = perSecond(m), b = perSecond({ ...best, instant: 0 });
  const numbers = a == null ? `${number(m.amount)} сразу против ${number(best.amount)} за ${tenth(best.seconds)} с` : `${tenth(a)} в секунду против ${tenth(b)}`;
  const more = best.amount > m.amount, faster = a != null && b > a;
  if (more && faster) return { now: true, name, text: `${upper(name)}: даже без свойств лучше этого, ${tenth(b)} в секунду против ${tenth(a)}.` };
  if (!more && !faster) return { now: false, name, text: `${upper(name)}, но только с хорошими свойствами. Без них он слабее твоего: у тебя ${numbers}.` };
  return { now: false, name, text: `${upper(name)} с хорошими свойствами. Без них ${more ? "он вернёт больше, но медленнее" : "он быстрее, но вернёт меньше"}: у тебя ${number(m.amount)} за ${tenth(m.seconds)} с, у него ${number(best.amount)} за ${tenth(best.seconds)} с.` };
}
const upper = (t) => t[0].toUpperCase() + t.slice(1);
// Главные числа отдельно от слов: карточка показывает их крупно и второй раз не пишет.
function meters(m, profile, pool) {
  const uses = { icon: "flask", value: String(m.times), name: words3(m.times, "применение", "применения", "применений") };
  if (m.kind === "charm") {
    const c = CHARMS[m.base], r = real(m, profile);
    return { icon: c.icon, title: upper(c.gives), sub: `Когда ${c.when}${r ? `. ${upper(NAME[c.key])} ${Math.min(CAP, profile[c.key])} → ${Math.min(CAP, profile[c.key]) + r}%` : ""}`, cells: [{ icon: "clock", value: tenth(m.seconds), name: "сек. действует" }, uses] };
  }
  const rate = perSecond(m);
  return { icon: m.kind, big: number(m.amount), unit: m.kind === "life" ? "здоровья" : "маны", share: pool ? Math.round((m.amount / pool) * 100) : null, of: m.kind === "life" ? "твоего здоровья" : "твоей маны",
    cells: [rate == null ? { icon: "clock", value: "сразу", name: "возвращает" } : { icon: "speed", value: tenth(rate), name: "в секунду" }, ...(rate == null ? [] : [{ icon: "clock", value: tenth(m.seconds), name: "сек. действует" }]), uses] };
}
function gradeOf(m, profile) {
  if (m.kind === "charm") return real(m, profile) === 0 && !m.extra.length ? "mid" : "good";
  const part = BASES[m.base].amount / topBase(m.kind, profile.level).amount;
  return part >= 0.98 ? "top" : part >= 0.85 ? "good" : part >= 0.55 ? "mid" : "trash";
}
const ORDER = ["better", "trade", "same", "worse"];

// worn: надетое с местами. Возвращает то же, что judge: одна форма на карточку и окно.
function judgeFlask(item, profile, worn, mine) {
  const m = measure(item);
  if (!m) return { error: "Не узнал этот флакон или оберег", name: item.name, base: item.base };
  const pool = { life: profile.life, mana: profile.mana }[m.kind], russian = BASES[m.base].ru;
  const grade = gradeOf(m, profile), best = m.kind !== "charm" && grade !== "top" ? topBase(m.kind, profile.level) : null;
  const need = item.requires.level > profile.level || m.level > profile.level ? `Пока не наденешь, требуется ${Math.max(item.requires.level || 0, m.level)} уровень` : "";
  const r = {
    name: /[а-я]/i.test(item.name) ? item.name : russian, base: russian, slot: SLOTS[m.kind], rarity: item.rarity, dps: "", dpsValue: 0, need, score: null, grade, label: title(m), short: m.kind === "charm" ? CHARMS[m.base].short : number(m.amount), icon: m.kind === "charm" ? CHARMS[m.base].icon : "flask",
    facts: facts(m, profile), meters: meters(m, profile, pool), next: best ? nextStep(m, best) : null,
    notes: item.rarity === "unique" ? ["Уникальный: особые свойства я не сравниваю"] : [], compare: mine ? { verdict: "same", text: "Это сейчас на тебе" } : null,
    stats: [...item.mods.filter((x) => !/^Used when/.test(x.ref)), ...item.unknown.map((text) => ({ text }))].map((x) => ({ text: x.ref ? words(x) : x.text, ref: x.ref, grade: x.ref ? pays(x) : "unknown", label: x.ref ? "" : "Не распознал", weight: 0 })),
  };
  if (mine) return r;
  const views = worn.filter((w) => w.slot === r.slot).map((w) => {
    const o = measure(w);
    if (!o) return null;
    const v = { place: w.place, name: /[а-я]/i.test(w.name) ? w.name : BASES[o.base].ru, old: o, resists: [], text: "" };
    if (o.base !== m.base && m.kind === "charm") return { ...v, kind: "other", rows: [], special: [`${CHARMS[o.base].gives}`, ...o.extra.map((x) => x.text)], lost: [] };
    const w2 = weigh(o, m);
    return { ...v, ...w2, special: w2.lost, lost: [] };
  }).filter(Boolean);
  const same = views.filter((v) => v.kind !== "other").sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind))[0];
  // Другой оберег ставят вместо того, который сейчас ничего не даёт.
  const idle = (v) => real(v.old, profile) === 0, spare = views.filter(idle).sort((a, b) => a.old.extra.length - b.old.extra.length)[0];
  const view = same || (real(m, profile) !== 0 && spare) || views[0];
  const tone = { better: "better", worse: "worse" }[view?.kind] || "same";
  // Лишнее сопротивление потерей не считаем: сейчас оно ничего не даёт.
  const off = view?.kind === "other" && idle(view);
  return { ...r, compare: view ? { ...view, old: undefined, idle: off, special: off ? view.special.slice(1) : view.special, verdict: tone } : null, gain: real(m, profile) };
}

// Совет. Твёрдо говорим, только когда новый не хуже ни в чём.
function adviseFlask(item, r) {
  const v = r.compare, sure = item.unknown.length || item.rarity === "unique" ? { level: "low", text: "не все свойства понял" } : { level: "high", text: "сравниваю по числам самих флаконов, без дерева и других вещей" };
  const say = (rows) => rows.map((x) => `${x.name.toLowerCase()} ${x.by || x.to}`).join(", "), word = sure.level === "high" ? ["Надень", "Хуже надетой"] : ["Предварительно интересно", "Похоже, хуже"];
  const answer = () => {
    if (r.need) return ["Придержи", r.need.toLowerCase()];
    if (v?.free) return r.gain === 0 ? ["Норм", "место свободно, но это сопротивление у тебя уже на пределе"] : [word[0], "это место свободно"];
    if (!v) return ["Недостаточно данных", "не знаю, что на тебе. Нажми F5 на надетом"];
    if (v.kind === "other") {
      if (r.gain === 0) return ["Не нужна", "это сопротивление у тебя уже на пределе"];
      if (v.idle && r.gain >= 10) return v.special.length ? ["Спорная замена", `закроет слабое место, но пропадёт: ${v.special.join(", ").toLowerCase()}`] : ["Вероятно лучше", `«${v.name}» сейчас ничего не даёт, а этот закроет слабое место`];
      return ["Норм", "другая защита: бери, если чаще умираешь от этого"];
    }
    const up = v.rows.filter((x) => x.good > 0), down = v.rows.filter((x) => x.good < 0);
    // Лишний оберег на такой же лишний: дело не в том, насколько он лучше.
    if (r.gain === 0 && v.kind !== "worse" && !v.gained?.length) return ["Норм", "это сопротивление у тебя уже на пределе, лучше оберег от другого"];
    if (v.kind === "better") return [word[0], [say(up), ...(v.gained || []).map((t) => t.toLowerCase())].filter(Boolean).join(", ")];
    if (v.kind === "worse") return [word[1], [say(down), ...v.special.map((t) => `нет: ${t.toLowerCase()}`)].filter(Boolean).join(", ")];
    if (v.kind === "same") return ["Норм", "почти то же самое"];
    return ["Спорная замена", `лучше: ${[say(up), ...v.gained.map((t) => t.toLowerCase())].filter(Boolean).join(", ")}; хуже: ${[say(down), ...v.special.map((t) => `нет «${t.toLowerCase()}»`)].filter(Boolean).join(", ")}`];
  };
  return { advice: answer(), sure };
}

// Какой оберег закрыл бы самую слабую стихию и какой из надетых сейчас ничего не даёт.
function charmHint(worn, profile) {
  const list = worn.filter((w) => w.slot === "charm").map((w) => ({ w, m: measure(w) })).filter((x) => x.m);
  const low = ["fire", "cold", "lightning"].sort((a, b) => profile[a] - profile[b])[0], want = Object.keys(CHARMS).find((n) => CHARMS[n].key === low);
  if (!list.length || profile[low] >= 60 || list.some((x) => x.m.base === want)) return null;
  const idle = list.filter((x) => real(x.m, profile) === 0).sort((a, b) => a.m.extra.length - b.m.extra.length)[0];
  return idle ? { place: idle.w.place, text: `${BASES[want].ru}: при ударе ${low === "fire" ? "огнём" : low === "cold" ? "холодом" : "молнией"} ${NAME[low]} ${Math.round(profile[low])} → ${Math.round(Math.min(CAP, profile[low] + 25))}% на 4 с. Ставь вместо «${BASES[idle.m.base].ru}»: ${NAME[CHARMS[idle.m.base].key]} у тебя и так на пределе.` } : null;
}

module.exports = { charmHint, PLACES, isFlask, baseOf, measure, judgeFlask, adviseFlask, SLOTS, BASES };
