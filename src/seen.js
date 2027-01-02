"use strict";
// Вещи, на которых игрок нажал клавишу: какую надеть, какую оставить, какая не нужна.
const { judge, sameItem, kept } = require("./judge");
const { takeMod } = require("./item");

const { hitsGain } = require("./aims");
const { weighBoth, gain, PLACES } = require("./exact");
const { isWeapon, placesFor, groupOf, handsFull, frees } = require("./places");
const { isFlask, adviseFlask, PLACES: FLASK_PLACES } = require("./flasks");
const { goalOf, owed, saves, keepOld } = require("./goals");
const { applyJewel, adviseJewel } = require("./jewel");

const { owned, lost, trim, where, clean: cleanHave } = require("./stock");
// С этими советами вещь пора примерить.
const GO = new Set(["Надень", "Надень с оговоркой", "Вероятно лучше", "Вставь", "Вероятно поможет"]);
const { bar, levelOf, quickLevel, againLost, unseen, contest, comfort, holes, risky, seal, WORDS, TONE } = require("./advice");

// Похожа на ту же редкую вещь: имя, основа и уровень предмета те же, и хотя бы треть свойств общая. Имена складываются случайно
// и повторяются, поэтому сходства мало: без чисел это только повод спросить игрока.
const own = (x) => new Map(x.mods.filter((m) => m.ref && !m.rune).map((m) => [m.ref, JSON.stringify(m.values?.length ? m.values : m.value)]));
const level = (a, b) => !a.props?.ilvl || !b.props?.ilvl || a.props.ilvl === b.props.ilvl; // уровень предмета не меняет ни одна сфера
// Ровно та же вещь. Сверяем и края разброса: «от 3 до 10» и «от 4 до 9» в среднем одинаковы.
function copy(a, b) {
  if (!level(a, b) || !sameItem(a, b)) return false;
  const y = new Map(b.mods.map((m) => [m.ref, m.values]));
  return a.name !== b.name || a.mods.every((m) => !m.values?.length || !y.get(m.ref)?.length || a.mods.filter((x) => x.ref === m.ref).length > 1 || JSON.stringify(m.values) === JSON.stringify(y.get(m.ref)));
}
function alike(a, b) {
  if (a.rarity !== "rare" || b.rarity !== "rare") return false;
  if (a.slot !== b.slot || a.name !== b.name || a.base !== b.base || !level(a, b)) return false;
  const x = own(a), y = own(b), least = Math.min(x.size, y.size);
  return least < 2 || [...x.keys()].filter((ref) => y.has(ref)).length >= least / 3;
}
// Та же вещь после перековки или с новой руной. Сферы меняют одно свойство, остальные числа остаются точно прежними.
// Разошлись числа сразу у двух свойств, значит перед нами другая вещь: её запись не заменяет первую.
// Сфера, которая меняет все числа разом, от другой вещи не отличима. Тогда храним обе и даём объединить их в «Истории».
function again(a, b) {
  if (copy(a, b) || (level(a, b) && sameBody(a, b))) return true;
  if (!alike(a, b)) return false;
  const x = own(a), y = own(b), both = [...x.keys()].filter((ref) => y.has(ref)), exact = both.filter((ref) => x.get(ref) === y.get(ref)).length;
  return both.length - exact <= 1 && exact >= 1 && exact >= Math.min(x.size, y.size) / 3;
}
// Похожа, но чисел разошлось больше, чем меняет одна сфера. На надетом месте это почти наверняка та же вещь после перековки.
const reforged = (a, b) => alike(a, b) && !again(a, b);
// Прежняя запись, которую новая, возможно, заменяет: { номер новой: номер прежней }.
function twins(seen) {
  const out = {};
  seen.forEach((s, i) => { const t = seen.slice(0, i).findLast((o) => alike(o.item, s.item)); if (t) out[s.id] = t.id; });
  return out;
}

