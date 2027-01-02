"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { adviseGems } = require("../src/gems");
const { createExact } = require("../src/exact");
const { EventEmitter } = require("events");

const base = { all: 1000, hit: 300, Speed: 2, ProjectileCount: 2, ManaPerSecondCost: 60, ShockChance: 8, TotalEHP: 3000, Int: 58, ReqInt: 20 };
const held = (at, name, all, more = {}) => ({ at, name, tier: 2, without: { ...base, all: 1000 / all, hit: 300 / all }, ...more });
const swap = (at, name, k, more = {}) => ({ ...base, at, name, tier: 3, family: name, all: 1000 * k, hit: 300 * k, text: "Supports any Skill that Hits.", ...more });
const group = (supports, tries, more = {}, colours = {}, skills = []) => ({ colours, skills, groups: [{ group: 1, name: "Lightning Arrow", level: 14, shown: 14, main: true, judged: true, base, supports, tries, ...more }] });
const of = (raw, keep) => adviseGems(raw, keep).groups[0];

test("замена без потерь: говорим прямо, какую поддержку на какую", () => {
  const g = of(group([held(2, "Rapid Attacks II", 1.12)], [swap(2, "Deliberation", 1.1)]));
  assert.equal(g.verdict.tone, "go");
  assert.match(g.verdict.text, /Замени «Быстрые атаки II» на «Целеустремлённость»: урон больше на 10%/);
  assert.equal(Math.round(g.held[0].all), 12);
});
test("польза старой поддержки не видна или бывает по условию: твёрдо не советуем", () => {
  const unseen = of(group([held(2, "Chain III", 1)], [swap(2, "Deliberation", 1.2)]));
  assert.equal(unseen.held[0].all, null);
  // Сравнить нельзя: это не совет, стоит отдельно и в главный вывод не идёт.
  assert.equal(unseen.options.length, 0);
  assert.deepEqual(unseen.blind.map((o) => [o.name, o.instead]), [["Целеустремлённость", "Цепь III"]]);
  assert.equal(unseen.verdict.tone, "good");
  assert.match(unseen.verdict.text, /сравнить нельзя/);
  // В лучшем случае старая даёт 17%, новая 20%: настоящая разница меньше трёх процентов.
  const often = of(group([held(2, "Innervate", 1, { best: 17 })], [swap(2, "Deliberation", 1.2)]));
  assert.equal(often.options.length, 0, "на цели под шоком выигрыша почти нет, это не замена");
  const more = of(group([held(2, "Innervate", 1, { best: 17 })], [swap(2, "Deliberation", 1.3)]));
  assert.equal(more.verdict.tone, "go", "и в худшем случае +11%, платить нечем");
  assert.ok(Math.round(more.options[0].sure) === 11 && Math.round(more.options[0].gain) === 30);
  // Старая в лучшем случае сильнее новой: такой размен не показываем.
  assert.equal(of(group([held(2, "Innervate", 1, { best: 30 })], [swap(2, "Deliberation", 1.2)])).options.length, 0);
});
test("цена замены видна: скорость, снаряды, состояния, мана и условие", () => {
  const g = of(group([held(2, "Rapid Attacks II", 1.12)], [swap(2, "Elemental Focus", 1.3, { Speed: 1.8, ProjectileCount: 1, ShockChance: undefined, ManaPerSecondCost: 90, text: "Every third shot deals more damage." })]));
  assert.deepEqual(g.options[0].costs, ["скорость атаки −10%", "снарядов 1 вместо 2", "умение больше не накладывает шок", "мана на стрельбу +50%"]);
  assert.ok(g.options[0].when && g.verdict.tone === "doubt");
});
test("не хочу терять, нехватка характеристик и малая прибавка: замены нет", () => {
  const slow = swap(2, "Elemental Focus", 1.3, { Speed: 1.8 }), stand = [held(2, "Rapid Attacks II", 1.12)];
  assert.equal(of(group(stand, [slow]), []).options.length, 1);
  assert.equal(of(group(stand, [slow]), ["speed"]).options.length, 0);
  assert.equal(of(group(stand, [swap(2, "Deliberation", 1.3, { colour: "Int" })], {}, { Int: 11 })).options.length, 0);
  assert.equal(of(group(stand, [swap(2, "Deliberation", 1.3, { colour: "Int" })], {}, { Int: 10 })).options.length, 1);
  const small = of(group(stand, [swap(2, "Deliberation", 1.02)]));
  assert.equal(small.verdict.tone, "good");
  assert.match(small.verdict.text, /Менять нечего/);
});
test("требование не выросло, когда цвет прежний: камень вставится", () => {
  const g = of(group([held(2, "Rapid Attacks II", 1.12, { colour: "Int" })], [swap(2, "Deliberation", 1.3, { colour: "Int" })], {}, { Int: 40 }));
  assert.equal(g.options.length, 1);
});
test("замена убирает шок, а соседней поддержке он нужен", () => {
  const innervate = held(2, "Innervate", 1, { best: 17.6, text: "Shocking or Electrocuting targets with Supported Skills imbues your damage with Lightning damage." }), rapid = held(3, "Rapid Attacks II", 1.12);
  const focus = (at, k) => swap(at, "Elemental Focus", k, { ShockChance: undefined });
  // +10% вместо «Быстрых атак», но без «Возбуждения» это потеря: такой замены нет, а место самого «Возбуждения» видно.
  const g = of(group([innervate, rapid], [focus(3, 1.1), focus(2, 1.24)]));
  assert.deepEqual(g.options.map((o) => [o.name, o.instead, Math.round(o.sure)]), [["Концентрация стихий", "Возбуждение", 5]]);
  assert.equal(of(group([innervate, rapid], [focus(3, 1.1)])).options.length, 0);
  // Прибавка больше потери: показываем с ценой, но первой не ставим и твёрдо не советуем.
  const big = of(group([innervate, rapid], [focus(3, 1.5), swap(3, "Deliberation", 1.05)]));
  assert.deepEqual(big.options.map((o) => o.name), ["Целеустремлённость", "Концентрация стихий"]);
  assert.ok(big.options[1].costs.includes("без этого перестанет работать «Возбуждение»"));
  assert.equal(Math.round(big.options[1].sure), 28);
  const only = of(group([innervate, rapid], [focus(3, 1.5)]));
  assert.equal(only.verdict.tone, "doubt");
});
test("замена убирает шок, а он нужен вестнику: говорим об этом", () => {
  const raw = group([held(2, "Rapid Attacks II", 1.12)], [swap(2, "Elemental Focus", 1.3, { ShockChance: undefined })], {}, {}, [{ name: "Herald of Thunder", text: "While active, killing Shocked enemies will release lightning bolts." }, { name: "Tornado Shot", text: "Fires a tornado." }]);
  assert.match(of(raw).options[0].costs.join(), /«Вестник грома»: это умение больше не поможет ему срабатывать/);
  assert.doesNotMatch(of(raw).options[0].costs.join(), /Вихрь/);
});
test("замена отключает электризацию, а она нужна метке главного умения", () => {
  const mark = { name: "Voltaic Mark", text: "When the Marked target is Electrocuted, the Mark Activates.", helps: 46 }, go = (k) => {
    const raw = group([held(2, "Rapid Attacks II", 1.12)], [swap(2, "Elemental Focus", k, { numb: true })], {}, {}, [mark]);
    raw.groups.push({ ...mark, level: 13, shown: 13, base: { ...base, all: 0, hit: 0 }, supports: [], tries: [] });
    return of(raw);
  };
  assert.equal(go(1.24).options.length, 0, "метка даёт до 46%, прибавка в 24% этого не стоит");
  assert.match(go(1.9).options[0].costs.join(), /больше не электризует, и «Громовая метка» сработает реже, а она даёт главному умению до 46% урона/);
  assert.equal(go(1.03).options.length, 0);
});
test("поддержка, с которой нельзя стрелять подряд, в советы не идёт", () => {
  const g = of(group([held(2, "Rapid Attacks II", 1.12)], [swap(2, "Hit and Run", 1.4, { text: "Supported Skills can only be used after you have moved a certain distance." })]));
  assert.equal(g.options.length, 0);
  assert.ok(g.blind[0].limited);
  assert.notEqual(g.verdict.tone, "go");
  const flask = of(group([held(2, "Rapid Attacks II", 1.12)], [swap(2, "Ambrosia II", 1.05, { text: "Supported Skills consume a percentage of your maximum Mana Flask charges, Gaining a percentage of damage as extra Lightning damage." })]));
  assert.equal(flask.options.length, 0);
  assert.match(flask.blind[0].limited, /заряды флакона/);
});
test("одно семейство показываем один раз, по двум числам урона берём меньшую прибавку", () => {
  const g = of(group([held(2, "Rapid Attacks II", 1.12)], [swap(2, "Ambrosia I", 1.1, { family: "A" }), swap(2, "Ambrosia II", 1.2, { family: "A", hit: 315 })]));
  assert.deepEqual(g.options.map((o) => [o.name, Math.round(o.gain)]), [["Амброзия I", 10]]);
});
test("метки и умения без урона не судим", () => {
  const zero = { ...base, all: 0, hit: 0 }, raw = group([{ at: 2, name: "Eternal Mark", without: zero }], [], { main: false, judged: false, base: zero, helps: 45, name: "Voltaic Mark" });
  assert.match(of(raw).verdict.text, /урон больше на 45%/);
  raw.groups[0].helps = null;
  assert.match(of(raw).verdict.text, /Урона не наносит/);
  raw.groups[0].herald = true;
  assert.match(of(raw).verdict.text, /Урон этого вестника расчёт не видит/);
});
test("перебор: занятое семейство пробуем только вместо той же поддержки, ответы раскладываются по местам", async () => {
  const asked = [];
  const answer = (q) => {
    if (q.cmd === "load") return { base: { CombinedDPS: 1000 }, skill: "Lightning Arrow", skills: [], detail: { effects: [{ name: "Voltaic Mark", more: 45 }] } };
    if (q.cmd === "gems") return { groups: [{ group: 1, name: "Lightning Arrow", base, supports: [held(2, "Chain III", 1), held(3, "Rapid Attacks II", 1.1)], tries: ["a", "rapid"] }, { group: 2, name: "Voltaic Mark", base, supports: [held(2, "Eternal Mark", 1)], tries: ["a"] }] };
    if (q.cmd !== "supports") return {};
    asked.push([q.group, q.quick, q.list]);
    return { list: q.list.map(({ at, id }) => (id === "rapid" && at !== 3 ? { busy: 3 } : q.quick ? { all: 1200 } : { ...swap(at, id, 1.2) })) };
  };
  const spawn = () => { const c = new EventEmitter(); c.send = (q) => setImmediate(() => c.emit("message", { id: q.id, ...answer(q) })); c.kill = () => {}; return c; };
  const x = createExact({ spawn, log: () => {}, changed: () => {} });
  x.update({ root: "x", library: "y" }, { file: "a", time: 1, penalty: 0, worn: {}, skills: [], rewards: [], read: () => "<x/>" }, []);
  const until = async (f) => { for (let i = 0; i < 200 && !f(); i++) await new Promise((r) => setTimeout(r, 5)); return f(); };
  assert.ok(await until(() => x.state().ready));
  assert.equal(x.gems(), null);
  x.askGems();
  const r = await until(() => x.gems());
  assert.deepEqual(r.groups[0].tries.map((t) => [t.name, t.at]).sort(), [["a", 2], ["a", 3], ["rapid", 3]]);
  assert.ok(asked.every(([g]) => g === 1), "метку по собственному урону не перебираем");
  assert.equal(r.groups[1].helps, 45);
  // Новый персонаж: старые ответы забыты.
  x.update({ root: "x", library: "y" }, { file: "a", time: 2, penalty: 0, worn: {}, skills: [], rewards: [], read: () => "<x/>" }, []);
  assert.equal(x.gems(), null);
  x.stop();
});
