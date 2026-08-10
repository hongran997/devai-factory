/**
 * OpenAgent 统一入口
 *
 * @description OpenAgent SDK 主入口。当前只暴露 LLM 能力；
 * 内置工具（tool/）尚未补全支撑模块，暂不导出。
 */

export { stream } from "./llm/llm-client"
export type { LLMStreamInput, LLMStreamEvent, ChatMessage } from "./llm/llm-client"
export { resolveDefaultProviders } from "./llm/provider-config"
export type { ProviderConfig, ProviderType, ModelInfo } from "./llm/provider-config"
