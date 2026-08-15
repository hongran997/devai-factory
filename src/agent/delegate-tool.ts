/**
 * 委派工具 —— 让 Team Leader 能把任务派给其他子 Agent
 *
 * @description 这是多 Agent 编排的核心：Leader 不亲自执行，而是用 call_agent
 * 工具把任务委派给子 Agent（如 DEVELOPER），子 Agent 执行完（可带工具）后，
 * 把它的回复作为工具结果返回，Leader 再汇总给用户。
 */

import { z } from "zod"
import { defineTool, stream, builtinTools } from "openagent"
import type { AgentRegistry } from "./registry"

export interface DelegateToolOptions {
  /** Agent 注册表：从里面按名字找到目标子 Agent */
  registry: AgentRegistry
  /** 子 Agent 的工作目录（DEVELOPER 的文件/命令操作基准） */
  workingDirectory?: string
}

/**
 * 创建 call_agent 委派工具。
 *
 * 工具执行时：从注册表取出目标 Agent → 用它的 systemPrompt 发起一次
 * LLM 流式调用（DEVELOPER 额外注入读写/命令工具）→ 收集回复与内部工具日志
 * → 作为 ToolResult.output 返回，让 Leader 拿到子 Agent 的执行结果。
 */
export function createDelegateTool(options: DelegateToolOptions) {
  return defineTool({
    id: "call_agent",
    description:
      "把任务委派给指定子 Agent 执行，并返回它的最终回复。当前可委派：DEVELOPER（实现代码，具备读写文件、执行命令的能力）、TESTER（编写并运行测试，同样具备读写文件、执行命令的能力）。任务描述要清晰、可执行，不要夹带无关对话。",
    parameters: z.object({
      agentName: z.string().describe("目标子 Agent 的名字，例如 DEVELOPER 或 TESTER"),
      task: z.string().describe("交给子 Agent 执行的任务描述，需具体明确"),
    }),
    toolType: "both",
    execute: async ({ agentName, task }) => {
      const agent = options.registry.get(agentName)
      if (!agent) {
        return { title: "委派失败", output: `Agent "${agentName}" 不存在` }
      }

      // 具备动手能力的子 Agent（DEVELOPER / TESTER）注入读写、命令工具
      const tools = agent.name === "DEVELOPER" || agent.name === "TESTER" ? builtinTools : undefined

      const replyChunks: string[] = []
      const toolLogs: unknown[] = []

      const events = await stream({
        system: agent.role,
        messages: [{ role: "user", content: task }],
        ...(tools ? { tools, workingDirectory: options.workingDirectory } : {}),
        maxSteps: 20,
      })

      for await (const ev of events) {
        if (ev.type === "text-delta") {
          replyChunks.push(ev.text)
        } else if (ev.type === "tool-call") {
          toolLogs.push({ type: "tool-call", toolName: ev.toolName, args: ev.args })
        } else if (ev.type === "tool-result") {
          toolLogs.push({ type: "tool-result", toolName: ev.toolName, result: ev.result })
        } else if (ev.type === "tool-error") {
          const message = ev.error instanceof Error ? ev.error.message : String(ev.error)
          toolLogs.push({ type: "tool-error", toolName: ev.toolName, error: message })
        } else if (ev.type === "error") {
          // 致命错误：把已收集的回复和工具日志一起带回，方便 Leader 判断干到哪一步挂的
          return {
            title: `Agent ${agentName} 执行出错`,
            output: {
              agentName,
              error: ev.error.message,
              reply: replyChunks.join(""),
              toolLogs,
            },
          }
        }
      }

      return {
        title: `Agent ${agentName} 已回复`,
        output: {
          agentName,
          reply: replyChunks.join(""),
          toolLogs,
        },
      }
    },
  })
}
