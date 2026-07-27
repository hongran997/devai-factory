/**
 * OpenAgent 内置工具：Write
 * 文件写入工具
 */

import { z } from 'zod'
import { defineTool } from '../define'
import { routeWrite } from '../router'
import { buildWriteDescription } from './descriptions'

export const writeTool = defineTool({
  id: 'write',
  description: buildWriteDescription(),
  toolType: 'write',
  parameters: z.object({
    filePath: z.string().describe('要写入的文件的绝对路径'),
    content: z.string().describe('要写入文件的内容'),
  }),
  execute: async (args, ctx) => {
    return routeWrite(args, ctx)
  },
})