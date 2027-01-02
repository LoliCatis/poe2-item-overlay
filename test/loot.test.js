"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { readLoot, judgeLoot } = require("../src/loot");
const { parseItem } = require("../src/item");
const { DEFAULT_PROFILE } = require("../src/build");

const profile = { hotkey: "F4", ...DEFAULT_PROFILE };
const now = (more = {}) => ({ resists: { fire: 75, cold: 30, lightning: 76, chaos: 10 }, level: 66, worn: [], profile, gems: null, ...more });
const ask = (text, more) => judgeLoot(readLoot(text), now(more));
const map = (mods, tier = 1, rest = "") => `Класс предмета: Путевые камни\nРедкость: Редкий\nТёмный путь\nПутевой камень (Ур. ${tier})\n--------\nУровень предмета: 70\n--------\n${mods.join("\n")}\n--------\n${rest}Можно использовать в картографе.`;
const coin = (name, kind = "Валюта") => `Класс предмета: ${kind}\nРедкость: Валюта\n${name}\n--------\nРазмер стопки: 3/20\n--------\nОписание`;

const strong = { ...parseItem("Item Class: Rings\nRarity: Rare\nDoom Loop\nGold Ring\n--------\nItem Level: 70\n--------\n+110 to maximum Life\n+40% to Cold Resistance"), name: "Doom Loop", affixes: { prefix: 2, suffix: 2 } };

