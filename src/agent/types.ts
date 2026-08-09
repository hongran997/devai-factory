/**
 * ==========================================
 * 阶段一：Agent 定义 + 模型策略选择
 * 要解决的问题：Agent 是什么？它用哪个模型？
 * ==========================================
 */

/**
 * 模型配置 —— 指定用哪个大模型
 *
 * 为什么这样设计：
 * - 把 provider（服务商）和 modelId（具体模型名）分开，
 *   因为同一个模型名在不同服务商那里可能不一样
 * - 比如 provider="openai" + modelId="gpt-4"，
 *   或者 provider="anthropic" + modelId="claude-3-opus"
 */
export interface ModelConfig {
  /** 服务商标识，例如 "openai"、"anthropic"、"ollama" */
  providerId: string
  /** 具体模型名，例如 "gpt-4"、"claude-3-opus" */
  modelId: string
  /** 模型的能力标签，用于后续策略选择 */
  capabilities?: ModelCapability[]
}

/**
 * 模型能力标签 —— 标记模型擅长做什么
 *
 * 为什么这样设计：
 * 简单任务用便宜模型，复杂任务用强模型。
 * 用能力标签来匹配，而不是硬编码规则。
 */
export type ModelCapability =
  | "reasoning"   // 复杂推理（数学、逻辑）
  | "coding"      // 代码生成
  | "vision"      // 图片理解
  | "fast"        // 快速响应
  | "cheap"       // 低成本

/**
 * Agent 运行时配置 —— 一个 AI 助手的完整配置
 *
 * 为什么这样设计：
 * 把 Agent 定义和 Agent 执行分开。
 * 定义只是"配置"，不包含任何运行逻辑。
 * 这样方便序列化（存数据库）和复用。
 *
 * 注意：AgentRole/AgentConfig（含 icon/color 的展示定义）见 default-agent-config.ts。
 */
export interface AgentRuntimeConfig {
  /** Agent 的唯一名字，比如 "code-reviewer"、"bug-fixer" */
  name: string
  /** 角色描述 —— 作为 system prompt 的核心内容 */
  role: string
  /** 绑定的模型 —— 以后可以改成数组（多模型策略） */
  model: ModelConfig
  /** 思考温度 0-1，越低越保守，越高越放飞 */
  temperature?: number
  /** 这个 Agent 可以访问的工具列表 */
  tools?: string[]
}

/**
 * 模型策略 —— 根据任务复杂度选择合适的模型
 *
 * 为什么这样设计：
 * - 不是所有 Agent 都需要最强模型
 * - 策略模式让选择逻辑可扩展
 * - 面试可以提：这里用了 Strategy Pattern
 */
export type TaskComplexity = "simple" | "medium" | "complex"

export interface ModelSelectionStrategy {
  complexity: TaskComplexity
  /** 匹配后使用的模型 */
  model: ModelConfig
}
