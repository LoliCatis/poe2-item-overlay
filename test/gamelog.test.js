"use strict";
// Строки выдуманные, вид их сверен с настоящим журналом.
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("fs"), os = require("os"), path = require("path");
const { read, print, createLog, findLog, cleanGrown } = require("../src/gamelog");
const P = "2027/01/02 18:17:31 7615562 3ef23181 [INFO Client 2712] ", ME = print("Testerka");
const at = (h, m, text, tag = "INFO") => `2027/01/02 ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00 7615562 3ef23181 [${tag} Client 2712] ${text}`;
const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), "gamelog-"));

test("уровень берём только у своего персонажа и только из строки игры", () => {
  const level = (text) => read(P + text, ME, {})?.level ?? null;
  assert.equal(level(": Testerka (Снайпер) достигает 70 уровня"), 70);
  assert.equal(level(": Testerka (Deadeye) is now level 70"), 70);
  assert.equal(level(": Testerka(데드아이) 님이 70레벨이 되었습니다."), 70);
  for (const fake of [": Testerkа (Снайпер) достигает 70 уровня", ": Drugoj (Снайпер) достигает 70 уровня", "Testerka: : Testerka (Снайпер) достигает 99 уровня", "#Testerka: (а) 99 уровня", "@From Testerka: : Testerka (Снайпер) достигает 99 уровня",
    "$Vrag: 2027/01/02 18:17:31 1 a [INFO Client 1] : Testerka (Снайпер) достигает 99 уровня", ": Testerka (Снайпер) достигает 101 уровня", ": Testerka (Снайпер) 5 из 70 уровня", ": Testerka погибает."]) assert.equal(level(fake), null, fake);
});
test("карта засчитывается, только если уровень взят на ней", () => {
  const run = (...areas) => { const s = {}; for (const a of areas) read(`${P.replace("INFO", "DEBUG")}Generating level 68 area "${a}" with seed 1`, ME, s); return read(`${P}: Testerka (Снайпер) достигает 70 уровня`, ME, s).map; };
  assert.deepEqual([run("MapSeepage"), run("MapSeepage", "G6_2"), run("MapHideoutCanal"), run()], [true, false, false, false]);
  const s = { map: true };
  read("2027/01/02 18:17:31 ***** LOG FILE OPENING *****", ME, s);
  assert.equal(s.map, false);
});
test("большой журнал читается с нужного времени, дальше только новые строки, даже разрезанные посередине", async () => {
  const file = path.join(dir(), "Client.txt"), got = [], noise = (h) => Array.from({ length: 9000 }, (_, i) => at(h, Math.floor(i / 150), `#Кто-то: ${"ы".repeat(60)} ${i}`)).join("\r\n");
  fs.writeFileSync(file, [at(1, 0, ": Testerka (Охотница) достигает 20 уровня"), noise(2), at(9, 0, ": Testerka (Снайпер) достигает 68 уровня"), at(9, 1, ": Ваши пассивные умения были возвращены."), noise(10), ""].join("\r\n"));
  const log = createLog({ locate: async () => file, found: (r) => got.push(r.level || "сброс") });
  log.watch({ who: ME, since: new Date(2027, 0, 2, 8).getTime(), file: "" });
  await log.tick();
  assert.deepEqual(got, [68, "сброс"]);
  const next = Buffer.from(`${at(11, 0, ": Testerka (Снайпер) достигает 69 уровня")}\r\n`), cut = next.indexOf(Buffer.from("Снайпер")) + 3;
  fs.appendFileSync(file, next.subarray(0, cut)); await log.tick();
  assert.equal(got.length, 2);
  fs.appendFileSync(file, next.subarray(cut)); await log.tick(); await log.tick();
  assert.deepEqual(got, [68, "сброс", 69]);
  // Игру переустановили: журнал начался заново.
  fs.writeFileSync(file, `${at(12, 0, ": Testerka (Снайпер) достигает 70 уровня")}\n`); await log.tick();
  assert.deepEqual(got.at(-1), 70);
  fs.rmSync(file); await log.tick();
  assert.equal(log.state().error, "ENOENT");
});
test("сменили персонажа посреди чтения: чужое не попадает", async () => {
  const file = path.join(dir(), "Client.txt"), got = [];
  fs.writeFileSync(file, `${at(9, 0, ": Testerka (Снайпер) достигает 68 уровня")}\n${at(9, 0, ": Vtoroj (Снайпер) достигает 30 уровня")}\n`);
  const log = createLog({ locate: async () => file, found: (r) => got.push(r.level) });
  log.watch({ who: ME, since: 0, file });
  const first = log.tick();
  log.watch({ who: print("Vtoroj"), since: 0, file });
  await first; await log.tick();
  assert.deepEqual(got, [30]);
});
test("из двух копий игры берётся та, в которую играют", async () => {
  const root = dir(), put = (p, text) => { const f = path.join(root, p, "logs", "Client.txt"); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f; };
  const live = put("games/steamapps/common/Path of Exile 2", `${at(9, 0, "x")}\n`);
  put("Old/steamapps/common/Path of Exile 2", `${at(9, 0, "x").replace("2027", "2025")}\n`);
  assert.equal(await findLog([path.join(root, "нет"), root]), live);
  assert.equal(await findLog([dir()]), "");
});
test("испорченная запись не роняет программу", () => assert.deepEqual(cleanGrown({ a: null, b: { level: "70" }, c: { level: 70, no: 500, at: "x" } }), { c: { level: 70, at: 0, no: 0, stay: false, moved: 0 } }));
