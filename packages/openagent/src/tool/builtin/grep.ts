/**
 * OpenAgent 内置工具：Grep
 * 文件内容搜索工具
 *
 * 使用正则表达式在文件内容中搜索。
 */

import { z } from 'zod'
import { defineTool } from '../define'
import { routeGrep } from '../router'
import { buildGrepDescription } from './descriptions'

export const grepTool = defineTool({
  id: 'grep',
  description: buildGrepDescription(),
  toolType: 'read',
  parameters: z.object({
    pattern: z.string().describe('要在文件内容中搜索的正则表达式模式'),
    path: z.string().optional().describe('要搜索的目录。默认为当前工作目录。'),
    include: z.string().optional().describe('要包含的文件模式（例如："*.ts", "*.{ts,tsx}"）'),
    isRegexp: z.boolean().optional().describe('是否将模式视为正则表达式。默认为 true；设置为 false 表示字面文本搜索。'),
    contextLines: z.number().optional().describe('每个匹配项周围的上下文行数（类似 grep -C）'),
    beforeContext: z.number().optional().describe('每个匹配项之前的上下文行数（类似 grep -B）'),
    afterContext: z.number().optional().describe('每个匹配项之后的上下文行数（类似 grep -A）'),
    offset: z.number().optional().describe('分页前跳过前 N 个结果。默认为 0。'),
    limit: z.number().optional().describe('返回的最大结果数。默认为 250。需要时使用 0 表示无限制输出。'),
    outputMode: z.enum(['content', 'files', 'files_with_matches', 'count']).optional().describe('输出模式：content（匹配行），files/files_with_matches（仅文件名），count（每个文件的匹配计数）'),
  }),
  execute: async (args, ctx) => {
    return routeGrep(args, ctx)
  },
})