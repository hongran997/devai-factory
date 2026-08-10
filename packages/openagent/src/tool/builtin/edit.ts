/**
 * OpenAgent 内置工具：edit
 * 文件编辑工具（精确替换）
 */

import { z } from "zod"
import * as fs from "fs/promises"
import { defineTool } from "../define"
import { resolvePath } from "./resolve-path"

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
  execute: async (args, ctx) => {
    try {
      // 相对路径以工作目录为基准，避免按进程 cwd 找错文件
      const filePath = resolvePath(args.filePath, ctx.workingDirectory)
      const content = await fs.readFile(filePath, "utf-8")
      // Windows 文件多为 CRLF（\r\n），模型给的 oldString 通常是 LF（\n）。
      // 先把文件内容与查找串都归一化成 LF 再匹配，替换后再恢复原行尾风格，
      // 避免"明明一样却匹配不上"或误改整个文件的换行符。
      const isCrlf = content.includes("\r\n")
      const normalized = content.replace(/\r\n/g, "\n")
      const normOld = args.oldString.replace(/\r\n/g, "\n")
      const normNew = args.newString.replace(/\r\n/g, "\n")

      const count = normalized.split(normOld).length - 1
      if (count === 0) {
        return {
          title: "编辑失败",
          output: `未找到匹配的文本：${args.oldString.slice(0, 100)}`,
        }
      }
      const updated = args.replaceAll
        ? normalized.split(normOld).join(normNew)
        : normalized.replace(normOld, normNew)
      const final = isCrlf ? updated.replace(/\n/g, "\r\n") : updated
      await fs.writeFile(filePath, final, "utf-8")
      return {
        title: `编辑成功（替换 ${args.replaceAll ? count : 1} 处）`,
        output: `已更新 ${filePath}`,
      }
    } catch (error) {
      return {
        title: "编辑失败",
        output: error instanceof Error ? error.message : String(error),
      }
    }
  },
})