// Номер записи не повторяется никогда, даже после «Забыть» и перезапуска: по номерам хранятся посчитанные комплекты и улучшения.
let lastId = 0;
// Увидел ту же вещь ещё раз: номер записи и отметка «есть у меня» остаются. Проданную или выброшенную снова видно в игре: наличие опять не известно.
// worn: какие записи лежат на персонаже, их предел истории не трогает. have: отметка для вещи, которая ещё не твоя (с торговли).
// ask: цена торговца в игре. Такая вещь живёт в своём пределе и находки не вытесняет. Кого раньше видели без цены, тот нашёлся у самого игрока
// и выставлен им же: он остаётся находкой. found ставим с этой версии, про прежние записи этого не знаем.
function remember(seen, item, time = Date.now(), worn, have = "", ask = null) {
  const same = seen.filter((s) => copy(s.item, item)), near = same.length ? null : seen.findLast((s) => again(s.item, item)), old = near ? [near] : same;
  const mark = old.find(owned), before = mark || old.at(-1), found = old.some((s) => s.found) || (!have && !ask), stall = !!ask && !have && !mark && !found;
  if (!before) lastId = Math.max(Date.now(), lastId + 1, ...seen.map((s) => s.id + 1));
  return trim([...seen.filter((s) => !old.includes(s)), { id: before ? before.id : lastId, time, item, ...(mark ? { have: mark.have, haveAt: mark.haveAt, ...(mark.haveBy ? { haveBy: mark.haveBy } : {}) } : have ? { have, haveAt: time } : stall ? { have: "shop", haveAt: time, stall } : {}), ...(ask ? { ask: { ...ask, at: time } } : {}), ...(found ? { found } : {}) }], worn);
}
// Игрок сказал, что это одна вещь после перековки: прежняя запись уходит, её отметка переходит к новой.
function merge(seen, id, from) {
  const s = seen.find((x) => x.id === id), o = seen.find((x) => x.id === from);
  if (!s || !o || s === o) return seen;
  const take = !s.have && owned(o) ? { have: o.have, haveAt: o.haveAt, ...(o.haveBy ? { haveBy: o.haveBy } : {}) } : {};
  return seen.filter((x) => x !== o).map((x) => (x === s ? { ...s, ...take } : x));
}

function clean(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.filter((s) => s && Number.isInteger(s.id) && s.item && typeof s.item.slot === "string" && typeof s.item.name === "string"
    && Array.isArray(s.item.mods) && Array.isArray(s.item.unknown) && s.item.props && s.item.requires).map(cleanHave).map((s) => (s.item.v ? s : { ...s, item: rejoin(s.item) })).map((s) => (s.item.slot === "jewel" && s.item.unknown.length ? { ...s, item: relearn(s.item) } : s));
}
// Свойство самоцвета, которого прежняя версия не знала, теперь узнаём: нажимать на него ещё раз не нужно.
function relearn(item) {
  const found = item.unknown.map((text) => ({ text, hit: takeMod([text], 0).hit }));
  return { ...item, mods: [...item.mods, ...found.filter((x) => x.hit).map((x) => x.hit)], unknown: found.filter((x) => !x.hit).map((x) => x.text) };
}
// Старые версии разрывали свойство в несколько строк: начало уходило в нераспознанное. Склеиваем обратно.
function rejoin(item) {
  const mods = [...item.mods], unknown = [...item.unknown];
  for (let u = 0; u < unknown.length; u++) for (let n = Math.min(3, unknown.length - u); n > 0; n--) {
    const head = unknown.slice(u, u + n);
    for (let i = 0; i < mods.length; i++) {
      const { hit, used } = takeMod([...head, ...mods.slice(i, i + 4 - n).map((m) => String(m.text))], 0);
      if (!hit || used <= n) continue;
      mods.splice(i, used - n, hit);
      unknown.splice(u, n);
      return rejoin({ ...item, mods, unknown });
    }
  }
  return { ...item, mods, unknown };
}

