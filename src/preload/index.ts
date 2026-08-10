import { contextBridge, ipcRenderer } from "electron"

contextBridge.exposeInMainWorld("electronAPI", {
  platform: process.platform,

  openExternal: (url: string) => ipcRenderer.invoke("open-external", url),

  showOpenDialog: (options: { title?: string; filters?: { name: string; extensions: string[] }[] }) =>
    ipcRenderer.invoke("show-open-dialog", options),

  showSaveDialog: (options: { title?: string; defaultPath?: string }) =>
    ipcRenderer.invoke("show-save-dialog", options),

  getSystemInfo: () => ipcRenderer.invoke("get-system-info"),

  listAgents: () => ipcRenderer.invoke("list-agents"),

  getAgent: (name: string) => ipcRenderer.invoke("get-agent", name),

  // 流式聊天：发送消息，返回 Promise；增量通过 onChatDelta 回调接收
  sendChat: (payload: { agentName: string; messages: { role: "user" | "assistant"; content: string }[] }) =>
    ipcRenderer.invoke("chat-stream", payload),

  // 流式聊天：增量文本回调
  onChatDelta: (callback: (data: { text: string }) => void) => {
    ipcRenderer.on("chat-delta", (_event, data) => callback(data))
  },

  // 流式聊天：工具调用日志回调（tool-call / tool-result）
  onChatTool: (callback: (data: unknown) => void) => {
    ipcRenderer.on("chat-tool", (_event, data) => callback(data))
  },

  // 流式聊天：错误回调
  onChatError: (callback: (data: { message: string }) => void) => {
    ipcRenderer.on("chat-error", (_event, data) => callback(data))
  },
})
