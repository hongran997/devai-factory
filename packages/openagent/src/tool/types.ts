/**
 * OpenAgent Tool 类型定义
 *
 * @description 工具系统的核心类型，对齐 agent-swarms 的 tool/define.ts + types.ts 精简版。
 */

import type { z } from "zod"

/** 工具执行上下文 */
export interface ToolContext {
  /** 工作目录（供 bash 等工具使用） */
  workingDirectory?: string
  /** 取消信号 */
  abort?: AbortSignal
}

/** 工具执行结果 */
export interface ToolResult {
  /** 结果标题，方便人类阅读 */
  title: string
  /** 工具输出，可以是字符串或结构化对象 */
  output: unknown
  /** 附加元信息 */
  metadata?: Record<string, unknown>
}

/** 工具定义：描述 + 参数 Schema + 执行函数 */
export interface ToolDefinition<TParams extends z.ZodType = z.ZodType> {
  id: string
  description: string
  parameters: TParams
  execute: (args: z.infer<TParams>, ctx: ToolContext) => Promise<ToolResult>
  /** read=只读安全，write=含写操作，both=跨两种 */
  toolType?: "read" | "write" | "both"
}
