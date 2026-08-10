/**
 * OpenAgent 内置工具：bash
 * 命令执行工具
 */

import { z } from "zod"
import { exec } from "child_process"
import { promisify } from "util"
import { defineTool } from "../define"

const execAsync = promisify(exec)

export const bashTool = defineTool({
  id: "bash",
  description:
    "在本地执行 shell 命令（Windows 下为 PowerShell 语法）。传入要执行的 command 和可选的 workdir（工作目录）、timeout（超时毫秒，默认 120000）。返回命令的标准输出与错误输出。",
  parameters: z.object({
    command: z.string().describe("要执行的 shell 命令"),
    workdir: z.string().optional().describe("命令执行的工作目录（绝对路径）"),
    timeout: z.number().optional().describe("超时毫秒数，默认 120000（2 分钟）"),
  }),
  execute: async (args, ctx) => {
    try {
      const { stdout, stderr } = await execAsync(args.command, {
        cwd: args.workdir ?? ctx.workingDirectory,
        timeout: args.timeout ?? 120000,
        maxBuffer: 10 * 1024 * 1024,
        // child_process.exec 在 Windows 默认用 cmd.exe，与工具描述不符，
        // 显式指定 PowerShell，让 ls / cat / pwd 等别名可用（对模型更友好）
        ...(process.platform === "win32" ? { shell: "powershell.exe" } : {}),
      })
      const output = [stdout, stderr].filter(Boolean).join("\n").trim()
      return {
        title: "命令执行完成",
        output: output || "（无输出）",
      }
    } catch (error) {
      const err = error as NodeJS.ErrnoException & { stdout?: string; stderr?: string }
      const detail = [err.stdout, err.stderr, err.message].filter(Boolean).join("\n").trim()
      return {
        title: "命令执行失败",
        output: detail || String(error),
      }
    }
  },
})
