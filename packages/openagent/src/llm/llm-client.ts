/**
 * OpenAgent LLM Client
 *
 * @description 基于 Vercel AI SDK 的流式对话客户端，对齐 agent-swarms 的 kernel/llm/llm-client.ts 精简版。
 *
 * 调用链：streamText() → 转换统一事件流
 * 事件类型：text-delta / finish / error
 *
 * 注意：`ai` / `@ai-sdk/openai` 是纯 ESM 包，CommonJS 环境下需用动态 import() 加载。
 */

import { resolveDefaultProviders } from "./provider-config"

/** 对话消息（对齐 AI SDK 的 core message 精简形态） */
export interface ChatMessage {
  role: "user" | "assistant"
  content: string
}

/** LLM 流式请求输入 */
export interface LLMStreamInput {
  /** Provider 标识，默认取第一个已配置 provider */
  providerId?: string
  /** 模型标识，默认取 provider 的第一个模型 */
  modelId?: string
  /** 系统提示词（可传入角色 systemPrompt） */
  system?: string
  /** 对话消息 */
  messages: ChatMessage[]
  /** 采样温度 */
  temperature?: number
}

/** LLM 流式事件 */
export type LLMStreamEvent =
  | { type: "text-delta"; text: string }
  | { type: "finish"; finishReason: string }
  | { type: "error"; error: Error }

/**
 * 发起 LLM 流式请求
 *
 * @param input 请求参数
 * @returns 统一的流式事件迭代器
 */
export async function stream(input: LLMStreamInput): Promise<AsyncIterable<LLMStreamEvent>> {
  const providers = resolveDefaultProviders()
  // 未指定 provider 时，优先选已配置了 API Key 的服务商，其次取第一个
  const provider =
    providers.find((p) => p.id === input.providerId) ??
    providers.find((p) => process.env[p.apiKeyEnv]) ??
    providers[0]

  if (!provider) {
    throw new Error("[openagent] 没有可用的 Provider 配置")
  }
  const apiKey = process.env[provider.apiKeyEnv]
  if (!apiKey) {
    throw new Error(`[openagent] 缺少 ${provider.apiKeyEnv} 环境变量`)
  }

  // 动态加载 ESM 依赖（CommonJS 环境兼容）
  // 注意：TS 会把 import() 编译成 require()，导致加载纯 ESM 包失败，
  // 因此用 new Function 包装，运行时保留原生 import()。
  const dynamicImport = new Function(
    "spec",
    "return import(spec)"
  ) as (spec: string) => Promise<any>
  const [{ streamText }, { createOpenAI }] = await Promise.all([
    dynamicImport("ai"),
    dynamicImport("@ai-sdk/openai"),
  ])

  const client = createOpenAI({
    apiKey,
    ...(provider.baseURL ? { baseURL: provider.baseURL } : {}),
  })
  const modelId = input.modelId ?? provider.models[0]?.id
  if (!modelId) {
    throw new Error(`[openagent] Provider "${provider.id}" 未配置模型`)
  }

  const result = streamText({
    model: client(modelId),
    system: input.system,
    messages: input.messages,
    temperature: input.temperature,
  })

  const fullStream = await result
  console.log(`[openagent] 请求已发出: provider=${provider.id}, model=${modelId}`)

  async function* convertStream(): AsyncIterable<LLMStreamEvent> {
    try {
      for await (const part of fullStream.fullStream) {
        switch (part.type) {
          case "text-delta":
            yield { type: "text-delta", text: part.text ?? "" }
            break
          case "finish":
            yield { type: "finish", finishReason: part.finishReason ?? "unknown" }
            break
        }
      }
    } catch (error) {
      yield {
        type: "error",
        error: error instanceof Error ? error : new Error(String(error)),
      }
    }
  }

  return convertStream()
}
