import { app, BrowserWindow, ipcMain, dialog, shell, Tray, Menu, nativeImage } from "electron"
import * as path from "path"
import * as fs from "fs"
import { createDefaultRegistry } from "../agent"
import { createDelegateTool } from "../agent/delegate-tool"
import { appendMessages, loadMessages, listProjects, addProject, deleteProject } from "./session-store"
import { stream, builtinTools, type ChatMessage } from "openagent"

// 加载项目根目录 .env（不覆盖已有环境变量），让 API Key 等配置无需写死
function loadEnvFile(): void {
  const envPath = path.join(__dirname, "../../.env")
  if (!fs.existsSync(envPath)) return
  const content = fs.readFileSync(envPath, "utf-8")
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith("#")) continue
    const eqIndex = trimmed.indexOf("=")
    if (eqIndex === -1) continue
    const key = trimmed.slice(0, eqIndex).trim()
    const value = trimmed.slice(eqIndex + 1).trim()
    if (!process.env[key]) process.env[key] = value
  }
}

loadEnvFile()

let tray: Tray | null = null
let isQuitting = false

// Agent 注册表实例：应用生命周期内保持单例
const agentRegistry = createDefaultRegistry()

// 项目根目录：工具默认工作目录（未指定项目时的兜底）
const PROJECT_ROOT = path.resolve(__dirname, "../..")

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

  // 会话持久化：增量追加消息 / 加载某个 Agent 在某项目下的聊天记录
  ipcMain.handle("append-messages", async (_event, payload: { agentName: string; projectId?: number | null; messages: ChatMessage[] }) => {
    await appendMessages(payload.agentName, payload.messages, payload.projectId ?? null)
    return { ok: true }
  })

  ipcMain.handle("load-session", async (_event, agentName: string, projectId?: number | null) => {
    return { ok: true, messages: await loadMessages(agentName, projectId ?? null) }
  })

  // 项目管理：列出 / 添加 / 删除用户添加的项目
  ipcMain.handle("list-projects", async () => {
    return { ok: true, projects: await listProjects() }
  })

  ipcMain.handle("add-project", async (_event, payload: { name: string; path: string }) => {
    return await addProject(payload.name, payload.path)
  })

  ipcMain.handle("delete-project", async (_event, id: number) => {
    await deleteProject(id)
    return { ok: true }
  })

  ipcMain.handle("get-agent", (_event, name: string) => {
    return agentRegistry.get(name) ?? null
  })

  // 流式聊天：渲染进程发消息，主进程带角色 systemPrompt 调 LLM，
  // 通过 webContents.send 把 text-delta 增量推回渲染进程
  ipcMain.handle(
    "chat-stream",
    async (event, payload: { agentName: string; projectPath?: string; messages: ChatMessage[] }) => {
      const agent = agentRegistry.get(payload.agentName)
      if (!agent) {
        console.error(`[chat-stream] Agent "${payload.agentName}" 不存在`)
        return { ok: false, error: `Agent "${payload.agentName}" 不存在` }
      }
      console.log(`[chat-stream] 收到请求: agent=${payload.agentName}, messages=${payload.messages.length} 条`)

      try {
        // 工具的工作目录：优先用当前所选项目路径，未选项目时兜底用应用根目录
        const workingDirectory = payload.projectPath || PROJECT_ROOT

        // Team Leader 的委派工具：每次请求按当前项目目录动态创建
        const delegateTool = createDelegateTool({
          registry: agentRegistry,
          workingDirectory,
        })

        // 按角色注入不同能力：
        // - DEVELOPER / TESTER：读写文件 + 执行命令（builtinTools）
        // - TEAM_LEADER：call_agent 委派工具（把任务派给子 Agent 执行）
        const events = await stream({
          system: agent.role,
          messages: payload.messages,
          ...(payload.agentName === "DEVELOPER" || payload.agentName === "TESTER"
            ? {
                tools: builtinTools,
                maxSteps: 20,
                workingDirectory,
              }
            : payload.agentName === "TEAM_LEADER"
              ? {
                  tools: [delegateTool],
                  maxSteps: 10,
                  workingDirectory,
                }
              : {}),
        })
        console.log("[chat-stream] LLM 流已建立，开始接收增量…")

        for await (const ev of events) {
          if (ev.type === "text-delta") {
            event.sender.send("chat-delta", { text: ev.text })
          } else if (ev.type === "tool-call") {
            console.log(`[chat-stream] 工具调用: ${ev.toolName} ${JSON.stringify(ev.args)}`)
            // 把工具调用推给渲染进程，供页面展示工具调用日志
            event.sender.send("chat-tool", {
              type: "tool-call",
              toolCallId: ev.toolCallId,
              toolName: ev.toolName,
              args: ev.args,
            })
          } else if (ev.type === "tool-result") {
            console.log(`[chat-stream] 工具结果: ${ev.toolName} -> ${JSON.stringify(ev.result)}`)
            event.sender.send("chat-tool", {
              type: "tool-result",
              toolCallId: ev.toolCallId,
              toolName: ev.toolName,
              result: ev.result,
            })
          } else if (ev.type === "tool-error") {
            const message = ev.error instanceof Error ? ev.error.message : String(ev.error)
            console.log(`[chat-stream] 工具失败: ${ev.toolName} -> ${message}`)
            event.sender.send("chat-tool", {
              type: "tool-error",
              toolCallId: ev.toolCallId,
              toolName: ev.toolName,
              error: message,
            })
          } else if (ev.type === "finish") {
            console.log(`[chat-stream] 流结束: ${ev.finishReason}`)
          } else if (ev.type === "error") {
            console.error(`[chat-stream] LLM 错误: ${ev.error.message}`)
            event.sender.send("chat-error", { message: ev.error.message })
            return { ok: false, error: ev.error.message }
          }
        }

        return { ok: true }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        console.error(`[chat-stream] 调用异常: ${message}`)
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
