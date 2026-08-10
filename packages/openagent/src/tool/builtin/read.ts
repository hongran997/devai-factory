/**
 * OpenAgent 内置工具：read
 * 文件读取工具
 */

import { z } from "zod"
import * as fs from "fs/promises"
import { defineTool } from "../define"

export const readTool = defineTool({
  id: "read",
  description:
    "读取指定文件的文本内容。传入文件的绝对路径，可选 offset 指定起始行、limit 限制读取行数。用于查看源代码、配置等文件内容。",
  parameters: z.object({
    filePath: z.string().describe("要读取的文件的绝对路径"),
    offset: z.number().optional().describe("从第几行开始读（从 1 开始，默认 1）"),
    limit: z.number().optional().describe("最多读取多少行，默认全部"),
  }),
  execute: async (args) => {
    try {
      const content = await fs.readFile(args.filePath, "utf-8")
      const lines = content.split(/\r?\n/)
      const offset = args.offset ?? 1
      const limit = args.limit ?? lines.length
      const slice = lines.slice(offset - 1, offset - 1 + limit).join("\n")
      return {
        title: `读取成功（${lines.length} 行）`,
        output: slice,
      }
    } catch (error) {
      return {
        title: "读取失败",
        output: error instanceof Error ? error.message : String(error),
      }
    }
  },
})
