/**
 * OpenAgent 内置工具：CodeSearch
 * 代码/文档搜索工具
 * 
 * 使用 Exa MCP API 搜索代码示例、文档和 API 参考
 */

import { z } from 'zod'
import { defineTool } from '../define'
import type { ToolResult } from '../../types'
import { EXA_MCP_CONFIG } from '../config'
import { buildCodesearchDescription } from './descriptions'

/**
 * API 配置常量
 */
const API_CONFIG = {
  /** 默认返回 token 数量 */
  DEFAULT_TOKENS: 5000,
  /** 请求超时时间（毫秒） */
  TIMEOUT: 30000,
} as const

/**
 * MCP 代码搜索请求接口
 */
interface McpCodeRequest {
  jsonrpc: string
  id: number
  method: string
  params: {
    name: string
    arguments: {
      query: string
      tokensNum: number
    }
  }
}

/**
 * MCP 代码搜索响应接口
 */
interface McpCodeResponse {
  jsonrpc: string
  result?: {
    content?: Array<{
      type: string
      text: string
    }>
  }
  error?: {
    code?: number
    message?: string
    data?: unknown
  }
}

/**
 * 构建 Exa MCP 请求 URL
 * 
 * @param toolNames 工具名称列表
 * @returns 完整的 MCP 请求 URL
 */
function buildExaMcpUrl(toolNames: readonly string[]): string {
  const url = new URL(EXA_MCP_CONFIG.MCP_PATH, EXA_MCP_CONFIG.BASE_URL)
  url.searchParams.set('tools', toolNames.join(','))
  return url.toString()
}

/**
 * 标准化代码搜索查询字符串
 * 
 * @param query 原始查询字符串
 * @returns 去除多余空格的标准化查询字符串
 */
function normalizeCodeSearchQuery(query: string): string {
  return query.trim().replace(/\s+/g, ' ')
}

/**
 * 从响应载荷中提取代码搜索文本内容
 * 
 * @param payload 响应载荷
 * @returns 提取的文本内容数组
 */
function extractCodeSearchTexts(payload: unknown): string[] {
  if (!payload || typeof payload !== 'object') return []
  const content = (payload as McpCodeResponse).result?.content
  if (!Array.isArray(content)) return []

  return content
    .map((item) => (item && typeof item.text === 'string' ? item.text.trim() : ''))
    .filter((text) => text.length > 0)
}

/**
 * 解析代码搜索响应文本
 * 
 * 支持两种响应格式：
 * 1. SSE（Server-Sent Events）流式响应
 * 2. JSON 完整响应
 * 
 * @param responseText 原始响应文本
 * @returns 解析结果，包含文本内容、响应格式和可能的 RPC 错误
 */
export function parseCodeSearchResponseText(responseText: string): {
  texts: string[]
  format: 'sse' | 'json' | 'unknown'
  rpcError?: { code?: number; message?: string; data?: unknown }
} {
  const normalized = responseText.trim()
  if (!normalized) {
    return { texts: [], format: 'unknown' }
  }

  let rpcError: { code?: number; message?: string; data?: unknown } | undefined
  const sseTexts: string[] = []
  // 尝试解析 SSE 格式
  for (const line of normalized.split('\n')) {
    if (!line.startsWith('data: ')) continue
    try {
      const parsed = JSON.parse(line.slice(6)) as McpCodeResponse
      if (parsed.error) {
        rpcError = parsed.error
        continue
      }
      sseTexts.push(...extractCodeSearchTexts(parsed))
    } catch {
      // 忽略格式错误的 SSE 块，继续扫描
    }
  }

  // 如果成功解析出 SSE 内容，返回 SSE 格式结果
  if (sseTexts.length > 0) {
    return { texts: sseTexts, format: 'sse', rpcError }
  }

  // 尝试解析 JSON 格式
  try {
    const parsed = JSON.parse(normalized) as McpCodeResponse
    if (parsed.error) {
      rpcError = parsed.error
    }
    const jsonTexts = extractCodeSearchTexts(parsed)
    if (jsonTexts.length > 0) {
      return { texts: jsonTexts, format: 'json', rpcError }
    }
  } catch {
    // 解析失败，返回 unknown 格式
  }

  return { texts: [], format: 'unknown', rpcError }
}

/**
 * 代码搜索工具定义
 * 
 * 使用 Exa Code API 搜索代码示例、文档和 API 参考
 */
