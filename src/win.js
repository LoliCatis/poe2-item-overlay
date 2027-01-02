"use strict";
// Всё общение с Windows. В процесс и файлы игры программа не заходит:
// смотрит заголовок активного окна и один раз жмёт Ctrl+C по нажатию игрока.
const koffi = require("koffi");
const user32 = koffi.load("user32.dll");
const GetForegroundWindow = user32.func("void* __stdcall GetForegroundWindow()");
const GetWindowTextW = user32.func("int __stdcall GetWindowTextW(void* hwnd, _Out_ uint16_t* text, int max)");
const GetClipboardSequenceNumber = user32.func("uint32_t __stdcall GetClipboardSequenceNumber()");
const IsClipboardFormatAvailable = user32.func("int __stdcall IsClipboardFormatAvailable(uint32_t format)");
const keybd_event = user32.func("void __stdcall keybd_event(uint8_t vk, uint8_t scan, uint32_t flags, uintptr_t extra)");

const GetAsyncKeyState = user32.func("int16_t __stdcall GetAsyncKeyState(int vk)");

const CTRL = [0x11, 0x1d], C = [0x43, 0x2e], UP = 2;

function activeTitle() {
  const hwnd = GetForegroundWindow();
  if (!hwnd) return "";
  const buf = new Uint16Array(256);
  const n = GetWindowTextW(hwnd, buf, 256);
  return String.fromCharCode(...buf.subarray(0, n));
}

function pressCopy() {
  keybd_event(...CTRL, 0, 0);
  keybd_event(...C, 0, 0);
  setTimeout(() => {
    keybd_event(...C, UP, 0);
    keybd_event(...CTRL, UP, 0);
  }, 25);
}

const UNICODE_TEXT = 13;
module.exports = { activeTitle, pressCopy, pressed: (vk) => GetAsyncKeyState(vk) < 0, clipboardHasText: () => IsClipboardFormatAvailable(UNICODE_TEXT) !== 0, clipboardStamp: () => GetClipboardSequenceNumber() };
