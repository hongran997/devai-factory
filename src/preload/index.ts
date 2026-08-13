import { contextBridge, ipcRenderer } from "electron"

contextBridge.exposeInMainWorld("electronAPI", {
  platform: process.platform,

  openExternal: (url: string) => ipcRenderer.invoke("open-external", url),

  showOpenDialog: (options: { title?: string; properties?: string[]; filters?: { name: string; extensions: string[] }[] }) =>
    ipcRenderer.invoke("show-open-dialog", options),

  showSaveDialog: (options: { title?: string; defaultPath?: string }) =>
    ipcRenderer.invoke("show-save-dialog", options),

  getSystemInfo: () => ipcRenderer.invoke("get-system-info"),

  listAgents: () => ipcRenderer.invoke("list-agents"),

  getAgent: (name: string) => ipcRenderer.invoke("get-agent", name),

  // 会话持久化：增量追加消息 / 加载某个 Agent 在某项目下的聊天记录
  appendMessages: (agentName: string, projectId: number | null, messages: { role: "user" | "assistant"; content: string }[]) =>
    ipcRenderer.invoke("append-messages", { agentName, projectId, messages }),

  loadSession: (agentName: string, projectId?: number | null) =>
    ipcRenderer.invoke("load-session", agentName, projectId),

  // 项目管理：列出 / 添加 / 删除项目
  listProjects: () => ipcRenderer.invoke("list-projects"),
  addProject: (name: string, path: string) => ipcRenderer.invoke("add-project", { name, path }),
  deleteProject: (id: number) => ipcRenderer.invoke("delete-project", id),

  // 流式聊天：发送消息，返回 Promise；增量通过 onChatDelta 回调接收
  sendChat: (payload: { agentName: string; projectPath?: string; messages: { role: "user" | "assistant"; content: string }[] }) =>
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
