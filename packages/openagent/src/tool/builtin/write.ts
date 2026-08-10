/**
 * OpenAgent 内置工具：write
 * 文件写入工具
 */

import { z } from "zod"
import * as fs from "fs/promises"
import * as path from "path"
import { defineTool } from "../define"

export const writeTool = defineTool({
  id: "write",
  description:
    "将内容写入指定文件。如果文件不存在会创建，父目录不存在也会自动创建。传入文件的绝对路径和要写入的完整内容。",
  parameters: z.object({
    filePath: z.string().describe("要写入的文件的绝对路径"),
    content: z.string().describe("要写入的文件内容"),
  }),
  execute: async (args) => {
    try {
      // 确保父目录存在（递归创建）
      await fs.mkdir(path.dirname(args.filePath), { recursive: true })
      await fs.writeFile(args.filePath, args.content, "utf-8")
      return {
        title: "写入成功",
        output: `已写入 ${args.filePath}（${Buffer.byteLength(args.content, "utf-8")} 字节）`,
      }
    } catch (error) {
      return {
        title: "写入失败",
        output: error instanceof Error ? error.message : String(error),
      }
    }
  },
})
