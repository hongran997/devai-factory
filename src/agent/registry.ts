/**
 * Agent 注册表 —— 负责 Agent 的存储和查找
 *
 * 要解决的问题：定义好的 Agent 放在哪？怎么取出来用？
 *
 * 为什么这样设计：
 * - 用 Map 做内存存储，简单直接，适合初学者理解
 * - 把"存"和"取"封装成 registry 模式，
 *   以后想换成数据库存储只需要改这一个文件
 * - 预设了几个常用 Agent，方便测试
 */
import type { AgentRuntimeConfig } from "./types"

/**
 * Agent 注册表类
 *
 * 面试可以提：
 * - 这里用了 Repository 模式（仓储模式）
 * - 当前是内存实现，可以无缝切换到数据库实现
 * - 因为依赖的是 AgentRuntimeConfig 接口，不是具体实现
 */
export class AgentRegistry {
  /** 内部存储，key=Agent名字，value=Agent配置 */
  private agents: Map<string, AgentRuntimeConfig> = new Map()

  /**
   * 注册一个新的 Agent
   * 如果名字已存在会覆盖，调用前注意检查
   */
  register(config: AgentRuntimeConfig): void {
    this.agents.set(config.name, config)
  }

  /**
   * 根据名字查找 Agent
   * 返回 undefined 表示没找到
   */
  get(name: string): AgentRuntimeConfig | undefined {
    return this.agents.get(name)
  }

  /**
   * 列出所有已注册的 Agent
   * 返回数组，方便前端渲染列表
   */
  list(): AgentRuntimeConfig[] {
    return Array.from(this.agents.values())
  }

  /**
   * 删除指定 Agent
   * 返回 true 表示删除成功，false 表示没找到
   */
  remove(name: string): boolean {
    return this.agents.delete(name)
  }

  /**
   * 清空所有 Agent
   * 主要用于测试
   */
  clear(): void {
    this.agents.clear()
  }
}

/**
 * 创建一个包含常用预设 Agent 的注册表
 *
 * 预设了 3 个 Agent：
 * 1. assistant —— 通用助手，适合日常对话
 * 2. code-reviewer —— 代码审查员，用强模型 + 低温
 * 3. fast-helper —— 快速助手，用低成本模型
 *
 * 为什么预设这 3 个？
 * 覆盖了最常见的三种使用场景：
 * - 通用（assistant）
 * - 专业（code-reviewer，需要高准确性）
 * - 快速（fast-helper，需要低成本）
 */
export function createDefaultRegistry(): AgentRegistry {
  const registry = new AgentRegistry()

  registry.register({
    name: "assistant",
    role: "你是一个有用的AI助手，请帮助用户解决问题。",
    model: {
      providerId: "openai",
      modelId: "gpt-4",
      capabilities: ["reasoning", "coding"],
    },
    temperature: 0.7,
  })

  registry.register({
    name: "code-reviewer",
    role: "你是资深代码审查员，仔细检查代码中的bug和安全隐患。",
    model: {
      providerId: "openai",
      modelId: "gpt-4",
      capabilities: ["reasoning", "coding"],
    },
    temperature: 0.1, // 低温，更保守准确
  })

  registry.register({
    name: "fast-helper",
    role: "你是一个快速响应助手，擅长回答简单问题。",
    model: {
      providerId: "openai",
      modelId: "gpt-3.5-turbo",
      capabilities: ["fast", "cheap"],
    },
    temperature: 0.8,
  })

  return registry
}