const signed = (n) => `${n > 0 ? "+" : "−"}${Math.abs(Math.round(n))}%`;
// Живучесть это много мелких ударов. Если один большой удар она переживёт заметно иначе, говорим и о нём: иначе «надень, живучесть −4%» звучит нелепо.
const blow = (e) => { const h = e.was?.hits && e.now?.hits ? hitsGain(e) : null; return h != null && Math.abs(h) >= 1 && Math.abs(h - e.life) >= 3 ? `сильный удар ${signed(h)}` : ""; };
const say = (e) => [Math.abs(e.damage) >= 1 && `урон ${signed(e.damage)}`, Math.abs(e.life) >= 1 && `живучесть ${signed(e.life)}`, blow(e), Math.abs(e.speed || 0) >= 2 && `скорость бега ${signed(e.speed)}`].filter(Boolean).join(", ");

// Ставит рядом со сравнением точные числа. Выгоднее то место, где замена даёт больше.
// known: надетое, что о нём известно и как оно названо в игре.
function applyExact(r, exact, item, profile, known) {
  const { focus, min } = profile;
  if (item.slot === "jewel") return applyJewel(r, exact, item, focus, known);
  const shown = [r.compare, r.compare?.other, ...(exact?.error ? [] : openPlaces(item, known))].filter(Boolean);
  if (!shown.length || !exact?.places?.length || exact.error) return { ...r, sure: levelOf(item, exact) };
  const views = shown.map((old) => {
    const v = { ...old, again: againLost(known.game(old.place), item, exact), more: againLost(item, known.game(old.place), exact), owed: owed(goalOf(profile), item, known.game(old.place)) };
    const e = exact.places.find((p) => p.place === v.place);
    // Сопротивления движок знает точнее: с деревом, пределом и всем надетым.
    const resists = e?.was?.fire == null ? v.resists : ["fire", "cold", "lightning", "chaos"].map((key) => ({ key, from: e.was[key], to: e.now[key] })).filter((x) => x.from !== x.to);
    const { kind, split } = e ? weighBoth(e, focus, min) : {};
    return e && { ...v, sure: levelOf(item, exact, v.place, known.game(v.place)), resists, other: undefined, unsure: undefined, exact: e, kind, split, ...holes(e), extra: comfort(v, e), contest: kind === "better" || (split && kind === "trade") ? contest(v, e, profile) : "", verdict: EXACT_VERDICT[kind] };
  });
  if (!views.length || views.some((v) => !v)) return { ...r, sure: quickLevel() };
  views.sort((a, b) => EXACT_ORDER.indexOf(a.kind) - EXACT_ORDER.indexOf(b.kind) || !!a.contest - !!b.contest || gain(b.exact, focus) - gain(a.exact, focus));
  const [v, other = null] = views, loses = ["worse", "breaks"].includes(v.kind);
  // Непонятое на снимаемой вещи делает замену только хуже, поэтому вывод «хуже» оно не ослабляет.
  const blind = { level: "medium", text: "надетую вещь я не разобрал, какие её свойства пропадут, не знаю" };
  for (const x of views) if (x.unread && x.sure.level === "high") x.sure = blind;
  // Второе место бывает выгоднее по числам, но не даром: говорим, почему выбрано не оно.
  if (other && gain(other.exact, focus) > gain(v.exact, focus) + 0.5) other.note = other.contest || (other.kind === "trade" ? "там выигрываешь одно, а теряешь другое" : other.kind === "breaks" ? `не хватит ${other.exact.broken.join(" и ")}` : "");
  const sure = v.unread && levelOf(item, exact).level !== "low" ? blind : levelOf(item, exact, loses ? null : v.place, known.game(v.place));
  return { ...r, stats: unseen(r.stats, item, exact.missed, exact.idle), sure, compare: { ...v, other } };
}
// Места, где сравнивать не с чем: свободные и те, где лежит вещь, которую не удалось разобрать.
function openPlaces(item, { worn, full }) {
  if (!full) return [];
  return (isWeapon(item.slot) ? placesFor(item.slot, worn) : PLACES[item.slot] || []).filter((p) => !worn.some((w) => w.place === p)).map((place) => {
    const unread = !!full.unread?.includes(place);
    return { place, name: "", unread, free: !unread, where: unread ? "Вместо надетой вещи, которую я не разобрал" : item.slot === "ring" ? "Место под второе кольцо свободно" : "Это место свободно", resists: [], comfort: [], special: [], lost: [] };
  });
}
const EXACT_VERDICT = { better: "better", same: "same", worse: "worse", trade: "same", breaks: "worse" };
const EXACT_ORDER = ["better", "trade", "same", "worse", "breaks"];

