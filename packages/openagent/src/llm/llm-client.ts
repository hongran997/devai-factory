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
import { toAITools } from "../tool/define"
import type { ToolDefinition } from "../tool/types"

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
  /** 可用工具（模型可自主调用的工具集） */
  tools?: ToolDefinition[]
  /** 工具循环最大步数，默认 10 */
  maxSteps?: number
  /** 请求失败重试次数（网络错误/5xx/429 可重试），默认 2 */
  maxRetries?: number
  /** 工具默认工作目录（bash 等工具的 cwd 基准） */
  workingDirectory?: string
}

/** LLM 流式事件 */
export type LLMStreamEvent =
  | { type: "text-delta"; text: string }
  | { type: "finish"; finishReason: string }
  | { type: "error"; error: Error }
  | { type: "tool-call"; toolCallId: string; toolName: string; args: unknown }
  | { type: "tool-result"; toolCallId: string; toolName: string; result: unknown }
  | { type: "tool-error"; toolCallId: string; toolName: string; error: unknown }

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
  const [{ streamText, isStepCount }, { createOpenAI }] = await Promise.all([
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

  // 请求失败自动重试（借鉴 agent-swarms 的 AgentLoop 容错能力，保持最小实现）：
  // - 可重试错误：429 限流、5xx 服务端错误、网络类错误（fetch failed / 连接断开等）
  // - 不可重试：401/403 等鉴权错误、参数错误，重试也没用
  const maxRetries = input.maxRetries ?? 2
  const RATE_LIMIT_BASE_DELAY_MS = 2000

  const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

  function isRateLimitError(error: unknown): boolean {
    const status = (error as { statusCode?: number } | null)?.statusCode
    if (status === 429) return true
    const message = error instanceof Error ? error.message : String(error)
    return /429|too many requests|rate limit/i.test(message)
  }

  function isRetryableError(error: unknown): boolean {
    const status = (error as { statusCode?: number } | null)?.statusCode
    if (status === 429 || (status != null && status >= 500 && status < 600)) return true
    const message = error instanceof Error ? error.message : String(error)
    return /fetch failed|ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|socket hang up|network/i.test(message)
  }

  // 发起请求并自动重试。只覆盖"发起阶段"的错误；流中途断连不在本轮范围。
  // messages 参数化：续写（输出截断）时会传入带"继续"提示的新消息
  async function createStream(messages: ChatMessage[]) {
    for (let attempt = 0; ; attempt++) {
      try {
        const result = streamText({
          // 必须用 chat() 走 Chat Completions API（/v1/chat/completions）：
          // provider 默认调用走 OpenAI Responses API（/v1/responses），DeepSeek 等
          // OpenAI 兼容服务商不支持，会导致工具调用失效/行为异常
          model: client.chat(modelId),
          system: input.system,
          messages,
          temperature: input.temperature,
          // 模型可调用的工具（转成 AI SDK 的 Tool 字典格式）
          ...(input.tools?.length
            ? {
                tools: await toAITools(input.tools, {
                  workingDirectory: input.workingDirectory,
                }),
              }
            : {}),
          // 工具循环停止条件：最多跑 maxSteps 步（AI SDK v7 已移除 maxSteps，
          // 改用 stopWhen + isStepCount；默认 isStepCount(1) 只会执行一轮工具调用，
          // 必须显式设大，否则工具执行后模型不会继续总结）
          stopWhen: isStepCount(input.maxSteps ?? 10),
        })
        const fullStream = await result
        console.log(`[openagent] 请求已发出: provider=${provider.id}, model=${modelId}`)
        return fullStream
      } catch (error) {
        if (attempt >= maxRetries || !isRetryableError(error)) throw error
        // 限流错误等待更久（退避随次数递增），普通网络错误短退避
        const delayMs = (isRateLimitError(error) ? RATE_LIMIT_BASE_DELAY_MS : 1000) * (attempt + 1)
        console.log(
          `[openagent] 请求失败（第 ${attempt + 1} 次），${delayMs}ms 后重试: ${error instanceof Error ? error.message : String(error)}`
        )
        await sleep(delayMs)
      }
    }
  }

  async function* convertStream(): AsyncIterable<LLMStreamEvent> {
    // 工具调用账本：tool-call 记一笔，tool-result / tool-error 划掉；
    // 流结束时还没划掉的，就是结果丢失的孤儿调用
    const pendingToolCalls = new Map<string, string>() // toolCallId -> toolName

    // 清点孤儿：把还在账本上的工具调用标记为失败（工具可能执行了，但结果没回来）
    function* recoverOrphanToolCalls(): Iterable<LLMStreamEvent> {
      for (const [toolCallId, toolName] of pendingToolCalls) {
        yield {
          type: "tool-error",
          toolCallId,
          toolName,
          error: new Error("工具执行结果因流中断丢失（孤儿调用），视为失败"),
        }
      }
      pendingToolCalls.clear()
    }

    // 输出截断自动续写（借鉴 agent-swarms 的 length-continuation）：
    // 模型输出到长度上限被截断（finishReason === "length"）时，把已生成的文本
    // 作为 assistant 消息回填，再追加一条"请继续"，重新发一轮请求让模型接着写。
    // 最多续写 MAX_CONTINUE 次，防止陷入无限续写。
    const MAX_CONTINUE = 2
    let continueCount = 0
    let assistantHistory = "" // 已生成的完整文本（跨续写轮累积，作为续写上下文）
    let messages: ChatMessage[] = input.messages
    let lastContinueReason: "length" | "max-steps" | null = null // 最近一次续写的原因（决定续写提示语）

    while (true) {
      let fullStream: Awaited<ReturnType<typeof createStream>>
      try {
        fullStream = await createStream(messages)
      } catch (error) {
        // 发起失败（createStream 内部已重试）：先清点孤儿，再报错
        yield* recoverOrphanToolCalls()
        yield {
          type: "error",
          error: error instanceof Error ? error : new Error(String(error)),
        }
        return
      }

      let finalFinishReason: string | undefined
      let shouldContinue = false
      try {
        for await (const part of fullStream.fullStream) {
          switch (part.type) {
            case "text-delta":
              assistantHistory += part.text ?? ""
              yield { type: "text-delta", text: part.text ?? "" }
              break
            case "tool-call":
              pendingToolCalls.set(part.toolCallId, part.toolName)
              yield {
                type: "tool-call",
                toolCallId: part.toolCallId,
                toolName: part.toolName,
                // AI SDK v7 的 tool-call part 参数在 input 字段
                args: part.input,
              }
              break
            case "tool-result":
              pendingToolCalls.delete(part.toolCallId)
              yield {
                type: "tool-result",
                toolCallId: part.toolCallId,
                toolName: part.toolName,
                // AI SDK v7 的 tool-result part 输出在 output 字段
                result: part.output,
              }
              break
            case "tool-error":
              // AI SDK 工具执行失败时也会发 tool-error，直接划掉账本并转发
              pendingToolCalls.delete(part.toolCallId)
              yield {
                type: "tool-error",
                toolCallId: part.toolCallId,
                toolName: part.toolName,
                error: part.error,
              }
              break
            case "finish":
              // 两种"话没说完"的情形会触发续写；否则记录最终结束原因：
              // 1) length：输出被截断
              // 2) max-steps（简化版 B2）：步数用尽但模型已有输出、还没给出总结
              if (continueCount < MAX_CONTINUE) {
                const reason = part.finishReason ?? "unknown"
                if (reason === "length") {
                  continueCount++
                  shouldContinue = true
                  lastContinueReason = "length"
                } else if (reason === "max-steps" && assistantHistory.trim().length > 0) {
                  continueCount++
                  shouldContinue = true
                  lastContinueReason = "max-steps"
                } else {
                  finalFinishReason = reason
                }
              } else {
                finalFinishReason = part.finishReason ?? "unknown"
              }
              break
          }
        }
      } catch (error) {
        // 流中断（网络断开等）：先清点孤儿，再报错
        yield* recoverOrphanToolCalls()
        yield {
          type: "error",
          error: error instanceof Error ? error : new Error(String(error)),
        }
        return
      }

      // 本轮结束：先清点孤儿，再决定是续写还是收尾
      yield* recoverOrphanToolCalls()
      if (!shouldContinue) {
        yield { type: "finish", finishReason: finalFinishReason ?? "unknown" }
        return
      }

      // 续写：把已生成文本作为 assistant 消息回填，再按原因发不同的"继续"提示
      messages = [
        ...input.messages,
        { role: "assistant", content: assistantHistory },
        {
          role: "user",
          content:
            lastContinueReason === "max-steps"
              ? "你的步骤额度已用完但工作尚未收尾：请基于以上已完成的内容，直接给出最终结论与总结，不要再调用新工具。"
              : "你刚才的回复被截断了，请接着刚才的内容继续输出。",
        },
      ]
    }
  }

  return convertStream()
}
