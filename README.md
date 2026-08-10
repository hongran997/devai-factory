# DevAI Factory

多角色 AI Agent 桌面应用（Electron + openagent）。Team Leader 负责纯对话，Developer 额外具备读/写/编辑文件与执行命令的工具能力。

## 工具调用链路

从用户发起请求到流式返回的完整链路（仅 Developer 角色注入工具）：

```mermaid
sequenceDiagram
    autonumber
    participant UI as 渲染进程（聊天界面）
    participant Preload as preload 桥接层
    participant Main as 主进程 src/main/index.ts
    participant SDK as openagent stream()
    participant LLM as LLM 模型
    participant Tools as 工具 read/write/edit/bash

    rect rgb(235, 240, 255)
    Note over UI,Tools: 阶段一：发起请求
    UI->>Preload: window.electronAPI.sendChat({ agentName, messages })
    Preload->>Main: ipcRenderer.invoke("chat-stream")
    Main->>Main: agentRegistry.get(agentName)
    Main->>SDK: stream({ system, messages, tools?, maxSteps, workingDirectory })
    Note right of Main: 仅 DEVELOPER 注入 tools、maxSteps=20、workingDirectory=项目根
    SDK->>LLM: 发起 LLM 请求（chat/completions）
    end

    rect rgb(235, 255, 240)
    Note over UI,Tools: 阶段二：流式返回
    LLM-->>SDK: 流式生成增量
    loop 工具循环（stopWhen: isStepCount(maxSteps)）
        SDK-->>Main: tool-call 事件（toolName + args）
        Main->>Tools: 执行工具（cwd = 项目根目录）
        Tools-->>Main: tool-result 事件（output）
        Main->>SDK: 结果回填，继续模型生成
    end
    SDK-->>Main: text-delta / finish / error
    Main->>Preload: webContents.send("chat-delta")
    Preload->>UI: onChatDelta 回调
    UI->>UI: 增量填充聊天气泡
    end
```

链路要点：

- **preload 桥接层**：渲染进程无法直接访问 Node/IPC，[src/preload/index.ts](src/preload/index.ts) 用 `contextBridge` 把 `electronAPI` 暴露给页面，`sendChat` 转发请求、`onChatDelta`/`onChatError` 订阅增量与错误。
- **发起请求**：页面经 `electronAPI.sendChat` → preload `ipcRenderer.invoke("chat-stream")` 把消息交给主进程；主进程从 Agent 注册表取角色配置，只有 `DEVELOPER` 会带上 `tools`、`maxSteps`、`workingDirectory`。
- **工具循环**：模型需要动手时发出 `tool-call`，主进程在项目根目录执行对应工具，`tool-result` 回填后模型继续生成，直到步数用尽或输出最终文本。
- **流式返回**：主进程 `webContents.send("chat-delta")` → preload `onChatDelta` 回调 → 聊天气泡边生成边填充。
