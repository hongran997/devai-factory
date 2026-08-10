/**
 * OpenAgent 内置工具：edit
 * 文件编辑工具（精确替换）
 */

import { z } from "zod"
import * as fs from "fs/promises"
import { defineTool } from "../define"

export const editTool = defineTool({
  id: "edit",
  description:
    "编辑文件：在指定文件中查找 oldString（必须精确匹配），替换为 newString。replaceAll 为 true 时替换所有匹配，否则只替换第一处。",
  parameters: z.object({
    filePath: z.string().describe("要编辑的文件的绝对路径"),
    oldString: z.string().describe("要被替换的原文（必须与文件内容精确一致）"),
    newString: z.string().describe("替换成的新内容"),
    replaceAll: z.boolean().optional().describe("是否替换所有匹配处，默认 false 只替换第一处"),
  }),
  execute: async (args) => {
    try {
      const content = await fs.readFile(args.filePath, "utf-8")
      const count = content.split(args.oldString).length - 1
      if (count === 0) {
        return {
          title: "编辑失败",
          output: `未找到匹配的文本：${args.oldString.slice(0, 100)}`,
        }
      }
      const updated = args.replaceAll
        ? content.split(args.oldString).join(args.newString)
        : content.replace(args.oldString, args.newString)
      await fs.writeFile(args.filePath, updated, "utf-8")
      return {
        title: `编辑成功（替换 ${args.replaceAll ? count : 1} 处）`,
        output: `已更新 ${args.filePath}`,
      }
    } catch (error) {
      return {
        title: "编辑失败",
        output: error instanceof Error ? error.message : String(error),
      }
    }
  },
})
