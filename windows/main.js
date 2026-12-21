const { app, BrowserWindow, WebContentsView, ipcMain, Notification, dialog, shell } = require("electron");
const path = require("path");
const fs = require("fs");
const https = require("https");

const APP_URL = "https://creativeflow-studio.vercel.app/";
const VERSION_URL = "https://creativeflow-studio.vercel.app/app-version.json";
const WIN_APP_VERSION_CODE = 1;
const TITLEBAR_HEIGHT = 38;

let mainWindow = null;
let titlebarView = null;
let contentView = null;

function layoutViews() {
  if (!mainWindow || !titlebarView || !contentView) return;
  const [width, height] = mainWindow.getContentSize();
  titlebarView.setBounds({ x: 0, y: 0, width, height: TITLEBAR_HEIGHT });
  contentView.setBounds({ x: 0, y: TITLEBAR_HEIGHT, width, height: Math.max(0, height - TITLEBAR_HEIGHT) });
}

function sendNavState(canGoBack, canGoForward) {
  if (titlebarView && !titlebarView.webContents.isDestroyed()) {
    titlebarView.webContents.send("cf-nav-state", {
      canGoBack: Boolean(canGoBack),
      canGoForward: Boolean(canGoForward),
    });
  }
}

function downloadFileToDownloads(url, filename) {
  return new Promise((resolve, reject) => {
    const downloadsDir = app.getPath("downloads");
    const safeName = String(filename || "CreativeFlow-Studio-Setup.exe").replace(/[\\/:*?"<>|]/g, "_");
    const destPath = path.join(downloadsDir, safeName);
    const file = fs.createWriteStream(destPath);

    const requestUrl = (target, redirects = 0) => {
      if (redirects > 5) return reject(new Error("Terlalu banyak redirect."));
      https
        .get(target, (res) => {
          if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
            return requestUrl(res.headers.location, redirects + 1);
          }
          if (res.statusCode !== 200) {
            return reject(new Error(`HTTP ${res.statusCode}`));
          }
          res.pipe(file);
          file.on("finish", () => {
            file.close(() => resolve(destPath));
          });
        })
        .on("error", (err) => {
          fs.unlink(destPath, () => {});
          reject(err);
        });
    };
    requestUrl(url);
  });
}

function checkForWindowsUpdate() {
  const url = `${VERSION_URL}?t=${Date.now()}`;
  https
    .get(url, (res) => {
      let body = "";
      res.on("data", (chunk) => (body += chunk));
      res.on("end", async () => {
        try {
          const info = JSON.parse(body);
          const remoteCode = Number(info?.winVersionCode || 0);
          const remoteName = String(info?.winVersionName || "terbaru");
          const exeUrl = String(info?.winExeUrl || "").trim();
          const notes = String(info?.winNotes || "").trim();

          if (remoteCode > WIN_APP_VERSION_CODE && exeUrl && mainWindow) {
            const result = await dialog.showMessageBox(mainWindow, {
              type: "info",
              title: "Update Tersedia",
              message: `CreativeFlow Studio v${remoteName} tersedia`,
              detail: notes
                ? `${notes}\n\nUnduh dan jalankan installer terbaru sekarang?`
                : "Versi baru aplikasi Windows tersedia. Unduh dan jalankan installer sekarang?",
              buttons: ["Download & Update", "Nanti"],
              defaultId: 0,
              cancelId: 1,
            });
            if (result.response === 0) {
              const savedPath = await downloadFileToDownloads(exeUrl, "CreativeFlow-Studio-Setup.exe");
              shell.openPath(savedPath);
            }
          }
        } catch {
          // ignore update check error
        }
      });
    })
    .on("error", () => {});
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    frame: false,
    backgroundColor: "#14171c",
    title: "CreativeFlow Studio",
    icon: path.join(__dirname, "icon.png"),
  });

  titlebarView = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  mainWindow.contentView.addChildView(titlebarView);
  titlebarView.webContents.loadFile(path.join(__dirname, "titlebar.html"));

  contentView = new WebContentsView({
    webPreferences: {
      partition: "persist:creativeflow",
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  mainWindow.contentView.addChildView(contentView);
  layoutViews();

  mainWindow.on("resize", layoutViews);
  mainWindow.on("closed", () => {
    mainWindow = null;
    titlebarView = null;
    contentView = null;
  });

  const wc = contentView.webContents;
  wc.setWindowOpenHandler(({ url }) => {
    if (url.includes("creativeflow-studio.vercel.app") || url.includes("accounts.google.com")) {
      wc.loadURL(url);
      return { action: "deny" };
    }
    shell.openExternal(url);
    return { action: "deny" };
  });

  // Poll 15-step tab history state cleanly (matches macOS toolbar behavior)
  wc.on("did-finish-load", () => {
    wc.executeJavaScript(
      `(() => {
        if (!window.__cfWinBridgeInstalled) {
          window.__cfWinBridgeInstalled = true;
          const origPost = window.webkit?.messageHandlers?.navState?.postMessage;
          if (!window.webkit) window.webkit = {};
          if (!window.webkit.messageHandlers) window.webkit.messageHandlers = {};
          window.webkit.messageHandlers.navState = {
            postMessage: (s) => {
              window.__cfLastNavState = s;
              if (origPost) origPost(s);
            }
          };
          window.webkit.messageHandlers.notify = {
            postMessage: (payload) => {
              window.__cfPendingNotify = payload;
            }
          };
        }
      })()`
    ).catch(() => {});
    checkForWindowsUpdate();
  });

  setInterval(() => {
    if (!contentView || contentView.webContents.isDestroyed()) return;
    contentView.webContents
      .executeJavaScript(
        `(() => {
          const out = { nav: window.__cfLastNavState || null, notif: window.__cfPendingNotify || null };
          window.__cfPendingNotify = null;
          return out;
        })()`
      )
      .then((res) => {
        if (res?.nav) sendNavState(res.nav.canGoBack, res.nav.canGoForward);
        if (res?.notif && Notification.isSupported()) {
          const title = String(res.notif.title || "CreativeFlow Studio").replace(/\*/g, "");
          const body = String(res.notif.body || "").replace(/\*/g, "");
          new Notification({ title, body }).show();
        }
      })
      .catch(() => {});
  }, 800);

  wc.loadURL(APP_URL);
}

ipcMain.on("cf-nav", (_e, action) => {
  if (!contentView || contentView.webContents.isDestroyed()) return;
  const wc = contentView.webContents;
  if (action === "reload") {
    wc.reload();
  } else if (action === "home") {
    wc.executeJavaScript("if (window.__cfNav) { window.__cfNav.home(); true; } else { false; }").then((ok) => {
      if (!ok) wc.loadURL(APP_URL);
    });
  } else if (action === "back") {
    wc.executeJavaScript("if (window.__cfNav) { window.__cfNav.back(); } else { false; }").then((ok) => {
      if (!ok && wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
    });
  } else if (action === "forward") {
    wc.executeJavaScript("if (window.__cfNav) { window.__cfNav.forward(); } else { false; }").then((ok) => {
      if (!ok && wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
    });
  }
});

ipcMain.on("cf-win", (_e, action) => {
  if (!mainWindow) return;
  if (action === "minimize") mainWindow.minimize();
  if (action === "maximize") mainWindow.isMaximized() ? mainWindow.unmaximize() : mainWindow.maximize();
  if (action === "close") mainWindow.close();
});

app.whenReady().then(createWindow);
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
