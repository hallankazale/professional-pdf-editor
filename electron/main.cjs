const { app, BrowserWindow, net, protocol, shell, session } = require("electron");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const isDev = !app.isPackaged;

protocol.registerSchemesAsPrivileged([
  {
    scheme: "pdfeditor",
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

function createMainWindow() {
  const mainWindow = new BrowserWindow({
    width: 1480,
    height: 940,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: "#07111f",
    show: false,
    autoHideMenuBar: true,
    title: "Professional PDF Editor",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  mainWindow.once("ready-to-show", () => mainWindow.show());

  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (url.startsWith("pdfeditor://")) return;
    if (isDev && url.startsWith("http://localhost:3000")) return;
    event.preventDefault();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });

  if (isDev) {
    void mainWindow.loadURL("http://localhost:3000");
  } else {
    void mainWindow.loadURL("pdfeditor://app/");
  }
}

app.whenReady().then(() => {
  if (!isDev) {
    const outDir = path.resolve(__dirname, "..", "out");

    protocol.handle("pdfeditor", (request) => {
      const requestUrl = new URL(request.url);
      let pathname = decodeURIComponent(requestUrl.pathname || "/");
      if (pathname === "/") pathname = "/index.html";
      if (pathname.endsWith("/")) pathname += "index.html";

      const requestedPath = path.resolve(outDir, `.${pathname}`);
      if (!requestedPath.startsWith(outDir)) {
        return new Response("Acesso negado", { status: 403 });
      }

      return net.fetch(pathToFileURL(requestedPath).toString());
    });
  }

  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false);
  });

  createMainWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
