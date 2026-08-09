---
name: gitlab-mr-generator
description: 根据当前分支与目标分支的 diff 生成 GitLab MR 标题和描述，并创建或更新当前分支到 release 的 GitLab MR（不提交、不推送、不合并、不自动合并）。适用于「创建 MR」「提 MR」「合并请求」「merge request」「生成 MR 内容」「帮我写 MR 描述」「提个从 X 合到 Y 的 MR」等场景。支持自定义目标分支，默认目标为 release。
---

# GitLab MR Generator（合并请求生成器）

## 1. 目的

根据当前分支相对于目标分支的 git diff，生成符合团队规范的 MR 标题和描述内容，并创建或更新当前分支到目标分支的 GitLab MR。

本技能不执行 commit、不执行 git push、不执行 merge、不设置 auto-merge。创建 / 更新 MR 仅允许通过已配置认证的 GitLab API / glab 完成；未提交或未 push 的内容只提醒用户确认，不自动处理。

## 2. 触发场景

用户表达以下含义时调用本技能：

- 「创建 MR」「提 MR」「提个 MR」「merge request」「合并请求」
- 「从 XXX 合到 YYY 的 MR」
- 「帮我写 MR 描述」「生成 MR 模板」（也按创建 / 更新 MR 流程处理，不再只输出文本）

## 3. 执行流程

### Step 1：确定分支

```bash
# 当前分支（source）
git branch --show-current

# 目标分支（target），优先级：
# 1. 用户明确指定的目标分支
# 2. 默认 release
```

若用户未指定目标分支，默认目标为 `release`。

### Step 2：收集变更信息

范围原则：MR / review 内容只包含“当前分支存在、目标分支尚未合入”的内容。目标分支上独有、但当前分支尚未同步的提交只作为分支状态背景，不得写入变更说明、影响范围、测试选择或 review 结论。

```bash
# 变更统计：只看从 merge-base 到当前 HEAD 的实际差异
git diff origin/<target>...HEAD --stat

# 具体 diff：MR / review 的唯一内容来源
git diff origin/<target>...HEAD

# 当前分支未合入目标分支的提交（不要使用无过滤的对称差异）
git log origin/<target>..HEAD --oneline

# 若需要排除等价 cherry-pick，使用 right-only 版本
git log --right-only --cherry-pick origin/<target>...HEAD --oneline
```

禁止使用 `git log origin/<target>...HEAD --oneline` 的完整对称差异直接生成内容；该命令会同时列出目标分支独有提交，容易把不属于当前 MR 的内容混入描述。

### Step 3：生成前强制验证（必须执行）

在输出 MR 标题和描述前，必须先执行验证流程。验证失败时，先报告失败项和关键信息，不生成“已完成验证”的 MR 内容。

必须执行项如下（按仓库实际脚本执行）：

```bash
# 1) 本地 build：根据当前系统选择命令
# Windows
bun run build:win

# macOS / Linux
bun run build:prod

# 2) prod 环境启动（先构建后启动，验证可成功启动）
bun run start:prod
```

必须检查改动的语法、代码规范和逻辑是否正确。优先使用仓库已有命令，例如：

```bash
# 语法 / 类型检查
bun run typecheck

# 代码规范
bun run lint

# 也可以按仓库实际情况使用合并检查命令
bun run check
```

选择性执行项如下：根据改动影响范围选择最相关的验证，不要求每次全量执行；若跳过，必须说明跳过原因。

```bash
# 单测：涉及业务逻辑、工具函数、状态管理、领域接口时执行
bun run test

# 冒烟测试：涉及前端页面、关键交互、构建产物或运行时链路时执行
bun run test:e2e e2e/dnd-kit-smoke-test.spec.ts

# 集成测试：涉及多领域协作、跨模块调用、数据流或外部适配时执行
bun run test:integration

# 核心流程验证：涉及核心用户路径或关键业务流程时选择对应 e2e
bun run test:e2e <核心流程用例>

# 异常场景验证：涉及错误处理、降级、兼容、边界输入时选择对应 e2e
bun run test:e2e <异常场景用例>
```

执行要求：

- 必须记录每一步命令、退出码、关键结果摘要
- build 与 prod 环境成功启动是必做门禁，不得因为改动小而跳过
- 语法、代码规范、逻辑正确性检查是必做门禁；若仓库缺少对应脚本，必须用等价方式检查并记录
- 执行 `bun run check` / `bun run lint` / `bun run typecheck` 失败时，必须判断并说明失败项是否为本次 MR 新增；优先对比目标分支基线、当前 diff 影响文件和失败文件路径。若无法确认基线，必须明确写「未确认是否新增」，不得笼统归类为既有问题
- 单测、冒烟、集成测试、核心流程验证、异常场景验证按改动影响范围选择性执行；未执行时必须说明判断依据
- 任一步失败都要在 MR 的「截图 / 日志 / 测试结果」中体现
- 仅当对应验证真实通过时，才能勾选「自测情况」对应项

