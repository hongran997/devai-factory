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

## 会话持久化与数据库选型

会话记录保存在 SQLite（[sql.js](https://sql.js.org/) 的 WASM 版）中，核心实现见 [src/main/session-store.ts](src/main/session-store.ts)。

### 为什么选 SQLite，而不是 PGlite

PGlite（ElectricSQL）是**编译成 WASM 的 PostgreSQL**，它的设计目标是"在浏览器 / 边缘环境里跑一套完整的 Postgres"。代价是 WASM 体积大（数十 MB）、内存占用高、单次启动开销大，且它本质是 WASM 模拟的数据库，性能与真正的 Postgres 服务有差距。它适合需要 Postgres 特性（JSONB、GIN 索引、PostGIS、与既有 Postgres 协议兼容）的 Web/边缘场景。

本项目是 **Electron 桌面应用**，要存的是聊天记录这类简单结构化数据：

- **SQLite 是嵌入式库**，无需独立服务进程，天然契合 Electron 单进程应用；
- **体积小、性能好**，WASM 版体积仅几百 KB，读写聊天记录毫无压力；
- **生态成熟**，SQLite 是世界上部署最广的数据库，工具链、备份、迁移方案齐全。

结论：**不需要 Postgres 级能力，SQLite 是更轻、更合适的方案。**

### 为什么用 sql.js（WASM SQLite），而不是 better-sqlite3（原生 SQLite）

理论上 better-sqlite3（native 模块）性能更优，但本项目实测不可行：

1. **ABI 不兼容**：better-sqlite3 预编译二进制的 NODE_MODULE_VERSION 与 Electron 内置的 Node 版本不匹配（Electron 33 内置 Node 20，而 better-sqlite3 v13 要求 Node ≥22），主进程加载即崩溃；
2. **本机无编译工具链**：降级到低版本需要本地 node-gyp 编译，但环境没有 Visual Studio 工具链，编译失败。

sql.js 把 SQLite 编译成 **WASM**：

- **无 native 依赖**，不依赖 Node 版本，Electron 内开箱即用；
- **数据文件完全兼容**：`db.export()` 产出的 `.db` 文件就是标准 SQLite 格式，可被任何 SQLite 客户端/驱动打开、备份、迁移；
- 在本项目场景（聊天记录读写）下性能足够。

唯一的取舍是 sql.js 需要手动 `export()` 落盘，且初始化是异步的，但这与生产级 SQLite 数据文件完全一致，后续若需要原生性能，替换底层驱动无需改数据结构。
