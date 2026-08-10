/**
 * 工具路径解析辅助
 *
 * @description 文件类工具（read/write/edit）收到模型给的路径时，统一按此解析：
 * - 绝对路径：直接使用
 * - 相对路径：以工作目录（ctx.workingDirectory）为基准拼接，
 *   避免依赖进程 cwd 导致"在错误目录找文件"（模型在委派场景下容易给出相对路径）
 */

import * as path from "path"

export function resolvePath(rawPath: string, workingDirectory?: string): string {
  return path.isAbsolute(rawPath)
    ? rawPath
    : path.resolve(workingDirectory ?? process.cwd(), rawPath)
}
