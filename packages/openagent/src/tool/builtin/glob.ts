/**
 * OpenAgent 内置工具：Glob
 * 文件模式搜索工具
 */

import { z } from 'zod'
import { defineTool } from '../define'
import { routeGlob } from '../router'
import { buildGlobDescription } from './descriptions'

export const globTool = defineTool({
  id: 'glob',
  description: buildGlobDescription(),
  toolType: 'read',
  parameters: z.object({
    pattern: z.string().describe('用于匹配文件的 glob 模式（例如："**/*.ts"）'),
    path: z.string().optional().describe('要搜索的目录。默认为当前工作目录。'),
    offset: z.number().int().min(0).optional().describe('结果偏移量，用于分页'),
    limit: z.number().int().min(0).optional().describe('返回的最大结果数。使用 0 表示从偏移量开始返回所有匹配项。'),
    sortBy: z.enum(['recent', 'path']).optional().describe('按修改时间或文件路径排序。默认为 "recent"。'),
  }),
  execute: async (args, ctx) => {
    return routeGlob(args, ctx)
  },
})