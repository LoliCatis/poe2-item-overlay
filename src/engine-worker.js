"use strict";
// Отдельный процесс: поднимает LuaJIT из папки Path of Building и отвечает на вопросы расчёта.
// Упадёт или зависнет он, а не окно поверх игры.
const fs = require("fs");
const path = require("path");
const koffi = require("koffi");
const os = require("os");

// Игра важнее расчёта: пока ей нужен процессор, он подождёт.
try { os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* посчитаем и с обычным */ }

const GLOBALS = -10002;
let L, lua;
function start(root, library) {
  process.chdir(root);
  const lib = koffi.load(library);
  lua = {
    newstate: lib.func("void* luaL_newstate()"),
    openlibs: lib.func("void luaL_openlibs(void* L)"),
    loadbuffer: lib.func("int luaL_loadbuffer(void* L, const char* text, size_t size, const char* name)"),
    pcall: lib.func("int lua_pcall(void* L, int args, int results, int handler)"),
    getfield: lib.func("void lua_getfield(void* L, int index, const char* key)"),
    pushlstring: lib.func("void lua_pushlstring(void* L, const char* text, size_t size)"),
    tolstring: lib.func("const char* lua_tolstring(void* L, int index, void* size)"),
    settop: lib.func("void lua_settop(void* L, int index)"),
  };
  L = lua.newstate();
  if (!L) throw new Error("LuaJIT не выделил память");
  lua.openlibs(L);
  const text = fs.readFileSync(path.join(__dirname, "engine.lua"), "utf8");
  if (lua.loadbuffer(L, text, Buffer.byteLength(text), "=engine.lua")) throw new Error(pop());
  push(".");
  call(1, 0);
}
const push = (s) => lua.pushlstring(L, s, Buffer.byteLength(s));
function pop() {
  const s = lua.tolstring(L, -1, null);
  lua.settop(L, -2);
  return s;
}
function call(args, results) {
  if (lua.pcall(L, args, results, 0)) throw new Error(pop() || "ошибка Lua");
}
function handle(q) {
  if (q.cmd === "start") { start(q.root, q.library); return {}; }
  lua.getfield(L, GLOBALS, "HANDLE");
  push(JSON.stringify(q));
  call(1, 1);
  return JSON.parse(pop());
}

const port = process.parentPort;
const send = (m) => (port ? port.postMessage(m) : process.send(m));
const receive = (q) => {
  let r;
  try { r = handle(q); } catch (e) { r = { error: String(e.message || e) }; }
  send({ id: q.id, ...r });
};
if (port) port.on("message", (e) => receive(e.data));
else process.on("message", receive);
