/**
 * OpenAgent 统一入口
 *
 * @description OpenAgent SDK 主入口。当前暴露 LLM 能力与工具定义层。
 */

export { stream } from "./llm/llm-client"
export type { LLMStreamInput, LLMStreamEvent, ChatMessage } from "./llm/llm-client"
export { resolveDefaultProviders } from "./llm/provider-config"
export type { ProviderConfig, ProviderType, ModelInfo } from "./llm/provider-config"

export { defineTool, toAITool, toAITools } from "./tool/define"
export type { ToolContext, ToolResult, ToolDefinition } from "./tool/types"
export { builtinTools } from "./tool/builtin"
