/**
 * OpenAgent Built-in Tool Descriptions
 * 内置工具描述收口
 */

/**
 * 构建 bash 描述。
 *
 * @description 统一命令执行工具说明。
 * @returns bash 的 description。
 */
export function buildBashDescription(): string {
  return `执行一条 bash 命令并返回输出。用于系统级操作。

重要规则：
  - 若没有用户明确要求，不允许使用 git reset --hard、git push -f 等强制指令。
  - 大多数命令默认超时时间为 **2 分钟**。
  - 对于长时间运行的命令（服务器、watch 进程、开发服务器等），在命令末尾加 '&' 以在后台运行。
  - 以 '&' 结尾的命令会立即返回，并返回预览 URL（如果适用）。
  - 常见的开发服务器命令（npm run dev、yarn start 等）会被自动检测并在后台运行。
  - 基于静默的自动后台化仅适用于被配置为允许该回退的非前台命令，并不会对每条静默命令都生效。
  - 当你**故意需要等待**时（如 sleep、轮询、限流延迟），请使用 'foreground: true'；前台执行会禁用基于静默的自动后台化。
  - 当前台命令超时或被中止时，runtime 会使用有界的 SIGTERM → SIGKILL → force-settle 终止流程，保证工具调用本身一定能收敛返回，即使子进程未能干净退出。
  - 进程清理在 OS 层面是尽力而为；这里的"收敛保证"指的是工具调用会返回，而不是承诺所有子孙进程都已退出。

## 超时规则

| 命令类型 | 最大超时 | 示例 |
|----------|---------|------|
| 普通命令（npm、git 等） | **2 分钟** | 超时上限 120000ms |
| **sleep** 命令 | **60 分钟** | sleep 3600（1 小时）允许 |

## sleep 超时建议

当使用 \`sleep\` 进行轮询或等待时：

| 任务复杂度 | 建议睡眠时长 | 示例 |
|-----------|------------|------|
| **简单**（API 轮询、文件检查） | 5-30 秒 | \`sleep 10\` |
| **中等**（构建、部署等待） | 30 秒 - 5 分钟 | \`sleep 120\`（2 分钟） |
| **复杂**（CI 流水线、长流程） | 5 - 60 分钟 | \`sleep 1800\`（30 分钟） |

示例：
  - 普通命令：npm install
  - 后台命令：npm run dev &
  - 后台命令：node server.js &
  - 短等待（sleep）：sleep 10（配合 foreground: true, timeout: 30000）
  - 长等待（sleep）：sleep 3600（配合 foreground: true, timeout: 3600000）
  - 在 Windows 上仍使用 sleep 进行等待，不要用 ping 替代 sleep。`
}

/**
 * 构建 codesearch 描述。
 *
 * @description 统一代码/文档搜索工具说明。
 * @returns codesearch 的 description。
 */
export function buildCodesearchDescription(): string {
  return `使用 Exa Code API 搜索编程任务的代码示例与文档。

该工具提供高质量的代码上下文，适用于：
- 库、SDK 和 API 文档
- 代码示例和编程模式
- 框架特定解决方案

使用说明：
- 可调整 token 数量（1000-50000），聚焦查询用较小值，全面文档用较大值
- 默认 5000 token，为大多数查询提供平衡的上下文
- 支持框架、库、API 和编程概念的查询

示例：
- "React useState hook 示例"
- "Python pandas 数据框过滤"
- "Express.js 中间件"
- "Next.js 部分预渲染配置"`
}

/**
 * 构建 read 描述。
 *
 * @description 统一文件读取工具说明。
 * @returns read 的 description。
 */
export function buildReadDescription(): string {
  return `读取文件内容。用于查看文件的内容。

使用说明：
- filePath：必须提供文件的绝对路径
- offset：可选，开始读取的行号（从0开始）
- limit：可选，要读取的行数，默认有上限限制

示例：
- 读取整个文件：{"filePath": "/path/to/file.txt"}
- 读取前100行：{"filePath": "/path/to/file.txt", "limit": 100}
- 从第50行开始读取50行：{"filePath": "/path/to/file.txt", "offset": 50, "limit": 50}`
}

/**
 * 构建 write 描述。
 *
 * @description 统一文件写入工具说明。
 * @returns write 的 description。
 */
export function buildWriteDescription(): string {
  return `写入文件内容。用于创建或覆盖文件。

使用说明：
- filePath：必须提供文件的绝对路径
- content：要写入文件的内容

注意事项：
- 如果文件不存在，会自动创建
- 如果文件已存在，会覆盖原有内容
- 会自动创建必要的父目录

示例：
- 创建新文件：{"filePath": "/path/to/file.txt", "content": "Hello World"}
- 覆盖现有文件：{"filePath": "/path/to/existing.txt", "content": "新内容"}`
}

/**
 * 构建 glob 描述。
 *
 * @description 统一文件模式搜索工具说明。
 * @returns glob 的 description。
 */
export function buildGlobDescription(): string {
  return `根据 glob 模式搜索文件。用于快速查找文件。

使用说明：
- pattern：glob 模式，支持通配符（如 "**/*.ts"）
- path：可选，搜索的起始目录，默认为当前工作目录
- offset：可选，结果偏移量，用于分页
- limit：可选，返回结果数量限制，0 表示返回所有匹配
- sortBy：可选，排序方式（"recent" 或 "path"），默认为 "recent"

glob 模式说明：
- **：匹配任意层级的目录
- *：匹配任意字符（不包括路径分隔符）
- ?：匹配单个字符
- []：匹配字符集合

示例：
- 查找所有 TypeScript 文件：{"pattern": "**/*.ts"}
- 查找 src 目录下的所有 JS 文件：{"pattern": "src/**/*.js"}
- 按路径排序并限制结果：{"pattern": "**/*.md", "sortBy": "path", "limit": 10}`
}

/**
 * 构建 grep 描述。
 *
 * @description 统一文件内容搜索工具说明。
 * @returns grep 的 description。
 */
export function buildGrepDescription(): string {
  return `在文件内容中搜索匹配的文本或正则表达式。用于查找代码片段或特定文本。

使用说明：
- pattern：要搜索的正则表达式模式（或字面文本，设置 isRegexp: false）
- path：可选，搜索的目录，默认为当前工作目录
- include：可选，文件模式过滤（如 "*.ts", "*.{ts,tsx}"）
- isRegexp：可选，是否为正则表达式，默认 true
- contextLines：可选，显示匹配项前后的上下文行数（类似 grep -C）
- beforeContext：可选，显示匹配项前的上下文行数（类似 grep -B）
- afterContext：可选，显示匹配项后的上下文行数（类似 grep -A）
- offset：可选，跳过前 N 个结果，默认 0
- limit：可选，返回结果数量限制，默认 250，设为 0 无限制
- outputMode：可选，输出模式
  - content：显示匹配的行内容
  - files/files_with_matches：仅显示文件名
  - count：显示每个文件的匹配计数

示例：
- 搜索所有文件中的 "function"：{"pattern": "function"}
- 仅搜索 TypeScript 文件：{"pattern": "import.*React", "include": "*.ts"}
- 显示上下文行：{"pattern": "TODO", "contextLines": 3}
- 仅返回文件名：{"pattern": "bug", "outputMode": "files"}`
}
