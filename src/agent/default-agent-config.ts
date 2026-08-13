/**
 * Agent 默认配置。
 *
 * @description 项目域的预置 Agent 定义（角色、描述、默认系统提示词与展示配置）。
 * 结构对齐 agent-swarms 的 src/app/modules/projects/default-agent-config.ts。
 */
import type { AgentRoleName } from "./agent-prompts"
import { DEFAULT_AGENT_PROMPTS } from "./agent-prompts"

/** Agent 配置 */
export interface AgentConfig {
  id: AgentRoleName
  name: string
  description: string
  systemPrompt: string
  icon: string
  color: string
  bgColor: string
  /** 是否为自定义 Agent（预设 Agent 为 false 或 undefined） */
  isCustom?: boolean
}

export const DEFAULT_AGENTS_CONFIG: AgentConfig[] = [
  {
    id: "TEAM_LEADER",
    name: "Team Leader",
    description: "统筹项目执行、协调各专业 Agent 的协作与任务拆解",
    systemPrompt: DEFAULT_AGENT_PROMPTS.TEAM_LEADER,
    icon: "UserCog",
    color: "text-blue-600",
    bgColor: "bg-blue-600/10",
  },
  {
    id: "DEVELOPER",
    name: "Developer",
    description: "按契约与测试实现生产代码",
    systemPrompt: DEFAULT_AGENT_PROMPTS.DEVELOPER,
    icon: "Code",
    color: "text-green-500",
    bgColor: "bg-green-500/10",
  },
  {
    id: "TESTER",
    name: "Tester",
    description: "设计、编写并运行测试，验证代码行为符合契约",
    systemPrompt: DEFAULT_AGENT_PROMPTS.TESTER,
    icon: "TestTube",
    color: "text-orange-500",
    bgColor: "bg-orange-500/10",
  },
]
