import { app, BrowserWindow, ipcMain, dialog, shell, Tray, Menu, nativeImage } from "electron"
import * as path from "path"
import { createDefaultRegistry } from "../agent"
import { stream, type ChatMessage } from "openagent"

let tray: Tray | null = null
let isQuitting = false

// Agent 注册表实例：应用生命周期内保持单例
const agentRegistry = createDefaultRegistry()

const PRELOAD_PATH = path.join(__dirname, "../preload/index.js")
const RENDERER_PATH = path.join(__dirname, "../../src/renderer/index.html")

function createTrayIcon(): Electron.NativeImage {
  // 生成一个 16x16 的蓝色方块作为临时图标
  const size = 16
  const canvas = Buffer.alloc(size * size * 4)

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const offset = (y * size + x) * 4
      canvas[offset] = 64      // R
      canvas[offset + 1] = 128  // G
      canvas[offset + 2] = 255  // B
      canvas[offset + 3] = 255  // A
    }
  }

  return nativeImage.createFromBuffer(canvas, { width: size, height: size })
}

function createTray(): void {
  tray = new Tray(createTrayIcon())
  tray.setToolTip("DevAI Factory")

  const contextMenu = Menu.buildFromTemplate([
    {
      label: "打开窗口",
      click: () => {
        const win = BrowserWindow.getAllWindows()[0]
        if (win) {
          win.show()
          win.focus()
        }
      },
    },
    { type: "separator" },
    {
      label: "退出",
      click: () => {
        app.quit()
      },
    },
  ])

  tray.setContextMenu(contextMenu)

  tray.on("double-click", () => {
    const win = BrowserWindow.getAllWindows()[0]
    if (win) {
      win.show()
      win.focus()
    }
  })
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      preload: PRELOAD_PATH,
    },
  })

  win.loadFile(RENDERER_PATH)

  // 关闭时隐藏到托盘，而不是退出
  win.on("close", (event) => {
    if (!isQuitting) {
      event.preventDefault()
      win.hide()
    }
  })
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

  ipcMain.handle("list-agents", () => {
    return agentRegistry.list()
  })

  ipcMain.handle("get-agent", (_event, name: string) => {
    return agentRegistry.get(name) ?? null
  })

  // 流式聊天：渲染进程发消息，主进程带角色 systemPrompt 调 LLM，
  // 通过 webContents.send 把 text-delta 增量推回渲染进程
  ipcMain.handle(
    "chat-stream",
    async (event, payload: { agentName: string; messages: ChatMessage[] }) => {
      const agent = agentRegistry.get(payload.agentName)
      if (!agent) {
        return { ok: false, error: `Agent "${payload.agentName}" 不存在` }
      }

      try {
        const events = await stream({
          system: agent.role,
          messages: payload.messages,
        })

        for await (const ev of events) {
          if (ev.type === "text-delta") {
            event.sender.send("chat-delta", { text: ev.text })
          } else if (ev.type === "error") {
            event.sender.send("chat-error", { message: ev.error.message })
            return { ok: false, error: ev.error.message }
          }
        }

        return { ok: true }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        event.sender.send("chat-error", { message })
        return { ok: false, error: message }
      }
    }
  )
}

app.whenReady().then(() => {
  registerIpcHandlers()
  createTray()
  createWindow()

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    } else {
      const win = BrowserWindow.getAllWindows()[0]
      win.show()
    }
  })
})

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit()
  }
})

app.on("before-quit", () => {
  isQuitting = true
})
