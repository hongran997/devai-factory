import { contextBridge, ipcRenderer } from "electron"

contextBridge.exposeInMainWorld("electronAPI", {
  platform: process.platform,

  openExternal: (url: string) => ipcRenderer.invoke("open-external", url),

  showOpenDialog: (options: { title?: string; filters?: { name: string; extensions: string[] }[] }) =>
    ipcRenderer.invoke("show-open-dialog", options),

  showSaveDialog: (options: { title?: string; defaultPath?: string }) =>
    ipcRenderer.invoke("show-save-dialog", options),

  getSystemInfo: () => ipcRenderer.invoke("get-system-info"),
})
