/**
 * Agent 注册表 —— 负责 Agent 的存储和查找
 *
 * 要解决的问题：定义好的 Agent 放在哪？怎么取出来用？
 *
 * 为什么这样设计：
 * - 用 Map 做内存存储，简单直接，适合初学者理解
 * - 把"存"和"取"封装成 registry 模式，
 *   以后想换成数据库存储只需要改这一个文件
 * - 预设角色来自 DEFAULT_AGENTS_CONFIG（Team Leader / Developer），方便测试
 */
import type { AgentRuntimeConfig } from "./types"
import { DEFAULT_AGENTS_CONFIG } from "./default-agent-config"

/**
 * 默认运行时模型配置。
 *
 * 接入 registry 时给角色统一绑定一个默认模型；
 * 后续可按角色 / 任务复杂度细化（见 model-selector.ts）。
 */
const DEFAULT_MODEL: AgentRuntimeConfig["model"] = {
  providerId: "openai",
  modelId: "gpt-4",
  capabilities: ["reasoning", "coding"],
}

/**
 * 把预置 Agent 展示配置（AgentConfig）转成运行时配置（AgentRuntimeConfig）。
 *
 * - name 使用角色标识（id），与 agent-swarms 的 AgentRoleName 对应
 * - role 直接复用角色的 systemPrompt
 */
function toRuntimeConfig(config: (typeof DEFAULT_AGENTS_CONFIG)[number]): AgentRuntimeConfig {
  return {
    name: config.id,
    role: config.systemPrompt,
    model: DEFAULT_MODEL,
  }
}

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
 * 创建一个包含预置 Agent 角色的注册表
 *
 * 预置角色来自 DEFAULT_AGENTS_CONFIG：
 * 1. TEAM_LEADER —— 团队负责人，负责拆解任务并委派给各专业 Agent
 * 2. DEVELOPER —— 开发者，负责按契约与测试实现生产代码
 *
 * 角色定义（含 systemPrompt）维护在 default-agent-config.ts / agent-prompts.ts，
 * 这里只负责注册，不重复维护角色内容。
 */
export function createDefaultRegistry(): AgentRegistry {
  const registry = new AgentRegistry()

  for (const config of DEFAULT_AGENTS_CONFIG) {
    registry.register(toRuntimeConfig(config))
  }

  return registry
}
