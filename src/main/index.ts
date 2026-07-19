import { app, BrowserWindow, ipcMain, dialog, shell } from "electron"
import * as path from "path"

const PRELOAD_PATH = path.join(__dirname, "../preload/index.js")

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      preload: PRELOAD_PATH,
    },
  })

  win.loadURL("https://www.baidu.com")
}

function registerIpcHandlers(): void {
  ipcMain.handle("open-external", (_event, url: string) => {
    return shell.openExternal(url)
  })

  ipcMain.handle("show-open-dialog", async (_event, options) => {
    return dialog.showOpenDialog(options)
  })

  ipcMain.handle("show-save-dialog", async (_event, options) => {
    return dialog.showSaveDialog(options)
  })

  ipcMain.handle("get-system-info", () => {
    return {
      platform: process.platform,
      arch: process.arch,
      electronVersion: process.versions.electron,
      nodeVersion: process.versions.node,
    }
  })
}

app.whenReady().then(() => {
  registerIpcHandlers()
  createWindow()

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })
})

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit()
  }
})
