"use strict";
// Сама проверка на живом окне лежит в самопроверке (steadyTest в main.js), её запускает сборка. Здесь то, что легко вернуть случайно.
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), path = require("path");
const code = fs.readFileSync(path.join(__dirname, "../src/settings.js"), "utf8");
test("возврат фокуса не прокручивает страницу", () => assert.ok(!/\.focus\(\s*\)/.test(code)));
test("окно рисуется только через steady", () => { assert.equal(code.match(/\brender\(/g).length, 2); assert.match(code, /steady\.keep\(\(\) => render\(c\)/); });