### Step 4：分析变更并生成 MR 内容

根据 diff 内容分析：

1. **变更类型判定**：根据文件路径和变更内容判断属于 feature / bugfix / hotfix / refactor / docs / test / chore
2. **变更说明**：从 diff 中提取关键变更点，用简洁中文描述
3. **影响范围**：根据变更文件路径判断影响模块、是否涉及数据库 / 接口 / 配置 / 兼容性
4. **数据库变更**：检查是否有 prisma migration 或 SQL 文件变更
5. **配置变更**：检查是否有 .env / config / package.json scripts 等变更
6. **范围复核**：确认所有标题、描述、影响范围、测试选择和 review 结论都只来自 Step 2 的当前分支未合入内容

### Step 5：输出 MR 内容

输出格式固定为以下两部分：

#### MR 标题

格式：`<type>: <中文简述>`

- type 取值只能使用：feature / bugfix / hotfix / refactor / docs / test / chore
- 简述用中文，控制在 30 字以内
- 如果涉及多种类型，取主要类型

#### MR 描述

使用以下固定模板，根据实际变更填充：

```markdown
## 变更类型

- [ ] feature
- [ ] bugfix
- [ ] hotfix
- [ ] refactor
- [ ] docs
- [ ] test
- [ ] chore

## 关联需求 / 缺陷

- Matrix：<matrix id>--<需求/缺陷名称（未提供时填写 MR 标题）>

## 变更说明

1.
2.
3.

## 影响范围

- 影响模块：
- 是否影响数据库：
- 是否影响接口：
- 是否影响配置：
- 是否影响兼容性：

## 自测情况

- [ ] 已完成本地 build
- [ ] 已成功启动 prod 环境
- [ ] 已完成语法 / 代码规范 / 逻辑正确性检查
- [ ] 已按改动范围执行单元测试
- [ ] 已按改动范围执行冒烟测试
- [ ] 已按改动范围执行集成测试
- [ ] 已按改动范围验证核心流程
- [ ] 已按改动范围验证异常场景
- [ ] 已更新相关文档

## 数据库变更

- [ ] 无
- [ ] 有，SQL 如下：

## 配置变更

- 无
- 有，说明如下：

## 发布注意事项

- 是否需要灰度：
- 是否需要重启服务：
- 是否需要手动执行脚本：
- 是否需要通知其他团队：

## 截图 / 日志 / 测试结果

如果是前端页面或接口变更，请补充截图、请求示例或测试结果。
```

### Step 6：创建或更新 GitLab MR（不提交、不推送、不合并、不自动合并）

本技能触发后默认执行本步骤：生成 MR 标题和描述后，创建或更新当前分支到目标分支的 MR。不存在“只生成标题和描述不创建 MR”的分支。

创建 / 更新前必须确认工作区与远端状态，命令如下：
```bash
# 当前分支
git branch --show-current

# 目标分支：默认 release
git rev-parse --verify origin/release
# 未提交改动检查：只提醒用户确认，不 commit
git status --porcelain=v1 -uall

# 未 push commit 检查：只提醒用户确认，不 push
git log @{u}..HEAD --oneline

# 检查是否已有同 source / target 的打开 MR，避免重复创建
glab mr list --source-branch <source-branch> --target-branch <target-branch> --output json
```

如果存在未提交改动，停止并列出文件，说明这些内容不会进入 MR，提醒用户确认是否先处理或继续基于已提交内容创建 / 更新 MR；不要自动 commit。

如果当前分支没有 upstream，或存在未 push commit，停止并列出状态 / commit，说明这些提交不会进入远端 MR，提醒用户确认是否先建立远端分支 / push，或继续基于远端已有分支创建 / 更新 MR；不要自动 push。
如果已有同 source / target 的打开 MR，更新该 MR 的标题和描述：

```bash
glab mr update <mr-iid> \
  --title "<MR 标题>" \
  --description "<MR 描述>" \
  --yes
```

如果不存在打开的 MR，创建新 MR。不要使用 `--push`、`--fill`、`--auto-merge`、`--draft`（除非用户明确要求草稿），也不要执行 `glab mr merge`：
````bash
glab mr create \
  --source-branch <source-branch> \
  --target-branch <target-branch> \
  --title "<MR 标题>" \
  --description "<MR 描述>" \
  --yes