export const codesearchTool = defineTool({
  id: 'codesearch',
  description: buildCodesearchDescription(),
  toolType: 'read',
  parameters: z.object({
    query: z.string().describe(
      '搜索查询词，用于查找 APIs、库和 SDK 的相关上下文。例如："React useState hook 示例"、"Python pandas 数据框过滤"、"Express.js 中间件"、"Next.js 部分预渲染配置"'
    ),
    tokensNum: z.number()
      .min(1000)
      .max(50000)
      .optional()
      .describe(
        '返回的 token 数量（1000-50000）。默认值为 5000。根据需要的上下文数量调整此值——聚焦查询使用较小值，全面文档使用较大值。'
      ),
  }),
  /**
   * 执行代码搜索
   * 
   * @param args 工具参数
   * @param ctx 工具执行上下文
   * @returns 搜索结果
   */
  execute: async (args, ctx): Promise<ToolResult> => {
    // 标准化查询字符串，去除多余空格
    const normalizedQuery = normalizeCodeSearchQuery(args.query)
    // 获取请求的 token 数量，默认为 5000
    const requestedTokens = args.tokensNum || API_CONFIG.DEFAULT_TOKENS

    // 更新元数据，显示搜索标题
    await ctx.metadata({ title: `代码搜索: ${normalizedQuery}` })

    // 构建 MCP 请求体
    const codeRequest: McpCodeRequest = {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: 'get_code_context_exa',
        arguments: {
          query: normalizedQuery,
          tokensNum: requestedTokens,
        },
      },
    }

    // 设置请求超时控制器
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), API_CONFIG.TIMEOUT)

    try {
      // 发送请求到 Exa MCP 服务
      const response = await fetch(buildExaMcpUrl(EXA_MCP_CONFIG.CODESEARCH_TOOLS), {
        method: 'POST',
        headers: {
          'accept': 'application/json, text/event-stream',
          'content-type': 'application/json',
        },
        body: JSON.stringify(codeRequest),
        signal: controller.signal,
      })

      // 清除超时定时器
      clearTimeout(timeoutId)

      // 处理 HTTP 错误
      if (!response.ok) {
        const errorText = await response.text()
        return {
          title: `代码搜索失败 (${response.status})`,
          output: `代码搜索错误: ${response.status} ${response.statusText}\n${errorText}`,
          metadata: { error: 'http_error', status: response.status },
        }
      }

      // 解析响应文本
      const responseText = await response.text()
      const parsed = parseCodeSearchResponseText(responseText)

      // 处理 RPC 错误
      if (parsed.rpcError) {
        const rpcMessage = [parsed.rpcError.code, parsed.rpcError.message].filter(Boolean).join(': ')
        return {
          title: '代码搜索失败',
          output: `代码搜索失败: ${rpcMessage || '未知的 Exa MCP 错误'}`,
          metadata: {
            error: 'rpc_error',
            errorCode: parsed.rpcError.code,
            errorMessage: parsed.rpcError.message,
            query: normalizedQuery,
            responseFormat: parsed.format,
          },
        }
      }

      // 处理成功结果
      if (parsed.texts.length > 0) {
        return {
          title: `代码搜索: ${normalizedQuery}`,
          output: parsed.texts.join('\n\n---\n\n'),
          metadata: {
            query: normalizedQuery,
            tokensNum: requestedTokens,
            resultCount: parsed.texts.length,
            responseFormat: parsed.format,
          },
        }
      }

      // 处理无结果情况
      return {
        title: `无搜索结果: ${normalizedQuery}`,
        output: '未找到代码片段或文档。请尝试使用不同的查询词，更具体地描述库或编程概念，或检查框架名称的拼写。',
        metadata: { query: normalizedQuery, resultCount: 0, responseFormat: parsed.format },
      }
    } catch (error) {
      // 清除超时定时器
      clearTimeout(timeoutId)

      // 处理超时错误
      if (error instanceof Error && error.name === 'AbortError') {
        return {
          title: '代码搜索超时',
          output: `代码搜索请求在 ${API_CONFIG.TIMEOUT / 1000} 秒后超时。请重试。`,
          metadata: { error: 'timeout', query: normalizedQuery },
        }
      }

      // 处理其他错误
      const message = error instanceof Error ? error.message : String(error)
      return {
        title: '代码搜索失败',
        output: `代码搜索失败: ${message}`,
        metadata: { error: message, query: normalizedQuery },
      }
    }
  },
})