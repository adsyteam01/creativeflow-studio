const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("cfWin", {
  navHome: () => ipcRenderer.send("cf-nav", "home"),
  navBack: () => ipcRenderer.send("cf-nav", "back"),
  navForward: () => ipcRenderer.send("cf-nav", "forward"),
  navReload: () => ipcRenderer.send("cf-nav", "reload"),
  winMinimize: () => ipcRenderer.send("cf-win", "minimize"),
  winMaximize: () => ipcRenderer.send("cf-win", "maximize"),
  winClose: () => ipcRenderer.send("cf-win", "close"),
  onNavState: (cb) => ipcRenderer.on("cf-nav-state", (_e, state) => cb(state)),
});
