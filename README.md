# DevAI Factory

多角色 AI Agent 桌面应用（Electron + openagent）。Team Leader 负责拆解任务并委派给子 Agent，Developer / Tester 具备读/写/编辑文件与执行命令的工具能力。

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
    Note right of Main: DEVELOPER / TESTER 注入 tools、maxSteps=20；TEAM_LEADER 注入 call_agent、maxSteps=10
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
- **发起请求**：页面经 `electronAPI.sendChat` → preload `ipcRenderer.invoke("chat-stream")` 把消息交给主进程；主进程从 Agent 注册表取角色配置，`DEVELOPER`/`TESTER` 带上 `tools`、`maxSteps=20`，`TEAM_LEADER` 带上 `call_agent` 委派工具、`maxSteps=10`。
- **工具循环**：模型需要动手时发出 `tool-call`，AI SDK 自动调用对应工具的 `execute` 在项目根目录执行，`tool-result` 回填后模型继续生成，直到步数用尽或输出最终文本。
- **流式返回**：主进程 `webContents.send("chat-delta")` → preload `onChatDelta` 回调 → 聊天气泡边生成边填充。

## Agent 工具循环机制

Agent 的"多步执行"由三层循环支撑，从"总开关"到"角色配置"再到"委派子循环"：

### 第一层：循环总开关（stopWhen）

所有 Agent 的请求都经 [packages/openagent/src/llm/llm-client.ts](packages/openagent/src/llm/llm-client.ts) 的 `stream()` 发出，工具循环由这一行控制：

```ts
stopWhen: isStepCount(input.maxSteps ?? 10)
```

- AI SDK v7 已移除 `maxSteps` 参数，改用 `stopWhen` + `isStepCount`；
- `isStepCount` 是 AI SDK 导出的**工厂函数**：传入步数 N，返回一个"判断函数"，AI SDK 在每步结束时询问"到 N 步了吗？"——到了就停，没到就继续；
- 默认 `isStepCount(1)` 只会执行一轮工具调用（工具执行后模型不再继续总结），因此必须显式设大。

### 第二层：角色步数配置（maxSteps）

主进程 [src/main/index.ts](src/main/index.ts) 按角色注入不同工具与循环上限：

| Agent | 工具 | maxSteps | 原因 |
|---|---|---|---|
| DEVELOPER | builtinTools（读/写/编辑/命令） | 20 | 反复"看代码→改→跑测试"，活多 |
| TESTER | builtinTools | 20 | 反复"写测试→跑→修→再跑" |
| TEAM_LEADER | call_agent（仅委派） | 10 | 只拆任务、派活，不亲自动手 |

### 第三层：Leader 委派的子循环（俄罗斯套娃）

[src/agent/delegate-tool.ts](src/agent/delegate-tool.ts) 的 `call_agent` 工具在 `execute` 里会**再发起一次 `stream()`**（`maxSteps: 20`）：子 Agent 用自己的 systemPrompt + 工具跑自己的循环，结束后把回复与工具日志打包返回给 Leader，Leader 拿到结果继续自己的循环——循环里套循环。

```mermaid
flowchart TB
    subgraph L1["第一层：总开关 stream()（stopWhen: isStepCount）"]
        SDK["AI SDK 工具循环"] -->|tool-call| EXEC["自动调用工具 execute"]
        EXEC -->|tool-result 回填| SDK
        SDK -->|isStepCount 触发| FIN["循环结束"]
    end
    subgraph L2["第二层：角色配置 maxSteps"]
        DEV["DEVELOPER / TESTER → maxSteps 20"]
        LEAD["TEAM_LEADER → maxSteps 10"]
    end
    subgraph L3["第三层：Leader 委派子循环"]
        CALL["Leader 调用 call_agent"] --> SUB["子 Agent 自己的 stream（maxSteps 20）"]
        SUB -->|reply + toolLogs| CALL
    end
```

### 工具真正执行的位置

模型发出 `tool-call` 事件后，**由 AI SDK 内部自动找到对应工具并调用它的 `execute`**，项目代码里没有显式"调用工具"的代码：

- 每个工具的真实实现定义在 [packages/openagent/src/tool/builtin/](packages/openagent/src/tool/builtin/)（如 bash 工具的 `execute` 内部执行 `execAsync`）；
- [packages/openagent/src/tool/define.ts](packages/openagent/src/tool/define.ts) 的 `toAITool` 把这些 `execute` 注册进 AI SDK 的工具表；
- 执行结果作为 `tool-result` 事件：① 回填给模型继续循环；② 发到主进程 `for await`，经 `webContents.send("chat-tool")` 广播给界面展示工具日志。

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
