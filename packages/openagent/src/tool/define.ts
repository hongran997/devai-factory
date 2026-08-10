/**
 * OpenAgent Tool 定义辅助
 *
 * @description defineTool() 声明工具，toAITool() 转成 AI SDK 的 Tool 格式，
 * 对齐 agent-swarms 的 tool/define.ts 精简版。
 */

import { z, toJSONSchema } from "zod"
import type { Tool, ToolExecutionOptions } from "ai"
import type { ToolContext, ToolResult, ToolDefinition } from "./types"

// 运行时动态加载 ESM 包（ai 是纯 ESM，CommonJS 顶层 require() 会报 ERR_REQUIRE_ESM，
// 而 Electron 内置 Node 不支持 require(ESM)，只能用动态 import() 加载）
const dynamicImport = new Function("spec", "return import(spec)") as (spec: string) => Promise<any>

/**
 * 定义一个 Tool
 */
export function defineTool<TParams extends z.ZodType>(config: {
  id: string
  description: string
  parameters: TParams
  execute: (args: z.infer<TParams>, ctx: ToolContext) => Promise<ToolResult>
  toolType?: "read" | "write" | "both"
}): ToolDefinition<TParams> {
  return {
    id: config.id,
    description: config.description,
    parameters: config.parameters,
    execute: config.execute,
    toolType: config.toolType ?? "read",
  }
}

/**
 * 将 ToolDefinition 转换为 AI SDK Tool 格式
 *
 * @param toolDef 工具定义
 * @param ctx 工具执行上下文（如 workingDirectory），会合并进每个工具的执行上下文
 */
export async function toAITool<TParams extends z.ZodType>(
  toolDef: ToolDefinition<TParams>,
  ctx?: Partial<ToolContext>
): Promise<Tool> {
  const { jsonSchema } = await dynamicImport("ai")
  // zod v4 的 toJSONSchema 生成标准 JSON Schema，再通过 jsonSchema 包装
  // 避免 @ai-sdk/provider-utils 内部的 zodSchema 与 zod v4 的兼容性问题
  const schemaJson = toJSONSchema(toolDef.parameters as z.ZodType, {
    target: "draft-7",
    io: "input",
  }) as Record<string, unknown>

  return {
    description: toolDef.description,
    inputSchema: jsonSchema(schemaJson),
    execute: async (args: z.infer<TParams>, options: ToolExecutionOptions<any>) => {
      const toolCtx: ToolContext = {
        abort: options.abortSignal,
        ...ctx,
      }
      const result: ToolResult = await toolDef.execute(args, toolCtx)
      return result.output
    },
  }
}

/**
 * 批量转换 Tools
 */
export async function toAITools(
  tools: ToolDefinition[],
  ctx?: Partial<ToolContext>
): Promise<Record<string, Tool>> {
  const result: Record<string, Tool> = {}
  for (const tool of tools) {
    result[tool.id] = await toAITool(tool, ctx)
  }
  return result
}
