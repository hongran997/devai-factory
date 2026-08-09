/**
 * Agent 模块统一导出
 *
 * 外部只需要 import 这个文件，
 * 不需要关心内部拆成了几个文件。
 *
 * 结构对齐 agent-swarms 的 src/app/modules/projects/index.ts：
 * - agent-prompts：默认提示词注册表（DEFAULT_AGENT_PROMPTS / getDefaultAgentPrompt）
 * - default-agent-config：预置 Agent 展示配置（DEFAULT_AGENTS_CONFIG / AgentConfig）
 * - types / registry / model-selector：运行时配置与注册、模型选择
 */
export type {
  AgentRuntimeConfig,
  ModelConfig,
  ModelCapability,
  TaskComplexity,
  ModelSelectionStrategy,
} from "./types"

export { AgentRegistry, createDefaultRegistry } from "./registry"
export { ModelSelector } from "./model-selector"
export type { ModelSelectionResult } from "./model-selector"

export {
  DEFAULT_AGENT_PROMPTS,
  getDefaultAgentPrompt,
  type AgentRoleName,
} from "./agent-prompts"
export { DEFAULT_AGENTS_CONFIG, type AgentConfig } from "./default-agent-config"
