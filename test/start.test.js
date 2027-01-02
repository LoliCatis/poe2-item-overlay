"use strict";
// С чем программа запускается: отметки прошлых версий и повреждённые файлы.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");
const { parseItem } = require("../src/item");

const item = parseItem("Item Class: Rings\nRarity: Rare\nMine\nGold Ring\n--------\nItem Level: 70\n--------\n+90 to maximum Life");
const marks = { "Ring 1": { item, time: 1, over: null, back: { mark: null, old: null } } };
// Запускает main.js с подставным Electron в пустой папке и возвращает то, что увидело бы окно.
function start(files, more = {}, act = "") {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "overlay-start-")), home = path.join(root, "app"), build = path.join(root, "Builds", "Hero.xml");
  fs.cpSync(path.join(__dirname, "..", "src"), path.join(home, "src"), { recursive: true });
  fs.mkdirSync(path.dirname(build));
  // Без надетых колец, чтобы отметка «место было пустым» подходила.
  fs.writeFileSync(build, fs.readFileSync(path.join(__dirname, "pob-sample.xml"), "utf8").replace(/<Slot [^>]*name="Ring \d"[^>]*>/g, "").replace("<Import ", '<Import lastCharacterHash="abc" '));
  for (const [name, swap] of Object.entries(more)) fs.writeFileSync(path.join(root, "Builds", name), swap(fs.readFileSync(build, "utf8")));
  for (const [name, text] of Object.entries(files(build))) fs.writeFileSync(path.join(home, name), text);
  const code = `
    const Module = require("module"), load = Module._load, ipc = {};
    const none = () => {}, any = new Proxy(function () {}, { get: (t, k) => (k === "then" ? undefined : any), apply: () => any, construct: () => any });
    const electron = { app: { isPackaged: false, getPath: () => ${JSON.stringify(path.join(root, "none"))}, getVersion: () => "test", requestSingleInstanceLock: () => true, whenReady: () => Promise.resolve(), on: none, quit: none },
      BrowserWindow: any, Tray: any, Menu: any, clipboard: any, globalShortcut: any, dialog: any, utilityProcess: any, nativeImage: any, screen: { getPrimaryDisplay: () => ({ workArea: { width: 1000, height: 1000 } }) }, ipcMain: { on: none, handle: (n, f) => { ipc[n] = f; } } };
    Module._load = function (id, ...r) { return id === "electron" ? electron : load.call(this, id, ...r); };
    require(${JSON.stringify(path.join(home, "src", "main.js"))});
    setTimeout(() => { const c = ipc.character(); ipc.save(null, { min: 3 }); const at = (f) => ${JSON.stringify(path.join(root, "Builds") + path.sep)} + f, log = []; ${act}; process.stdout.write(JSON.stringify({ log, start: c.start, stage: c.profile.stage, marked: c.marked, spoiled: c.spoiled, build: c.build && c.build.name })); process.exit(); }, 50);`;
  const env = { ...process.env, NODE_PATH: path.join(__dirname, "..", "node_modules") };
  delete env.POB_ENGINE;
  const out = JSON.parse(execFileSync(process.execPath, ["-e", code], { env, encoding: "utf8" }));
  const read = Object.fromEntries(fs.readdirSync(home).filter((f) => f.endsWith(".json")).map((f) => [f, fs.readFileSync(path.join(home, f), "utf8")]));
  fs.rmSync(root, { recursive: true, force: true });
  return { ...out, files: read };
}

test("отметки версии 0.14 и 0.15.0 переходят к персонажу", () => {
  assert.deepEqual(start((b) => ({ "profile.json": JSON.stringify({ pobFile: b }), "worn.json": JSON.stringify(marks) })).marked, ["Ring 1"]);
  const r = start((b) => ({ "profile.json": JSON.stringify({ pobFile: b }), "worn.json": JSON.stringify({ of: { "D:\\Старая папка\\Hero": marks } }) }));
  assert.deepEqual([r.marked, Object.keys(JSON.parse(r.files["worn.json"]).of)], [["Ring 1"], ["игрок:abc"]]);
});
test("повреждённые файлы остаются копией рядом", () => {
  const r = start(() => ({ "profile.json": '{"focus": "li', "worn.json": "[]", "seen.json": "не список" }));
  assert.equal(r.spoiled.length, 3);
  for (const text of ['{"focus": "li', "[]", "не список"]) assert.ok(Object.entries(r.files).some(([name, t]) => name.includes("-broken-") && t === text));
  assert.equal(JSON.parse(r.files["profile.json"]).min, 3);
  assert.ok(!Object.keys(r.files).some((f) => f.endsWith(".new")));
});

const second = { "Second.xml": (t) => t.replace('lastCharacterHash="abc"', 'lastCharacterHash="two"').replace('level="66"', 'level="30"') };
test("у каждого персонажа свои настройки: чужая цель и чужие условия не подмешиваются", () => {
  const r = start((b) => ({ "profile.json": JSON.stringify({ pobFile: b, target: "me", stage: "farmer", wish: "run", goal: "damage" }) }), second, `
    const say = () => { const p = ipc.character().profile; log.push([p.stage, p.wish, p.goal]); };
    say(); ipc.save(null, { pobFile: at("Second.xml") }); say(); ipc.save(null, { stage: "farmer", min: 7 }); ipc.save(null, { pobFile: at("Hero.xml") }); say(); ipc.save(null, { pobFile: at("Second.xml") }); say();`);
  assert.deepEqual(r.log[0], r.log[2], "первый вернулся как был");
  assert.equal(r.log[0][0], "farmer"); assert.equal(r.log[0][1], "run");
  assert.deepEqual([r.log[1][0], !!r.log[1][1]], ["leveling", false], "новый начинает с чистых");
  assert.deepEqual([r.log[3][0], !!r.log[3][1]], ["farmer", false], "второй помнит своё");
  assert.equal(r.start, null, "кто пользовался окном раньше, шагов не видит");
});
test("совсем новый игрок видит первый шаг, а не чужие числа", () => {
  assert.equal(start(() => ({})).start.step, "pob");
});