// Про вещь, которую ты только смотрел, не говорим так, будто она у тебя лежит.
const ahead = (x) => `${owned(x) ? "" : "среди просмотренных "}есть лучше: ${x.item.name}${x.have === "shop" ? `, она ${where(x)}` : ""}`;
const digit = (n) => String(Math.round(n * 10) / 10).replace(".", ",");
function adviseExact(x, best, profile) {
  const { kind, split, contest: doubt, falls, lift, free, again, more, exact: e } = x.r.compare, word = WORDS[x.r.sure.level];
  const behind = best && best !== x ? ahead(best) : "";
  if (kind === "breaks") return ["Не надевай", `не хватит ${e.broken.join(" и ")} для остального`];
  // Обратный случай: повторный выстрел нового лука движок тоже не посчитал, поэтому худшим его не называем.
  const loss = -Math.min(e.damage || 0, e.hit ?? 0);
  if (["worse", "trade"].includes(kind) && more > 0 && loss > 0 && (1 - loss / 100) * (1 + more / 100) > 1 && e.life > -1) return ["Спорная замена", `расчёт не учёл повтор умения от новой вещи, его шанс выше на ${more}%. Точный урон неизвестен, сразу не выбрасывай`];
  // Лишний снаряд почти не меняет урон по одной цели, а толпу чистит быстрее: больше своей доли он не даёт, но и молчать о нём нельзя.
  const { arrows: had } = e.was || {}, { arrows: has } = e.now || {}, wider = had > 0 && has > had ? (has / had - 1) * 100 : 0;
  // Пропадает повторный выстрел надетого лука: его в числах нет, и стрелы эту потерю не перекрывают.
  const gone = again > 0 ? `пропадёт повтор умения (шанс ${again}%), в расчёте его нет` : "";
  const pierce = (x.r.compare.extra || []).some((c) => c.id === "pierce" && c.drop > 0.5);
  if (["worse", "trade"].includes(kind) && !gone && loss > 0 && (1 - loss / 100) * (1 + wider / 100) > 1 && e.life > -1) return ["Спорная замена", `по одной цели ${say(e) || "урон чуть ниже"}, зато снарядов ${digit(had)} → ${digit(has)}${pierce ? ". Но пропадёт пробивание, поэтому в толпе может стать и хуже" : `. В толпе это до +${Math.round(wider)}% попаданий, в урон они не входят`}`];
  // Умение с этим оружием не применить: проценты тут только путают.
  if (e.damage <= -99) return [word.worse, "с этим оружием твоё главное умение не работает"];
  if (kind === "worse") return [word.worse, [say(e), loss < again && gone].filter(Boolean).join(", ")];
  // Урон и живучесть те же, а сопротивления могли измениться сильно.
  if (kind === "same" && falls.length) return [word.worse, `урон и живучесть почти те же, но станет ниже: ${falls.join(", ")}`];
  if (kind === "same" && gone) return [word.worse, `урон и живучесть почти те же, но ${gone}`];
  if (kind === "same") return behind ? ["Не нужна", behind] : ["Норм", split || (lift ? `урон и живучесть почти те же, зато ${lift}` : free ? "место свободно, но почти ничего не даёт" : "примерно как надетая")];
  if (x.r.need) return behind ? ["Не нужна", behind] : ["Придержи", x.r.need.toLowerCase()];
  // Выживать станет заметно труднее: это уже не дело вкуса.
  if (risky(x.r.compare, profile)) return ["Рискованно", [say(e), ...falls].join(", ")];
  if (kind === "trade") return ["Спорная замена", doubt || [split || say(e), gone].filter(Boolean).join(", ")];
  if (doubt) return ["Спорная замена", doubt];
  return behind ? ["Норм", `лучше надетой, но ${behind}`] : [word.better, say(e) || (free ? "место свободно" : "лучше надетой")];
}

