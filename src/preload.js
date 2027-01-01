"use strict";
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("api", {
  onResult: (cb) => ipcRenderer.on("result", (_, r) => cb(r)),
  size: (h) => ipcRenderer.send("size", h),
  profile: () => ipcRenderer.invoke("profile"),
  save: (p) => ipcRenderer.invoke("save", p),
});