test("обычная вещь подсказкой не становится", () => {
  assert.equal(readLoot("Item Class: Rings\nRarity: Rare\nDoom Loop\nGold Ring\n--------\nItem Level: 70\n--------\n+40 to maximum Life"), null);
  for (const f of ["bow-ru.txt", "ring-ru.txt"]) assert.equal(readLoot(require("fs").readFileSync(`${__dirname}/${f}`, "utf8")), null);
});
test("путевой камень: судим по сопротивлениям персонажа, опасное сверху", () => {
  const r = ask(map(["Монстры наносят 20% от их урона в виде дополнительного урона от огня", "Монстры наносят 25(20-29)% от их урона в виде дополнительного урона от холода", "на 12% больше размера групп монстров"]));
  assert.deepEqual(r.stats.map((s) => [s.ref, s.grade]), [["MonsterDamageAsCold", "trash"], ["MonsterDamageAsFire", "good"]]);
  assert.equal(r.advice.tone, "mid");
  assert.match(r.advice.why, /холод у тебя всего 30%/);
  assert.ok(r.loot);
  assert.equal(ask(map(["Урон монстров пробивает 15% сопротивлений стихиям", "Монстры наносят 25% от их урона в виде дополнительного урона от холода"])).advice.label, "Не иди");
});
test("путевой камень: непонятое, неопознанное и слишком высокий уровень не выдаём за безопасное", () => {
  assert.equal(ask(map(["Монстры превращают игроков в 3 лягушек"])).advice.label, "Не уверен");
  assert.equal(ask(map([], 3, "Неопознано\n--------\n")).advice.label, "Сначала опознай");
  assert.equal(ask(map(["на 12% больше размера групп монстров"], 1)).advice.label, "Можно идти");
  assert.equal(ask(map(["на 12% больше размера групп монстров"], 10)).advice.tone, "mid");
});
test("путевой камень на английском", () => {
  const r = ask("Item Class: Waystones\nRarity: Rare\nDire Road\nWaystone (Tier 2)\n--------\nItem Level: 70\n--------\n30% increased Monster Damage (explicit)".replace(" (explicit)", ""));
  assert.deepEqual(r.stats.map((s) => s.ref), ["MonsterDamageIncrease"]);
});
test("валюта: говорим, на что из надетого потратить, а опасную на надетое не советуем", () => {
  const worn = strong;
  const free = ask(coin("Сфера возвышения"), { worn: [worn] });
  assert.deepEqual([free.advice.label, free.advice.why], ["Есть куда потратить", "например, «Doom Loop»"]);
  assert.match(free.stats[0].use, /свободно: 1 префикс и 1 суффикс/);
  assert.equal(ask(coin("Сфера возвышения"), { worn: [{ ...worn, affixes: { prefix: 3, suffix: 3 } }] }).advice.label, "Придержи");
  assert.match(ask(coin("Сфера возвышения"), { worn: [{ ...worn, affixes: undefined }] }).facts.join(), /есть ли свободное место: 1\. Нажми на них F4/);
  assert.equal(ask(coin("Сфера возвышения")).advice.label, "Придержи");
  assert.equal(ask(coin("Сфера ваал")).advice.tone, "mid");
  assert.ok(!/undefined/.test(JSON.stringify(free)));
});
test("руна: к какой вещи подходит и нужна ли, незнакомая валюта без выдуманного совета", () => {
  const all = Object.entries(require("../src/data/loot.json").things), rune = all.find(([, x]) => x[1] === "rune" && Object.values(x[3] || {}).flat().some((l) => /сопротивлению холоду/.test(l)) && x[3].Armour);
  const r = ask(coin(rune[1][0], "Усилители"));
  assert.equal(r.advice.label, "Вставляй");
  assert.match(r.stats[0].label, /^30% → \d+%$/);
  assert.equal(ask(coin("Искажённое ископаемое")).advice.label, "Для справки");
});
test("сущности и сплавы: совет не спорит с описанием из игры", () => {
  let n = 0;
  for (const [en, [ru, , text]] of Object.entries(require("../src/data/loot.json").things)) {
    const why = ask(coin(ru)).advice.why;
    if (/Essence|Alloy/.test(en) && /^Удаляет случайное свойство/.test(text)) { n++; assert.match(why, /уберёт случайное/, en); }
    if (/^Улучшает волшебный предмет до редкого, добавляя/.test(text)) assert.match(why, /волшебная вещь/, en);
  }
  assert.ok(n > 7);
});
test("сфера возвышения: не на слабую вещь, усиленную придержать", () => {
  const ring = parseItem("Item Class: Rings\nRarity: Rare\nPoor Loop\nGold Ring\n--------\nItem Level: 70\n--------\n+3 to maximum Life");
  const poor = ask(coin("Сфера возвышения"), { worn: [{ ...ring, name: "Poor Loop", affixes: { prefix: 1, suffix: 1 } }] });
  assert.equal(poor.advice.label, "Придержи");
  assert.match(poor.advice.why, /слабых вещах/);
  const perfect = ask(coin("Совершенная сфера возвышения"), { worn: [strong] });
  assert.equal(perfect.advice.label, "Придержи");
  assert.match(perfect.advice.why, /«Doom Loop»/);
});
test("путевой камень: несколько «Учти» вместе уже не безопасны", () => {
  const two = ["25% увеличение урона монстров", "Скорость атаки, сотворения чар и передвижения монстров повышена на 25%"];
  assert.equal(ask(map(two.slice(0, 1))).advice.label, "Можно идти");
  assert.equal(ask(map(two)).advice.tone, "mid");
  assert.equal(ask(map([...two, "Монстры имеют 300% повышение шанса критического удара"])).advice.label, "Не иди");
});
test("все вещи из игры дают подсказку без пустых мест", () => {
  for (const [en, [ru]] of Object.entries(require("../src/data/loot.json").things)) {
    const r = ask(coin(ru));
    assert.ok(r.advice.label && typeof r.advice.why === "string" && !/undefined|NaN|null/.test(JSON.stringify([r.advice, r.facts, r.stats.map((s) => [s.text, s.use || ""])])), en);
  }
});
test("камень поддержки: берём ответ вкладки «Умения»", () => {
  const text = "Класс предмета: Камни поддержки\nРедкость: Камень\nКонцентрация стихий\n--------\nОписание";
  const group = { name: "Стрела молнии", held: [{ name: "Возбуждение" }], options: [], blind: [] };
  assert.equal(ask(text).advice.label, "Посчитаю в окне");
  assert.equal(ask(text, { gems: { groups: [group] } }).advice.label, "Среди лучших нет");
  const option = { name: "Концентрация стихий", instead: "Возбуждение", gain: 24, sure: 5, costs: ["умение больше не накладывает шок"], clean: false };
  const r = ask(text, { gems: { groups: [{ ...group, options: [option] }] } });
  assert.equal(r.advice.label, "Размен");
  assert.match(r.advice.why, /вместо «Возбуждение» урон \+5…24%, но умение больше не накладывает шок/);
  assert.equal(ask(text, { gems: { groups: [{ ...group, blind: [option] }] } }).advice.label, "Сравнить нельзя");
});
// Числа выдуманы: слабое место физический удар, холода мало, огонь и молния закрыты.
const hero = (more = {}) => ({ resists: { fire: 75, cold: 35, lightning: 80, chaos: 10 }, caps: { fire: 75, cold: 75, lightning: 75 }, measured: { fire: 75, cold: 45, lightning: 75, chaos: 10 }, hits: { physical: 2000, fire: 8000, cold: 3600, lightning: 8000, chaos: 2200 }, mana: { net: -10, seconds: 90 }, evade: 45, level: 66, ...more });
const PEN = "Урон монстров пробивает 15% сопротивлений стихиям", CHAOS = "Монстры наносят 24% от их урона в виде дополнительного урона хаосом", CURSE = "Область проклята Уязвимостью к стихиям", FLASK = "Игроки получают уменьшение зарядов флакона на 30%", LIFE = "На 25% больше здоровья монстров";
test("путевой камень: считаем, насколько больнее станет, а не только сопротивления", () => {
  const { blows } = require("../src/waystone");
  const b = blows(hero(), [{ ref: "MonsterDamageAsChaos", value: 24 }]);
  assert.ok(Math.abs(b.left.physical - 1 / (1 / 2000 + 0.24 / 2200)) < 1);
  // Предел сопротивлений: молнии было 80 при пределе 75, станет 65, удар больнее в 35/25 раза.
  const c = blows(hero(), [{ ref: "PlayerMaximumResists", value: 10 }]);
  assert.ok(Math.abs(c.pain.lightning - 1.4) < 1e-9); assert.equal(c.pain.cold, 1);
  // Ударов молнией он выдержит с запасом, поэтому опасным это свойство не называем.
  assert.equal(c.top, 1);
  assert.equal(ask(map([LIFE]), hero()).advice.label, "Можно идти");
  const r = ask(map([CHAOS, PEN, "20% увеличение урона монстров"], 1), hero());
  assert.equal(r.advice.label, "Не иди"); assert.match(r.advice.why, /больнее на \d+%/);
  assert.equal(ask(map([CHAOS, PEN, "20% увеличение урона монстров"], 1), hero({ hits: { physical: 9000, fire: 9000, cold: 9000, lightning: 9000, chaos: 9000 }, resists: { fire: 110, cold: 110, lightning: 110, chaos: 75 }, measured: { fire: 75, cold: 75, lightning: 75, chaos: 75 } })).advice.label, "Можно идти", "запаса с лихвой");
});
test("путевой камень: мана и сочетания свойств", () => {
  const poor = hero({ mana: { net: -30, seconds: 20 } });
  assert.equal(ask(map([FLASK, LIFE]), hero()).advice.label, "Можно идти");
  const r = ask(map([FLASK, LIFE]), poor);
  assert.equal(r.advice.tone, "mid"); assert.match(r.advice.why, /маны .*20 с/);
  assert.equal(ask(map([FLASK, LIFE, CHAOS]), poor).advice.label, "Не иди");
  const both = ask(map([CURSE, PEN]), hero());
  assert.match(both.advice.why, /вместе/);
  // Сильный удар босса: на высоком уровне запаса не хватает, говорим числами.
  assert.match(ask(map([], 15), hero({ level: 80, hits: { physical: 1500, fire: 8000, cold: 3600, lightning: 8000, chaos: 1600 } })).advice.why, /удар босса/);
  assert.ok(!/undefined|NaN|null/.test(JSON.stringify(ask(map([CHAOS, PEN, CURSE, FLASK, LIFE], 16), hero({ mana: null, evade: null })))));
});
test("строка поиска: каждый кусок находит только своё свойство, длина в пределах игры", () => {
  const { search, piece, LIMIT } = require("../src/waystone"), D = require("../src/data/loot.json");
  for (const lang of [1, 2]) for (const ref of Object.keys(D.tops)) {
    const p = piece(ref, lang);
    assert.ok(p && D.tops[ref][lang].toLowerCase().includes(p), ref);
    assert.deepEqual([...new Set(Object.entries(D.maps).filter(([l]) => l.includes(p)).map(([, r]) => r))], [ref]);
  }
  const weak = search(hero({ resists: { fire: 20, cold: 0, lightning: 10, chaos: -60 } }), 3);
  assert.ok(weak.line.length <= LIMIT); assert.match(weak.line, /^"![^"]+"$/); assert.ok(weak.list.length > 3);
  const ok = hero({ hits: { physical: 9000, fire: 9000, cold: 9000, lightning: 9000, chaos: 9000 }, resists: { fire: 110, cold: 110, lightning: 110, chaos: 75 }, measured: { fire: 75, cold: 75, lightning: 75, chaos: 75 } });
  assert.equal(search(ok, 0).line, "");
});
test("проклятие «Уязвимость к стихиям»: 75% от него не спасают, спасает запас сверх предела", () => {
  const all = (n) => ({ fire: n, cold: n, lightning: n, chaos: 75 }), big = (n, hit) => hero({ level: 95, resists: all(n), measured: all(75), hits: { physical: hit, fire: hit, cold: hit, lightning: hit, chaos: hit } });
  const r = ask(map([CURSE], 15), big(75, 9000));
  assert.equal(r.advice.tone, "mid"); assert.match(r.advice.why, /под проклятием огонь 75% станет примерно 45%/);
  assert.equal(ask(map([CURSE], 15), big(110, 9000)).advice.label, "Можно идти");
  const dead = ask(map([CURSE], 15), big(75, 3000));
  assert.equal(dead.advice.label, "Не иди"); assert.match(dead.advice.why, /под проклятием сильный удар босса/);
  assert.equal(ask(map([CURSE])).advice.tone, "mid", "и без чисел движка");
});
test("незнакомое свойство камня не пропускаем молча, а пояснения игры за свойства не принимаем", () => {
  const safe = hero({ level: 95 }), label = (t) => ask(t, safe).advice.label;
  for (const odd of ["-20% к сопротивлению хаосу игроков", "Вас преследует древнее зло", "Древнее зло: пробуждается"]) { assert.equal(label(map([odd])), "Не уверен", odd); assert.equal(label(map([LIFE, odd])), "Не уверен", odd); }
  const help = "Осквернено\n--------\nОтнесите его в устройство и откройте путь к новым землям.\n--------\nПримечание: ~price 1 exalted\n--------\n";
  assert.equal(label(map([LIFE], 1, help)), "Можно идти");
  assert.equal(label("Класс предмета: Путевые камни\nРедкость: Обычный\nПутевой камень (Ур. 1)\n--------\nУровень путевого камня: 1\nДоступно возрождений: 6\n--------\nУровень предмета: 70\n--------\nОтнесите его в устройство и откройте путь к новым землям."), "Можно идти");
  assert.equal(label(map(["{ Суффикс «Силы» }", `${LIFE} (augmented)`, "(Пояснение к свойству)"])), "Можно идти");
});