// Без расчёта урона: советуем осторожно, по статам.
function advise(x, best, full, worn) {
  const open = openPlaces(x.item, { worn, full }), free = open.some((v) => v.free);
  const { r } = x, verdict = free ? null : r.compare?.verdict, word = WORDS.low;
  const behind = best && best !== x && best.value >= x.value ? ahead(best) : "";
  if (open.some((v) => v.unread)) return ["Недостаточно данных", "надетую вещь я не разобрал, сравнить не с чем"];
  if (r.compare?.unsure) return ["Недостаточно данных", r.compare.unsure];
  if (r.blind) return ["Недостаточно данных", "без Path of Building не знаю, что полезно твоему персонажу"];
  if (r.score == null) return ["Недостаточно данных", "уникальную вещь по статам не сравнить"];
  if (verdict === "worse") return [word.worse, "по статам хуже надетой"];
  if (verdict === "same") return behind ? ["Не нужна", behind] : ["Норм", "по статам как надетая"];
  if (r.need) return behind ? ["Не нужна", behind] : ["Придержи", r.need.toLowerCase()];
  if (verdict === "better") return behind ? ["Норм", `лучше надетой, но ${behind}`] : [word.better, "по статам лучше надетой"];
  if (behind) return ["Не нужна", behind];
  // Расчёта ещё нет, поэтому даже про свободное место говорим осторожно.
  if (free) return [word.better, "место свободно, урон и живучесть ещё не посчитаны"];
  return r.grade === "trash" ? ["Не нужна", "слабая для твоего билда"] : [word.better, "лучшая из просмотренных"];
}

// Внутри слота порядок такой: лучше надетой, под вопросом, как надетая, хуже.
const ORDER = { better: 0, same: 2, worse: 3 };

// Вещь, которая тебе не нужна, может быть лучше той, что лежит в другом твоём билде. Тогда её не выбрасываем.
const SPARE = new Set(["Не нужна", "Не нужен", "Скорее не нужен", "Норм", "Похоже, хуже", "Вероятно хуже", "Хуже надетой", "Не надевай", "Рискованно", "Не вставляй"]);
// Опасность для самого персонажа при этом не прячем.
const DANGER = { "Не надевай": "Сейчас не надевай", "Рискованно": "Сейчас рискованно", "Не вставляй": "Сейчас не вставляй" };
function keepFor(advice, why, others) {
  const fit = SPARE.has(advice) && others.find((o) => o.kind === "better" && !o.free);
  return fit ? ["На потом", `${DANGER[advice] ? `${DANGER[advice]}: ${why}. В запас: ` : ""}${fit.sure ? "" : "похоже, "}пригодится билду «${fit.name}»: ${say({ damage: fit.damage || 0, life: fit.life || 0 }) || "там она лучше"}`] : null;
}

// Гнёзда пусты у новой вещи или у надетой: руны могут перевернуть совет. Слово по-прежнему одно, а причину называем.
const LOSES = new Set(["Норм", "Хуже надетой", "Вероятно хуже", "Похоже, хуже"]);
function withRunes(advice, why, f, view, profile) {
  const kind = weighBoth(f.e, profile.focus, profile.min).kind, v = { ...view, exact: f.e };
  if (LOSES.has(advice) && !/есть лучше/.test(why) && kind === "better" && f.runes.length && !contest(v, f.e, profile) && !risky(v, profile)) return ["Придержи", `с рунами станет лучше надетой: ${say(f.e)}`];
  if (GO.has(advice) && f.worn.length && ["worse", "breaks"].includes(kind)) return ["Спорная замена", `сейчас лучше, но если вставить руны и в надетую, выиграет она: ${say(f.e)}`];
  return [advice, why];
}

