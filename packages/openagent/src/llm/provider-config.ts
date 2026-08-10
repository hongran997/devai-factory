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
  /** 该服务商对应的 API Key 环境变量名 */
  apiKeyEnv: string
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
      apiKeyEnv: "OPENAI_API_KEY",
      baseURL: process.env.OPENAI_BASE_URL || undefined,
      models: [{ id: "gpt-4o-mini", name: "GPT-4o mini" }],
    },
    {
      id: "deepseek",
      name: "DeepSeek",
      type: "openai",
      apiKeyEnv: "DEEPSEEK_API_KEY",
      baseURL: process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com/v1",
      models: [{ id: "deepseek-chat", name: "DeepSeek Chat" }],
    },
  ]

  if (!providers.some((p) => process.env[p.apiKeyEnv])) {
    console.warn(
      "[openagent] 未检测到任何 Provider 的 API Key（OPENAI_API_KEY / DEEPSEEK_API_KEY），LLM 调用将不可用。"
    )
  }

  return providers
}
