/**
 * OpenAgent 内置工具：Read
 * 文件读取工具
 */

import { z } from 'zod'
import { defineTool } from '../define'
import { routeRead } from '../router'
import { READ_CONFIG } from '../config'
import { buildReadDescription } from './descriptions'

/**
 * Pipeline 执行器传入的 args 未经 Zod 校验；模型也可能使用 `path` 而非 `filePath`。
 */
function resolveReadToolFilePath(args: unknown): string | undefined {
  if (!args || typeof args !== 'object' || Array.isArray(args)) {
    return undefined
  }
  const o = args as Record<string, unknown>
  const fp = o.filePath
  const legacyPath = o.path
  if (typeof fp === 'string' && fp.trim().length > 0) {
    return fp
  }
  if (typeof legacyPath === 'string' && legacyPath.trim().length > 0) {
    return legacyPath
  }
  return undefined
}

export const readTool = defineTool({
  id: 'read',
  description: buildReadDescription(),
  toolType: 'read',
  parameters: z.object({
    filePath: z.string().describe('要读取的文件的绝对路径'),
    offset: z.number().optional().describe('开始读取的行号（从0开始）'),
    limit: z.number().optional().describe(`要读取的行数（默认为 ${READ_CONFIG.DEFAULT_LIMIT}）`),
  }),
  execute: async (args, ctx) => {
    const filePath = resolveReadToolFilePath(args)
    if (!filePath) {
      return {
        title: '读取失败',
        output:
          '缺少或为空的 `filePath` 参数。请使用 `filePath` 参数提供文件的绝对路径（某些模型会错误地发送 `path`，这也会被作为备用方案接受）。',
      }
    }
    const offset = typeof args.offset === 'number' ? args.offset : undefined
    const limit = typeof args.limit === 'number' ? args.limit : undefined
    return routeRead({ filePath, offset, limit }, ctx)
  },
})