// Шапка и суммы как у настоящего камня с шестью свойствами: верхние строки игра складывает из самих свойств.
const SIX = ["В области есть участки подожженной земли", "9% увеличение урона монстров", "Монстры разрушают броню в размере 18% от нанесенного физического урона", "70% усиление наложения стихийных состояний у монстров", "Монстры имеют 51% увеличение накопления шкалы оглушения", "Игроки получают уменьшение зарядов флакона на 21%"];
const HEAD = ["Уровень монстров: 67", "Доступно возрождений: 0", "Редкость предметов: +11% (augmented)", "Размер групп монстров: +7%", "Редкость монстров: +44%", "Эффективность монстров: +28%", "Шанс выпадения путевого камня: +90%"];
test("путевой камень: попытки и добыча на виду, числа и оговорки под F7", () => {
  const six = ask(map(SIX, 3), hero()), head = ask(map(SIX, 3).replace("--------", `--------\n${HEAD.join("\n")}\n--------`), hero());
  assert.equal(head.facts[0], "Добыча: путевых камней +90%, редких монстров +44%");
  assert.equal(six.facts[0], head.facts[0], "без верхних строк складываем сами и получаем то же");
  assert.match(head.need, /Одна попытка/); assert.equal(six.need, "", "сколько попыток, не сказано: не придумываем");
  assert.ok(!/\d/.test(head.facts.slice(1).join())); assert.match(head.notes.join(), /так Path of Building считает/); assert.ok(head.notes.includes("Ещё добыча: монстров в группах +7%, редкость вещей +11%")); assert.match(head.notes.join(), /Эффективность монстров \+28%/);
  assert.ok(!head.stats.some((s) => s.grade === "unknown"), "верхние строки за свойства не принимаем");
  const some = ask(map(SIX, 3).replace("--------", "--------\nДоступно возрождений: 2\n--------"), hero());
  assert.equal(some.need, ""); assert.match(some.notes.join(), /Попыток на карту: 3/);
  assert.match(ask("Item Class: Waystones\nRarity: Rare\nDire Road\nWaystone (Tier 2)\n--------\nRevives Available: 0\nMonster Rarity: +25%\n--------\nItem Level: 70\n--------\n9% increased Monster Damage", hero()).need, /Одна попытка/);
});
test("усилитель: до и после, место и стоит ли тратить, описание игры под F7", () => {
  const ICE = coin("Большая руна ледника", "Усилители"), at = (cold) => ({ fire: 75, cold, lightning: 75, chaos: 0 }), rows = (r) => r.stats.map((s) => [s.text, s.label]), holes = [{ place: "Helmet", slot: "helmet" }, { place: "Body Armour", slot: "body_armour" }];
  const go = (now, then, more) => ask(ICE, { resists: at(then), before: at(now), later: true, caps: { cold: 75 }, holes, ...more });
  const r = go(79, 69);
  assert.equal(r.advice.label, "Пригодится на картах");
  assert.deepEqual(rows(r), [["Холод сейчас", "75%, предел"], ["Холод после кампании", "69% → 75%"], ["Уйдёт сверх предела", "12% из 18%"], ["Лучшее место", "Шлем"], ["Запасное", "Нагрудник"]]);
  assert.ok(r.notes.some((n) => n.startsWith("Шлем, нагрудник, перчатки, сапоги: +18%")));
  assert.equal(go(95, 85).advice.label, "Не трать");
  assert.equal(go(40, 30).advice.label, "Вставляй"); assert.deepEqual(rows(go(40, 30))[1], ["Холод после кампании", "30% → 48%"]);
  assert.deepEqual(rows(go(40, 30, { holes: [] })).at(-1), ["Свободных гнёзд под неё нет", "Только замена"]); assert.equal(go(40, 30, { holes: [] }).advice.label, "Пригодится");
  assert.deepEqual(rows(go(40, 30, { holes: [{ place: "Weapon 1", slot: "bow" }] })).at(-1)[1], "Только замена", "в лук холод не идёт");
  const orb = ask(coin("Сфера хаоса")); assert.deepEqual(orb.facts, []); assert.match(orb.notes[0], /случайным свойством/);
});
test("камень: решение и что проверить, надетый оберег второй раз не советуем", () => {
  const poor = hero({ mana: { net: -27, seconds: 29 } }), r = ask(map(SIX, 3), poor);
  assert.equal(r.advice.label, "Можно с подготовкой");
  assert.deepEqual(r.checks, ["флакон маны заряжен", "оберег от поджога", "оберег от заморозки"]);
  assert.ok(!ask(map(SIX, 3), { ...poor, charms: ["Dousing Charm"] }).checks.includes("оберег от поджога"));
  assert.deepEqual(ask(map([LIFE]), hero()).checks, [], "где идти можно, список не нужен");
  assert.match(r.notes.join(" "), /не по конкретному бою/);
});
test("пока идёт кампания, карточка камня говорит «после кампании», а не спорит с Главной", () => {
  assert.match(ask(map(["Монстры наносят 25% от их урона в виде дополнительного урона от холода"]), { later: true }).advice.why, /после кампании холод будет 30%/);
});
test("одна попытка и горящая земля: проверка перед входом есть и на спокойном камне", () => {
  const me = { resists: { fire: 75, cold: 75, lightning: 75, chaos: 60 }, level: 67, charms: [] }, stone = (n) => ["Item Class: Waystones", "Rarity: Rare", "Dire Road", "Waystone (Tier 3)", "--------", `Revives Available: ${n}`, "--------", "Item Level: 70", "--------", "Area has patches of Ignited Ground"].join("\n");
  const ask = (n, more) => judgeLoot(readLoot(stone(n)), { ...me, ...more });
  assert.equal(ask(0).advice.label, "Можно идти"); assert.deepEqual(ask(0).checks, ["оберег от поджога"]);
  assert.deepEqual(ask(0, { charms: ["Dousing Charm"] }).checks, []); assert.deepEqual(ask(3).checks, []);
});