````
创建或更新成功后输出 MR URL、编号、状态和 source / target 分支，并明确说明未执行 commit、未执行 push、未执行 merge、未设置 auto-merge。
如果因为 GitLab token / glab 未配置导致失败，按以下方式引导用户配置：

```bash
glab auth login --hostname <gitlab-host> --api-protocol https --git-protocol ssh
glab auth status --hostname <gitlab-host>
```

令牌类型优先使用 Personal Access Token，最小需要 `api` 权限；建议同时勾选 `read_user`、`read_repository`。不要要求用户把 token 发到对话里；如果用户已经暴露 token，提醒其完成操作后吊销并重新生成。

## 4. 填充规则

### 4.1 变更类型

- **只输出匹配的类型**，不输出未勾选的类型行
- 根据实际变更内容判断，可多选
- bugfix：修复已知问题
- feature：新增功能
- hotfix：紧急修复
- refactor：重构，不改变外部行为
- docs：仅文档变更
- test：仅测试变更
- chore：**兜底类型**，仅当以上类型都不匹配时才选择（如纯构建脚本、CI 配置、依赖升级等）

### 4.2 关联需求 / 缺陷

- 若用户提供 matrix id 和名称，按 `<id>--<名称>` 填写，例如：`307986--【质培联动】技术刷取认证状态`
- 若用户只提供 matrix id 或只提供名称，保留用户提供的信息，不补猜缺失部分
- 若用户未提供 matrix 信息，填写本次生成的 MR 标题
- 不再输出 Issue / Jira / TAPD 链接占位

### 4.3 变更说明

- 不输出「请简要说明本次 MR 做了什么」等提示语，直接列出编号说明
- 每条说明独立成行，编号列出
- 用中文描述，简洁准确
- 突出「做了什么」而不是「改了哪个文件」

### 4.4 影响范围

- 影响模块：列出变更涉及的顶级目录或领域模块名
- 数据库：有 prisma migration 变更时为「是」，否则「否」
- 接口：有 API route 或 index.ts 对外签名变更时为「是」，否则「否」
- 配置：有 env / config / scripts 变更时为「是」并说明
- 兼容性：有破坏性变更时为「是」，否则「否」

### 4.5 自测情况

- 不再默认留空；应根据 Step 3 的真实执行结果打勾
- 对应项通过才勾选，未执行或失败保持未勾选
- build、prod 环境成功启动、语法 / 代码规范 / 逻辑正确性检查是必做项
- 单测、冒烟、集成测试、核心流程验证、异常场景验证是选择性项；仅当已按改动范围判断并执行时勾选
- 若用户要求“先验证后生成”，必须先执行验证再输出 MR

### 4.6 数据库变更

- 无 migration 文件变更时勾选「无」
- 有 migration 时勾选「有」并附上 migration SQL 内容摘要

### 4.7 配置变更

- 无配置文件变更时填「无」
- 有时列出具体变更项

### 4.8 发布注意事项

- 根据变更性质合理推断，不确定的填「否」或「无」
- 涉及构建产物变更时，「是否需要重启服务」填「是」

### 4.9 变更统计

在描述末尾附上 `git diff --stat` 的摘要，格式为：

```
变更统计：X 个文件，+Y / -Z 行
```

## 5. 输出要求

- MR 标题和描述用于创建或更新 GitLab MR；最终输出 MR URL、编号、状态、source / target 分支
- 如果存在未提交改动或未 push commit，先提醒用户确认，不自动 commit / push，也不继续创建或更新 MR
- 创建或更新成功后说明未执行 commit、未执行 push、未执行 merge、未设置 auto-merge
- 如果 diff 为空（当前分支与目标分支无差异），告知用户并停止
- 如果 diff 超过 2000 行，仍然生成，但在描述中注明变更规模较大
- 若执行了验证流程，在描述末尾追加「测试结果摘要」，按步骤列出通过/失败
- 如发现目标分支存在当前分支未同步的提交，只能在必要时单独提示“当前分支落后目标分支”，不得把这些提交写入 MR / review 内容

## 6. 禁止事项

- 禁止 force push
- 禁止执行 git commit 或 git push；未提交 / 未 push 内容只提醒用户确认
- 禁止执行 merge、auto-merge 或设置自动合并
- 禁止保留“只生成标题 / 内容不创建 MR”的流程；本技能触发后默认创建或更新 MR
- 禁止用 `glab mr create --push` 或 `glab mr create --fill` 创建 MR
- 禁止修改任何文件
- 禁止把目标分支独有提交、未纳入 `git diff origin/<target>...HEAD` 的内容写入 MR / review
- 禁止猜测关联的 Issue / Jira 链接；Matrix 信息未提供时使用 MR 标题作为「关联需求 / 缺陷」
- 禁止伪造自测情况
