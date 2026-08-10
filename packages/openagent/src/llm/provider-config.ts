/**
 * OpenAgent Provider 配置
 *
 * @description Provider 配置管理，对齐 agent-swarms 的 provider/registry.ts 精简版。
 * 当前只支持 OpenAI 兼容接口（含本地/代理服务），API key 从环境变量读取。
 */

/** Provider 类型 */
export type ProviderType = "openai"

/** 单个模型的元信息 */
export interface ModelInfo {
  id: string
  name: string
}

/** Provider 配置 */
export interface ProviderConfig {
  id: string
  name: string
  type: ProviderType
  /** OpenAI 兼容的服务地址（可选，默认官方） */
  baseURL?: string
  /** 模型列表 */
  models: ModelInfo[]
}

/** 默认 Provider 配置：读取环境变量 */
export function resolveDefaultProviders(): ProviderConfig[] {
  const providers: ProviderConfig[] = [
    {
      id: "openai",
      name: "OpenAI",
      type: "openai",
      baseURL: process.env.OPENAI_BASE_URL || undefined,
      models: [{ id: "gpt-4o-mini", name: "GPT-4o mini" }],
    },
  ]

  if (!process.env.OPENAI_API_KEY) {
    console.warn(
      "[openagent] 未检测到 OPENAI_API_KEY 环境变量，LLM 调用将不可用。请设置 OPENAI_API_KEY 后再使用。"
    )
  }

  return providers
}