// full: известно всё надетое. unread: места, где вещь есть, но разобрать её не вышло. Без билда пустой слот значит только «ещё не отмечено».
// exactOf: точный расчёт вещи, если он уже готов. othersOf: что она даст другим билдам игрока.
// fitOf: та же вещь с рунами в пустых гнёздах, если это уже посчитано.
function rank(seen, profile, worn, full = false, exactOf = () => null, othersOf = () => [], fitOf = () => null) {
  const slots = new Map();
  // Надетая вещь под тем именем и с тем текстом, что в игре, если её там уже видели.
  const known = { worn, full, game: (place) => { const w = worn.find((x) => x.place === place); return w && (seen.find((s) => sameItem(s.item, w))?.item || w); } };
  for (const s of seen) {
    const { id, item, time } = s;
    if (lost(s)) continue;
    // Надетая вещь со вставленной руной сама себе не замена.
    if (worn.some((w) => sameItem(w, item) || sameBody(w, item))) continue;
    const r = isFlask(item.slot) ? judge(item, profile, worn) : applyExact(judge(item, profile, worn), exactOf(item), item, profile, known);
    if (r.error) continue;
    const x = { id, time, item, have: s.have, ask: s.ask, stall: s.stall, r, value: r.dpsValue || r.score || 0 };
    const group = groupOf(item.slot, worn);
    slots.set(group, [...(slots.get(group) || []), x]);
  }
  return [...slots.values()].flatMap((list) => {
    if (isFlask(list[0].item.slot)) return rankFlasks(list, known, profile);
    list.sort((a, b) => b.value - a.value || a.id - b.id);
    // Вещь с торговли ещё не куплена: своей она совет не портит. Между собой такие вещи сравниваем со всеми.
    const mine = list.filter((x) => x.have !== "shop"), pick = (from) => {
      const best = from.find((x) => x.r.score != null && !x.r.need);
      // Точно посчитанные сравниваем только между собой: баллы и проценты урона не складываются.
      const sure = from.filter((x) => x.r.compare?.exact);
      const good = sure.filter((x) => !x.r.need && x.r.compare.kind === "better" && !x.r.compare.contest && !risky(x.r.compare, profile)), firm = good.filter((x) => x.r.sure.level !== "low");
      const bestSure = (firm.length ? firm : good).sort((a, b) => gain(b.r.compare.exact, profile.focus) - gain(a.r.compare.exact, profile.focus))[0];
      return { from, best, bestSure };
    }, ofAll = pick(list), ofMine = mine.length === list.length ? ofAll : pick(mine);
    return list.map((x) => {
      const { from, best, bestSure } = x.have === "shop" ? ofAll : ofMine;
      const nohand = full && isWeapon(x.item.slot) ? handsFull(x.item.slot, worn) : "", off = full && !nohand && isWeapon(x.item.slot) && x.r.compare?.place === "Weapon 1" ? frees(x.item.slot, worn) : null;
      if (nohand) x.r = { ...x.r, sure: { level: "high", text: "в руки её сейчас не взять" } };
      let [advice, why] = nohand ? ["Не нужна", nohand] : x.item.slot === "jewel" ? adviseJewel(x, from, profile) : x.r.compare?.exact ? adviseExact(x, bestSure, profile) : advise(x, bestSure || best, full, worn);
      const last = seal([advice, why], { view: x.r.compare, old: known.game(x.r.compare?.place), sure: x.r.sure, profile });
      [advice, why] = last.advice;
      if (off && advice !== "Не надевай") why = `${why}. «${off.name}» из второй руки придётся снять${x.r.compare.exact ? ", это уже учтено" : ""}`;
      const fit = fitOf(x.item), runes = fit && fit.place === x.r.compare?.place ? fit : null;
      if (runes) [advice, why] = withRunes(advice, why, runes, x.r.compare, profile);
      const others = othersOf(x.item);
      [advice, why] = keepFor(advice, why, others) || [advice, why];
      // Запас для будущего билда: нужное ему свойство есть на этой вещи, а на надетой нет.
      const spare = saves(goalOf(profile), x.item);
      if (spare && SPARE.has(advice) && !worn.some((w) => w.slot === x.item.slot && saves(goalOf(profile), w))) [advice, why] = ["На потом", `не продавай: ${spare}`];
      else if (x.r.compare?.owed?.length) why = keepOld(advice, why, goalOf(profile), known.game(x.r.compare.place));
      why = why.replace("F5", profile.wearKey || "F5");
      const order = ["Спорная замена", "Недостаточно данных"].includes(advice) ? 1 : ORDER[x.r.compare?.verdict] ?? 0;
      return { ...x.r, sure: last.sure, others, runes, id: x.id, time: x.time, have: x.have, price: x.ask || null, stall: !!x.stall, advice: { label: advice, why, tone: TONE[advice], go: GO.has(advice) && !bar(x.r.compare?.exact).hard }, order };
    }).sort((a, b) => a.order - b.order);
  });
}

