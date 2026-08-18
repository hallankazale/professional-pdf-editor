const { contextBridge } = require("electron");

// Mantém uma API mínima e sem acesso direto a Node.js no renderer.
contextBridge.exposeInMainWorld("desktopApp", {
  platform: process.platform,
  isDesktop: true,
});
