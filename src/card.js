"use strict";
// Карточка поверх игры. Ещё её рисует окно настроек как образец.
// Порядок всегда один: что за вещь, что с ней делать, главные числа, что изменится, свойства. Объяснения открывает F7.
const factList = (r) => el("div", "block facts", null, ...r.facts.map((t) => el("div", "", t)));
const ROWS = 3; // столько плюсов и минусов видно без подробностей

function head(r) {
  const of = r.meters ? (r.slot === "charm" ? null : "Основа") : r.slot === "jewel" ? null : "Статы", known = of && r.grade !== "unknown" && !r.loot;
  const rank = known && (r.full || !r.compare?.exact) ? el("span", `rank ${r.grade}`, null, pips(r.grade), `${of} ${(r.meters ? BASE_WORD : talk.many)[r.grade]}`) : null;
  const on = r.mine || r.worn ? el("span", "on", r.slot === "jewel" ? "Вставлен" : "Надето") : null;
  const own = r.have ? el("span", "own", r.have) : null;
  // Насколько верить совету. Почему не полностью, сказано внизу карточки.
  const trust = !r.full || !r.sure || r.waiting || r.worn || r.loot ? null : el("span", `trust ${SURE[r.sure.level][1]}`, SURE[r.sure.level][0]);
  const g = r.guide, context = g && !r.loot && r.full ? el("div", "context", null, icon("arrow"), [g.skill, g.author || g.title, g.stage].filter(Boolean).join(" · ")) : null;
  const other = r.foreign ? el("span", "other", "Не для твоего билда") : null;
  return el("div", "name", null, context, el("b", r.rarity || "", r.name), r.base && r.base !== r.name ? el("span", "", r.base) : null, rank || on || own || trust || other ? el("div", "tags", null, other, rank, on, own, trust) : null);
}
// Совет для карточки. Проценты урона и живучести стоят ниже крупно, поэтому под советом пишем, вместо чего надевать.
const NUMBERS = /^(урон [+−]\d+%(, )?)?(живучесть [+−]\d+%)?$/;
// Ответ крупно: брать или нет. Слова расчёта («Спорная замена», «Вероятно хуже») остаются спискам окна, человеку у прилавка нужно решение.
const YES = new Set(["Надень", "Надень с оговоркой", "Вероятно лучше", "Предварительно интересно", "Вставь", "Вероятно поможет"]);
const NO = new Set(["Норм", "Не нужна", "Не нужен", "Скорее не нужен", "Не надевай", "Не вставляй", "Хуже надетой", "Вероятно хуже", "Похоже, хуже", "Рискованно"]);
const LATER = new Set(["Придержи", "На потом"]);
function decide(r, c) {
  const { label, why, early } = r.advice, e = c?.exact, m = r.market, put = r.slot === "jewel" ? "Вставь" : "Надень";
  const up = e ? Math.max(e.damage || 0, 0) + Math.max(e.life || 0, 0) : 0, down = e ? Math.max(-e.damage || 0, 0) + Math.max(-e.life || 0, 0) : 0;
  // Размен берём, только если выигрыш вдвое больше потери и ничего из закреплённого и неизвестного не мешает.
  const swap = label === "Спорная замена", runed = label === "Придержи" && /^с рунами/.test(why) && r.runes?.runes.length;
  const block = r.bar?.hard || (swap && r.bar?.soft) || "";
  const yes = !block && (YES.has(label) || runed || (swap && up >= 10 && up >= down * 2 && !/просил не терять|неизвестн|выиграет она/.test(why))), no = NO.has(label) || ((swap || block) && !yes);
  if (!yes && !no && !LATER.has(label)) return null;
  const sure = block || !r.sure || r.sure.level === "high", word = (a) => (sure && !early ? a : `Скорее ${a[0].toLowerCase()}${a.slice(1)}`);
  const cost = runed && r.runes.cost ? `, это ещё ${shortNumber(r.runes.cost)} экз.` : "", reason = runed ? `Вставь ${stack(r.runes.runes)}: ${[["живучесть", r.runes.e.life], ["урон", r.runes.e.damage]].filter(([, n]) => Math.round(n)).map(([t, n]) => `${t} ${percent(n)}`).join(", ")}${cost}` : why;
  // Одна причина, без процентов: они крупно стоят ниже.
  if (block && (YES.has(label) || runed || swap)) return { label: r.owned ? "Оставь свою" : "Не бери", why: block[0].toUpperCase() + block.slice(1), tone: "trash", early };
  // Вставки тоже надо купить: если за каждый процент просят слишком много, вещь не стоит брать ради них.
  if (runed && !(r.runes.cost != null && r.runes.cost <= PER_PERCENT * Math.max(1, r.runes.e.life + r.runes.e.damage))) return { label: r.owned ? "Оставь свою" : "Не бери", why: `Лучше твоей станет только с ${r.runes.cores ? "ядрами душ" : "рунами"} ${r.runes.cost ? `за ${shortNumber(r.runes.cost)} экз.` : "неизвестной цены"}: ${[["живучесть", r.runes.e.life], ["урон", r.runes.e.damage]].filter(([, n]) => Math.round(n)).map(([t, n]) => `${t} ${percent(n)}`).join(", ")}`, tone: "trash", early };
  if (LATER.has(label) && !runed) return { label: r.owned ? "Оставь на потом" : "Бери на потом", why: reason, tone: "good", early };
  if (yes) return { label: word(r.owned ? put : "Бери"), why: reason, tone: "top", early };
  // Вещь с ядрами душ пустой не судим: говорим и то, какой она станет и во что это обойдётся.
  const f = r.runes, cored = f?.cores && f.runes.length && Math.round(f.e.life) > Math.round(e?.life || 0);
  if (cored) return { label: r.owned ? "Оставь свою" : "Не бери", why: `Пустая: живучесть ${percent(e.life)}. С ядрами душ${f.cost != null ? ` за ${shortNumber(f.cost)} экз.` : ""}: ${percent(f.e.life)}`, tone: "trash", early };
  // Себе не нужна, а продать можно: крупно пишем это, причину «почему не себе» рядом.
  if (!r.owned && m?.sale?.sell) return { label: m.sale.label, why: `Себе ${r.slot === "jewel" ? "не нужен" : "не нужна"}. ${m.sale.why}`, tone: m.sale.tone, early, sale: true };
  return { label: r.owned ? "Оставь свою" : m?.keep ? (r.slot === "jewel" ? "Тебе не нужен" : "Тебе не нужна") : word("Не бери"), why: reason, tone: "trash", early };
}
const PER_PERCENT = 10; // экзальтов за один процент прибавки
const shortNumber = (n) => String(n >= 10 ? Math.round(n) : Math.round(n * 10) / 10).replace(".", ",");
const stack = (list) => list.map((x) => (x.n > 1 ? `${x.n} × «${x.name}»` : `«${x.name}»`)).join(", ");
function answer(r, c) {
  if (r.worn && r.slip) return { label: "Проверь", tone: "mid", why: `Теперь на тебе «${r.name}»: ${r.slip.fell.map((x) => `${x.name} ${number(x.from)} → ${number(x.to)}`).join(", ")}` };
  if (r.worn) {
    const what = r.slot === "jewel" ? "он вставлен" : "она на тебе";
    const why = r.worn !== "new" ? (r.holes == null ? "Она уже отмечена надетой" : r.holes ? `Она уже отмечена надетой. Пустых гнёзд теперь: ${r.holes}` : "Она уже отмечена надетой. Пустых гнёзд нет") : r.instead === r.name ? "Запомнил её заново, с новыми рунами и свойствами" : r.both ? `Надеты оба: и «${r.both}»` : `Теперь ${what}${r.instead ? ` вместо «${r.instead}»` : ""}`;
    return { label: r.worn === "new" ? "Запомнил" : "Уже знаю", tone: "good", why };
  }
  if (!r.advice) return { label: r.label, tone: r.grade, why: "" };
  const d = !r.mine && !r.loot && r.draft;
  if (d?.waiting) return { label: "Считаю…", why: "Примеряю к новому набору", tone: "unknown" };
  if (d?.inIt) return { label: "В новом наборе", why: d.why, tone: "good" };
  if (d) return { label: d.yes ? "Бери" : "Не бери", why: `${d.why}${d.level ? `. Надевается с ${d.level} уровня` : ""}`, tone: d.yes ? "top" : "trash" };
  const firm = !r.mine && !r.loot && !r.waiting && decide(r, c);
  if (firm) return firm;
  const bare = NUMBERS.test(r.advice.why), e = c?.exact;
  if (bare && e && r.advice.label === "Спорная замена") return { ...r.advice, why: e.life < 0 ? "Урона больше, но выживать труднее. Решать тебе" : "Выживать легче, но урона меньше. Решать тебе" };
  if (bare && e && c.name && r.advice.tone === "trash") return { ...r.advice, why: `Оставь «${c.name}»` };
  // Строки сравнения флаконов идут ниже с числами, поэтому совет их не пересказывает.
  if (r.meters && c?.rows && c.name && (c.rows.length || c.special?.length)) {
    const why = { "Спорная замена": "В чём-то лучше, в чём-то хуже. Решать тебе", "Хуже надетой": `Оставь «${c.name}»`, "Похоже, хуже": `Оставь «${c.name}»`, "Вероятно хуже": `Оставь «${c.name}»`, "Надень": `Вместо «${c.name}»` }[r.advice.label];
    if (why) return { ...r.advice, why };
  }
  if (e && c.again && r.advice.label === "Спорная замена" && /повторный выстрел/.test(r.advice.why)) return { ...r.advice, why: "Точная прибавка неизвестна. Свой лук пока сохрани" };
  // Проценты показаны ниже крупно, под решением остаётся сама оговорка.
  const debt = e && r.advice.why.split(/, но (?=придётся вернуть|просядет хаос)/)[1];
  if (debt) return { ...r.advice, why: debt };
  const instead = c?.exact && c.name ? `${r.slot === "jewel" ? "Вместо" : "Вместо надетого:"} «${c.name}»` : c?.exact && c.where || "";
  return bare && instead ? { ...r.advice, why: instead } : r.advice;
}
// Крупные числа флакона и оберега. Второй раз словами их не повторяем.
function meterBlock(m) {
  const top = m.big ? el("div", "amount", null, icon(m.icon), el("strong", "", m.big), el("span", "", m.unit))
    : el("div", "amount text", null, icon(m.icon), el("div", "", null, el("b", "", m.title), el("span", "", m.sub)));
  const bar = m.share ? el("div", "share", null, el("div", "gauge", null, el("i", "")), el("span", "", `${m.share}% ${m.of}`)) : null;
  if (bar) bar.querySelector("i").style.width = `${Math.min(100, m.share)}%`;
  return el("div", `meters ${m.icon}`, null, top, bar, el("div", "cells", null, ...m.cells.map((c) => el("div", "", null, icon(c.icon), el("b", "", c.value), el("span", "", c.name)))));
}
function compareBlock(c, full, why) {
  const parts = [], title = !c.exact && (c.where || (c.rows && c.name && !/^(Вместо|Оставь)/.test(why) ? `Вместо «${c.name}»` : ""));
  if (title) parts.push(el("h3", "", title));
  if (!c.exact && c.text && !/^(Надето|Это сейчас)/.test(c.text)) parts.push(el("div", c.verdict, null, el("b", "line", c.text)));
  parts.push(...(full ? changeTables(c) : [shortChanges(c)]), ...(full ? warnings(c) : []));
  const real = parts.filter(Boolean);
  return real.length ? el("div", "block", null, ...real) : null;
}
// «Было и стало» после сферы или руны. Коротко три перемены, остальные по F7.
function forgeBlock(f, full) {
  if (!f) return null;
  const line = (tone, mark, ...kids) => el("li", `${tone} turn`, null, el("b", "", mark), el("span", "", null, ...kids)), { gone, came, moved } = f.change;
  const all = [...gone.map((t) => line("down", "−", t)), ...moved.map((m) => line("even", "", m.text, el("small", "", ` было ${m.from}`))), ...came.map((t) => line("up", "+", t))], shown = full ? all : all.slice(0, 4);
  const part = (name, n) => el("span", trend(n), null, `${name} `, el("b", "", percent(n)));
  return el("div", "block forged", null, el("h3", f.tone || "", f.label || (f.waiting ? "Изменилась. Считаю, лучше ли стало…" : "Что изменилось")),
    f.e && el("div", "sums", null, "К прежнему виду:", part("урон", f.e.damage), part("живучесть", f.e.life), f.e.later && Math.abs(f.e.later.life - f.e.life) >= 1 ? part("после кампании живучесть", f.e.later.life) : null), f.why && el("span", "warn", upper(f.why)),
    el("ul", "moves", null, ...shown), all.length > shown.length ? el("small", "", `И ещё перемен: ${all.length - shown.length}`) : null);
}
// Три самых заметных перемены. Особые свойства, которые пропадут, сверх них, а остальное открывает F7.
const MATTERS = { "Здоровье": 0.15, "Мана": 0.05, "Дух": 0.5, "Урон по боссу": 1, "Мана при стрельбе": 3, "Шанс уклониться": 1.5, "Огонь": 1.5, "Холод": 1.5, "Молния": 1.5, "Хаос": 1, "Атак в секунду": 300, "Здоровье за убийство": 0.3, "Скорость атаки": 2, "Скорость бега": 3, "Число снарядов": 50, "Пробивание целей": 0.3, "Бонус к уровню камней": 15, "Места под обереги": 20, "Редкость находок": 0.3 };
function shortChanges(c) {
  // Урон по боссу отдельно, только если он меняется иначе, чем обычный.
  const rows = changes(c).filter((r) => r.name !== "Урон по боссу" || Math.abs(r.good - (c.exact?.damage || 0)) >= 2), size = (r) => Math.abs(r.good) * (MATTERS[r.name] ?? 0.5);
  // Потерю духа показываем всегда: без него выключатся ауры, а на уроне этого не видно.
  const sorted = [...rows].sort((x, y) => size(y) - size(x)), top = sorted.filter((r, i) => i < ROWS || (r.name === "Дух" && r.good < 0));
  const line = (r) => el("li", r.good > 0 ? "up" : "down", null, icon(r.icon), el("span", "", r.name), el("b", "", r.by || r.to), el("small", "", `${r.from} → ${r.to}`));
  const said = (tone, t) => el("li", `${tone} text`, null, icon("other"), el("span", "", t));
  const list = [...top.filter((r) => r.good < 0).map(line), ...gone(c).map((t) => said("down", t)), ...top.filter((r) => r.good > 0).map(line), ...(c.gained || []).map((t) => said("up", `Появится: ${t}`))];
  return list.length ? el("ul", "moves", null, ...list, null) : null;
}
// Чего движок не посчитал на луке, который снимают. Потолок знаем, а самой прибавки нет.
function againBlock(c, full) {
  if (!c.again || !(c.exact?.damage > 0)) return null;
  return el("div", "block unseen", null, el("b", "", "Не учтено в расчёте"), el("div", "", null, "Повторный выстрел твоего лука", el("b", "", `−${c.again}% шанса`)),
    full ? el("span", "", `Полный ли урон у повтора и занимает ли он время, игра не пишет. Больше ${c.again}% урона он не даёт.`) : null);
}
// Второе кольцо коротко: главное уже сказано про первое.
function otherBlock(c) {
  if (!c.exact) return el("div", "block other", null, el("h3", "", `Вместо «${c.name}»`), c.text && !/^Надето/.test(c.text) ? el("span", "", c.text) : null);
  const part = (name, n) => el("span", trend(n), null, `${name} `, el("b", "", percent(n)));
  return el("div", "block other", null, el("h3", "", c.where || `А если вместо «${c.name}»`), part("урон", c.exact.damage), part("живучесть", c.exact.life), c.note ? el("small", "", `Почему не сюда: ${c.note}`) : null);
}
// Руны в пустые гнёзда: что вставить и что выйдет, если вставить их и в надетую.
function runesBlock(r) {
  const f = r.runes, say = (list) => list.map((x) => (x.n > 1 ? `${x.n} × «${x.name}»` : `«${x.name}»`)).join(", ");
  if (r.holes) {
    const free = r.holes === 1 ? "Есть пустое гнездо" : `Пустых гнёзд: ${r.holes}`, m = r.mount, text = (t) => el("div", "block runes", null, el("h3", "", free), el("span", "", t));
    if (m === "wait") return text("Подбираю руну…");
    if (!m) return text("Руну подберу, когда будет точный расчёт");
    if (!m.runes.length) return text("Обычные руны сюда почти ничего не дадут, не спеши");
    const gain = (name, n) => (Math.round(n) ? el("span", trend(n), null, `${name} `, el("b", "", percent(n))) : null);
    const resists = [["огонь", "fire"], ["холод", "cold"], ["молния", "lightning"]].filter(([, k]) => m.e.now.full[k] !== m.e.was.full[k]).map(([name, k]) => el("span", "up", null, `${name} `, el("b", "", `${Math.round(m.e.was.full[k])} → ${Math.round(m.e.now.full[k])}%`)));
    const others = m.rest.map((x) => `${{ "Body Armour": "нагрудник", Helmet: "шлем", Gloves: "перчатки", Boots: "сапоги", "Weapon 1": "лук" }[x.place]}: ${say(x.runes)}`).join("; ");
    return el("div", "block other runes", null, el("h3", "", `Вставь ${say(m.runes)}`), gain("урон", m.e.damage), gain("живучесть", m.e.life), ...resists,
      r.full && el("small", "", `${free}. Вынуть её нельзя, только заменить другой`), others && r.full ? el("small", "", `По тому же расчёту в ${others}`) : null);
  }
  if (!f || !(f.runes.length || f.worn.length)) return null;
  const part = (name, n) => el("span", trend(n), null, `${name} `, el("b", "", percent(n)));
  return el("div", "block other runes", null, el("h3", "", f.runes.length ? `С ${f.cores ? "ядрами душ" : "рунами"}: ${say(f.runes)}` : "Если вставить руны в надетую"), part("урон", f.e.damage), part("живучесть", f.e.life),
    f.e.later && Math.abs(f.e.later.life - f.e.life) >= 1 ? el("span", trend(f.e.later.life), null, "после кампании живучесть ", el("b", "", percent(f.e.later.life))) : null,
    f.worn.length ? el("small", "", `В надетой тоже есть пустые гнёзда, сравниваю её с рунами: ${say(f.worn)}`) : null,
    f.runes.length ? el("small", "", "Вынуть руну нельзя. Новая на её месте уничтожит старую") : null);
}
const RULES = { core: "Сюда входят только ядра душ, руны не вставить", odd: "У гнёзд этой вещи особые правила, вставки для неё я не считаю", rune: "" };
// Свойства глазами покупателя. Остаток называем числом: за него почти не доплачивают или спрос неизвестен.
function sellStats(m, full) {
  const all = m.stats || [], list = all.filter((s) => s.grade), rest = all.length - list.length;
  return [list.length ? el("ul", "sell", null, el("h3", "", "Свойства для продажи"), ...(full ? list : list.slice(0, 6)).map((s) => el("li", s.grade, null, icon(statIcon(s.ref)), el("span", "", s.text, full && s.step ? el("small", "", s.step) : null), el("b", "", s.mark)))) : null,
    rest ? el("small", "", `${list.length ? "Ещё свойств" : "Свойств"} без большого спроса: ${rest}`) : null].filter(Boolean);
}
// Рынок отдельно от совета «для тебя»: вещь может не подойти тебе и стоить дорого. Коротко это слово, цена, предупреждение и кому нужна, остальное по F7.
function marketBlock(r, full, said) {
  const m = r.market;
  if (!m) return null;
  // Коротко: сколько просят, сколько стоит обычно и не продать ли игрокам.
  if (!full) {
    const line = (tone, name, text) => el("div", `sum ${tone}`, null, el("span", "", name), el("b", "", text)), usual = m.price && (m.price.about || m.price.text.replace(/^примерно /, "около "));
    // Цена и причина уже стоят крупно выше, здесь остаётся, кому вещь нужна и что в ней ценят.
    if (r.foreign || said?.sale) {
      const who = m.builds.length ? el("small", "", null, "Ищут: ", el("b", "", m.builds[0])) : null, warn = m.warn && !r.sold ? el("div", "alarm", null, icon("lock"), el("b", "", m.warn)) : null, stats = sellStats(m, false);
      return who || warn || stats.length ? el("div", `block market brief ${m.tone}`, null, warn, who, ...stats) : null;
    }
    return el("div", `block market brief ${m.tone}`, null, m.ask ? el("b", "", upper(m.ask.text)) : null,
      line("", m.price ? "Обычно" : "Для рынка", usual || m.label), m.brief && !m.price && m.why ? el("small", "", upper(m.why)) : null, m.warn && !m.ask ? el("div", "alarm", null, icon("lock"), el("b", "", m.warn)) : null);
  }
  const list = (items) => items.filter(Boolean).map((t) => el("small", "", upper(t)));
  const top = el("div", "sum", null, el("span", "", "Для рынка"), el("b", "", m.label));
  const price = m.price ? el("div", "price", null, el("strong", "", upper(m.price.text)), ...(full ? list([m.price.sub]) : [])) : null;
  const good = m.stats?.length ? [] : m.good.slice(0, 6).map((g) => el("li", "", null, icon("other"), el("span", "", g.text), g.mark ? el("small", "", g.mark) : null));
  // Без цены и без предупреждения нужна хоть одна причина, иначе слово повисает в воздухе.
  const show = full || (!m.price && !m.warn);
  return el("div", `block market ${m.tone}`, null, top, price, m.warn ? el("div", "alarm", null, icon("lock"), el("b", "", m.warn)) : null,
    ...list([show && m.why]), full && good.length ? el("ul", "", null, ...good) : null, ...(full ? sellStats(m, true) : []),
    (full || m.keep) && m.builds.length ? el("small", "", null, "Ищут: ", el("b", "", m.builds.slice(0, full ? 3 : 1).join(", "))) : null,
    ...list([(full || m.price) && m.note, full && m.craft, full && m.more, full && m.source && `Источник: ${m.source}, лига ${m.league}`]));
}
const nextBlock = (x) => el("div", "block hope", null, el("b", "good", "Следующее улучшение"), el("span", "", x.next.text));
// У путевого камня в коротком виде остаётся то, чего стоит бояться.
const danger = (stats) => { const bad = stats.filter((s) => ["trash", "mid"].includes(s.grade) || s.label === "Не распознал"); return bad.length ? bad : stats; };
function keys(r, full) {
  const key = (k, text) => (k ? el("span", "key", null, el("kbd", "", k), text) : null), idle = r.worn || r.error || r.moving;
  return el("div", "keys", null, key(r.mine || idle || r.loot || r.sold ? "" : r.wearKey, r.slot === "jewel" ? "он вставлен" : "она на мне"), idle || r.mine || r.loot || r.draft?.inIt || !r.slot || r.meters || r.slot === "jewel" ? null : key(r.haveKey, "в набор"), idle ? null : key(r.viewKey, full ? "короче" : "подробнее"));
}
function drawCard(card, r) {
  setTalk(r.plain);
  const layout = el("div", "cols"), a = el("div", "col"), b = el("div", "col");
  card.replaceChildren(layout);
  layout.append(a, b);
  if (r.moving) layout.before(el("div", "drag", "Тащи меня мышью, потом нажми «Готово» в окне"));
  // Ответ поверх сайта торговли: одна вещь, цена, продавец.
  if (r.site) {
    const s = pageAnswer(r.site, r.exact);
    a.append(verdictBox(s.best?.slot || "other", { label: s.title, tone: s.tone, why: "" }), el("div", "block site", null, ...pageLines(s)));
    return;
  }
  if (r.error) { a.append(el("div", "error", r.error), ...[marketBlock(r, false)].filter(Boolean)); return; }
  const full = !!r.full && !r.worn, c = !r.worn && !r.mine && !r.draft?.inIt && r.compare;
  const add = (to, ...list) => to.append(...list.filter(Boolean));
  const said = answer(r, c);
  add(a, head(r), verdictBox(r.icon || r.slot, said));
  if (!r.worn) add(a, forgeBlock(r.forged, full));
  // На надетой вещи рынок мешал бы: его открывает F7.
  if (r.market && (!r.mine || full)) add(a, marketBlock(r, full, said));
  if (c?.exact) add(a, hero(c.exact, false, c.again && c.exact.damage > 0 ? "Урон по расчёту" : undefined), againBlock(c, full));
  if (r.meters) add(a, meterBlock(r.meters));
  if (r.ask) add(a, el("div", "block need", null, el("span", "warn", `Она слабее твоей. Если уже на тебе, нажми ${r.wearKey} ещё раз`)));
  if (r.slip) add(a, el("div", "block need", null, el("span", "warn", `Надето по ошибке? Нажми ${r.wearKey}, верну «${r.slip.name}»`)));
  else if (r.worn === "new") add(a, el("div", "block", r.left && r.instead && !r.both ? `Снял «${r.left}»? Нажми ${r.wearKey} и на «${r.instead}»` : "Отменить можно в окне «Мой персонаж»"));
  if (r.need && !r.worn && !r.draft && r.advice?.why !== r.need.toLowerCase()) add(a, el("div", "block need", null, icon("lock"), el("span", "warn", r.need)));
  if (c) add(a, compareBlock(c, full, said.why), c.other && full && otherBlock(c.other));
  if (r.checks?.length) add(a, el("div", "block facts", null, el("b", "", "Перед входом проверь"), ...r.checks.map((t) => el("div", "", `☐ ${t}`))));
  // Руны к новой вещи нужны коротко, только когда они решают: тогда они уже в причине.
  if (!r.worn && (full || r.holes)) add(a, runesBlock(r));
  if (full && !r.worn && RULES[r.rule]) add(a, el("div", "block", RULES[r.rule]));
  // У валюты и карт пояснение предупреждает: сфера дорогая, свойство случайное, монстры сильнее тебя. Его не прячем.
  if (r.facts?.length && (full || r.loot)) add(a, factList(r));
  if (r.strip) add(b, statStrip(r.stats));
  // Подсказку читают на бегу: одно свойство, одна строка. Что делать перед входом, сказано отдельно, поэтому «Учти» ждёт F7.
  else if (r.lined && !full) add(b, ...statLines(r.checks?.length ? danger(r.stats).filter((s) => s.grade !== "mid") : r.wide ? danger(r.stats) : r.stats));
  else if ((full && !r.meters) || r.loot) add(b, ...statList(r.loot && !full ? danger(r.stats) : r.stats, !r.mine));
  // В коротком виде статы видны там, где сравнивать не с чем: у надетой, у флакона и без точного расчёта.
  else if (!r.worn && !c?.exact) add(b, ...statLines(r.stats));
  const notes = full ? [r.dps, ...(r.notes || [])].filter(Boolean) : [];
  if (notes.length) add(b, el("div", "junk", null, ...notes.map((n) => el("div", "", n))));
  if (r.next && !r.worn && (r.mine || full)) add(b, nextBlock(r));
  if (r.potential && !r.worn && (full || r.mine)) add(b, el("div", "block hope", null, el("b", r.potential.tone, r.potential.label), el("span", "", upper(r.potential.why))));
  const g = r.guide, sure = !full || r.worn || r.waiting || !r.sure ? null : sureLine(r.sure);
  layout.after(el("div", "foot", null, sure, keys(r, full),
    full && g?.borrowed && !r.loot && !r.meters ? el("div", "warn", BORROWED) : null, r.fresh?.old && !r.loot ? el("div", "warn", r.fresh.text) : null));
}
