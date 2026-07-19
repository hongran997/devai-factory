/**
 * 模型选择器 —— 根据任务复杂度自动选择合适的模型
 *
 * 要解决的问题：不同任务应该用不同模型。
 * 简单问题没必要用最强（最贵）模型。
 *
 * 为什么这样设计：
 * - 策略模式（Strategy Pattern）：选择逻辑可以替换
 * - 兜底策略（Fallback）：主模型失败时自动换备用模型
 * - 能力匹配（Capability Matching）：根据模型能力标签选择
 */
import type { ModelConfig, ModelCapability, TaskComplexity } from "./types"

/**
 * 选择模型的结果
 *
 * primary: 首选模型
 * fallback: 备用模型（主模型失败时使用）
 */
export interface ModelSelectionResult {
  primary: ModelConfig
  fallback?: ModelConfig
}

/**
 * 简单的模型选择器 —— 根据任务复杂度选模型
 *
 * 选择策略：
 * - simple → 用便宜/快速模型（gpt-3.5-turbo 级别）
 * - medium → 用中等模型（gpt-4 级别）
 * - complex → 用最强模型（gpt-4 或更强）
 *
 * 面试可以提：
 * - 这里可以用策略模式扩展（比如换成按 token 预算选）
 * - 也可以用工厂模式（根据配置动态创建不同的选择器）
 */
export class ModelSelector {
  /**
   * 根据复杂度选择模型
   *
   * @param complexity 任务复杂程度
   * @param preferredModel 用户偏好的模型（可选）
   * @returns 主模型 + 备用模型
   */
  select(
    complexity: TaskComplexity,
    preferredModel?: ModelConfig,
  ): ModelSelectionResult {
    // 如果有偏好模型，直接用它
    if (preferredModel) {
      return {
        primary: preferredModel,
        fallback: this.getFallbackForComplexity(complexity),
      }
    }

    // 根据复杂度选模型
    return this.selectByComplexity(complexity)
  }

  /**
   * 根据能力标签选模型
   *
   * 比如：需要 coding 能力 → 选支持 coding 的模型
   * 这是一个更智能的选择方式
   */
  selectByCapability(
    capability: ModelCapability,
    availableModels: ModelConfig[],
  ): ModelConfig | undefined {
    return availableModels.find(
      (m) => m.capabilities?.includes(capability),
    )
  }

  /**
   * 根据复杂度自动选择
   */
  private selectByComplexity(complexity: TaskComplexity): ModelSelectionResult {
    switch (complexity) {
      case "simple":
        return {
          primary: {
            providerId: "openai",
            modelId: "gpt-3.5-turbo",
            capabilities: ["fast", "cheap"],
          },
        }
      case "medium":
        return {
          primary: {
            providerId: "openai",
            modelId: "gpt-4",
            capabilities: ["reasoning", "coding"],
          },
          fallback: {
            providerId: "openai",
            modelId: "gpt-3.5-turbo",
            capabilities: ["fast", "cheap"],
          },
        }
      case "complex":
        return {
          primary: {
            providerId: "openai",
            modelId: "gpt-4",
            capabilities: ["reasoning", "coding", "vision"],
          },
          fallback: {
            providerId: "openai",
            modelId: "gpt-3.5-turbo",
            capabilities: ["fast"],
          },
        }
    }
  }

  /**
   * 根据复杂度获取备用模型
   */
  private getFallbackForComplexity(complexity: TaskComplexity): ModelConfig {
    switch (complexity) {
      case "simple":
      case "medium":
        return {
          providerId: "openai",
          modelId: "gpt-3.5-turbo",
          capabilities: ["fast", "cheap"],
        }
      case "complex":
        return {
          providerId: "openai",
          modelId: "gpt-3.5-turbo",
          capabilities: ["fast"],
        }
    }
  }
}
