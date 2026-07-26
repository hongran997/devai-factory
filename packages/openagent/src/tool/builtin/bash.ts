/**
 * OpenAgent 内置工具：Bash
 * 命令执行工具
 */

import { z } from 'zod'
import { defineTool } from '../define'
import { routeBash } from '../router'
import { buildBashDescription } from './descriptions'

export const bashTool = defineTool({
  id: 'bash',
  description: buildBashDescription(),
  toolType: 'read',
  parameters: z.object({
    command: z.string().describe('要执行的 bash 命令'),
    workdir: z.string().optional().describe('执行命令的工作目录'),
    timeout: z.number().optional()
      .describe(`超时时间（毫秒）。默认：普通命令 120000（2 分钟），sleep 命令最高 3600000（60 分钟）。`),
    description: z.string().describe('对该命令作用的简短描述'),
    foreground: z.boolean().optional().describe(
      '强制命令在前台执行并等待完成，禁用自动后台化。' +
      '用于故意延迟（sleep）、轮询命令，或需要等待特定时长的场景。' +
      '默认：false（允许对长时间运行或无输出的命令进行自动后台化）。'
    ),
  }),
  execute: async (args, ctx) => {
    return routeBash(args, ctx)
  },
})