// Флаконы движок в урон не считает, у них свои правила, а последняя проверка та же.
function rankFlasks(list, known, profile) {
  const { worn, full } = known;
  return list.map(({ id, time, item, have, r }) => {
    // Сколько оберегов можно носить, знает движок. Без него про пустое место под оберег молчим.
    const places = FLASK_PLACES[item.slot].slice(0, item.slot === "charm" ? full?.charms || 0 : undefined);
    const free = full && places.find((p) => !worn.some((w) => w.place === p) && !full.unread?.includes(p));
    if (free) r = { ...r, compare: { place: free, free: true, where: "Это место свободно", rows: [], special: [], resists: [], verdict: "better" } };
    const first = adviseFlask(item, r), { advice: [label, why], sure } = seal(first.advice, { view: r.compare, old: known.game(r.compare?.place), sure: first.sure, profile });
    const order = { better: 0, worse: 3 }[r.compare?.verdict] ?? 1;
    return { ...r, id, time, have, sure, advice: { label, why: why.replace("F5", profile.wearKey || "F5"), tone: TONE[label], go: GO.has(label) && !bar(r.compare?.exact).hard }, order };
  }).sort((a, b) => a.order - b.order || b.id - a.id);
}

// Та же вещь, только руны в ней другие: игрок вставил их уже после отметки.
const unruned = kept((mods) => mods.filter((m) => !m.rune)), bare = (x) => ({ ...x, mods: unruned(x.mods) });
// Уровень предмета и основу сверяем у двух записей из игры. У вещи из файла Path of Building основа английская, а уровень бывает не тот.
const RU = /[а-я]/i, sameKind = (a, b) => !a.base || !b.base || RU.test(a.base) !== RU.test(b.base) || (a.base === b.base && level(a, b));
const sameBody = (a, b) => a.slot === b.slot && sameKind(a, b) && (unruned(a.mods).length < a.mods.length || unruned(b.mods).length < b.mods.length) && sameItem(bare(a), bare(b));

// Точно та же вещь: редкая, имя, основа и уровень предмета те же, три свойства совпали до числа, а разошлось не больше одного.
// Обе записи должны быть из игры: имя из файла английское, уровня предмета в нём может не быть.
function surely(a, b) {
  if (a.rarity !== "rare" || b.rarity !== "rare" || a.slot === "jewel" || a.slot !== b.slot || !a.props?.ilvl || a.props.ilvl !== b.props?.ilvl || a.name !== b.name || a.base !== b.base) return false;
  const x = own(a), y = own(b), both = [...x.keys()].filter((ref) => y.has(ref)), exact = both.filter((ref) => x.get(ref) === y.get(ref)).length;
  return exact >= 3 && both.length - exact + x.size - both.length <= 1;
}
// Что в той же вещи стало другим: "runes", "mods", "holes" (гнёзда, качество) или ничего. Непрочитанные гнёзда переменой не считаем.
function altered(old, now) {
  const list = (x, rune) => JSON.stringify(x.mods.filter((m) => !!m.rune === rune).map((m) => [m.ref, m.values?.length ? m.values : m.value]).sort());
  if (list(old, true) !== list(now, true)) return "runes";
  const props = (x) => JSON.stringify(Object.entries(x.props).sort());
  return list(old, false) !== list(now, false) ? "mods" : (!now.socketsUnread && old.sockets !== now.sockets) || props(old) !== props(now) ? "holes" : "";
}

module.exports = { blow, copy, again, alike, surely, altered, reforged, twins, merge, GO, LOSES, sameBody, remember, clean, rank };
