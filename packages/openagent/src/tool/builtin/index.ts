/**
 * OpenAgent 内置工具集合
 */

import { readTool } from "./read"
import { writeTool } from "./write"
import { editTool } from "./edit"
import { bashTool } from "./bash"

/** 全部内置工具 */
export const builtinTools = [readTool, writeTool, editTool, bashTool]
