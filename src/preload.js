"use strict";
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("api", {
  onResult: (cb) => ipcRenderer.on("result", (_, r) => cb(r)),
  size: (w, h) => ipcRenderer.send("size", { w, h }),
  character: () => ipcRenderer.invoke("character"),
  onCharacter: (cb) => ipcRenderer.on("character", (_, c) => cb(c)),
  moveCard: (step, sample) => ipcRenderer.invoke("moveCard", step, sample),
  upgrade: (id) => ipcRenderer.invoke("upgrade", id),
  reward: (id, pick) => ipcRenderer.invoke("reward", id, pick),
  tree: () => ipcRenderer.invoke("tree"),
  gems: () => ipcRenderer.invoke("gems"),
  sets: () => ipcRenderer.invoke("sets"),
  wear: (id, place) => ipcRenderer.invoke("wear", id, place),
  switchRing: (place) => ipcRenderer.invoke("switchRing", place),
  unwear: (place) => ipcRenderer.invoke("unwear", place),
  forget: (id) => ipcRenderer.invoke("forget", id),
  folder: () => ipcRenderer.invoke("folder"),
  addBuild: (b) => ipcRenderer.invoke("addBuild", b),
  renameBuild: (id, name) => ipcRenderer.invoke("renameBuild", id, name),
  removeBuild: (id) => ipcRenderer.invoke("removeBuild", id),
  save: (p) => ipcRenderer.invoke("save", p),
});
