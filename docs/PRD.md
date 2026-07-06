# PRD：MCodeFine 多模型 Code Review Agent Team

## 1. 产品概述

### 1.1 产品名称

正式产品名：**MCodeFine**

备选名称：

- CodeReviewX
- ReviewMate
- DiffMind
- CodeGuard Agent
- RepoLens

### 1.2 产品定位

MCodeFine 是一个基于 **LangGraph Agent Team** 的多模型 Code Review 产品。

它可以嵌入开发者日常工作流，在 IDE、桌面端、浏览器插件、CLI、Git 平台中，对代码仓库、commit、branch、Pull Request、diff、staged changes 进行智能 code review。

产品支持接入多家模型厂商和本地模型，并允许主 agent 与不同 subagent 使用不同模型。系统会持续记录各模型、各 agent 在真实 review 场景下的表现，形成可量化的 review 质量报告，帮助用户选择最适合自己项目和预算的模型组合。

### 1.3 产品愿景

成为开发者和研发团队工作流中的 **AI Code Review Team**。

它不仅能帮用户发现代码问题，还能告诉用户：

- 哪些问题最值得修。
- 哪些建议可信度最高。
- 哪个模型 review 得最好。
- 哪种 agent 分工最适合当前项目。
- 这次改动的发布风险有多大。

### 1.4 一句话描述

**MCodeFine 是一个基于 LangGraph 的多模型 Code Review Agent Team，可以在 IDE、桌面端、浏览器和 CLI 中协同完成代码审查，并持续评估不同模型与不同 agent 角色在真实项目中的 review 质量。**

## 2. 背景与问题

### 2.1 当前 Code Review 的痛点

1. 人工 review 成本高  
   高质量 reviewer 稀缺，review 容易排队，影响交付效率。

2. Review 质量不稳定  
   不同 reviewer 关注点不同，有人偏架构，有人偏代码风格，有人偏业务逻辑，有人偏安全。

3. 大 PR 难 review  
   文件多、上下文复杂、调用链长，人工容易漏掉关键风险。

4. 个人开发者缺少第二双眼睛  
   提交前很难快速获得高质量反馈。

5. LLM 单模型 review 容易浅  
   单个模型既要理解上下文，又要找 bug、安全、性能、测试问题，容易注意力分散。

6. 模型效果不可量化  
   用户不知道 GPT、Claude、Gemini、DeepSeek、Qwen、本地模型到底哪个更适合 code review。

7. 使用入口割裂  
   用户可能在 IDE 写代码，在 GitHub 看 PR，在桌面端管理 repo，在 CI 中跑检查，需要统一能力层。

### 2.2 产品机会

随着 LLM 和 agent workflow 成熟，code review 可以从“单模型问答”升级为“多 agent 协同系统”。

MCodeFine 的核心机会是：

- 用 LangGraph 将 review 流程拆成多个专业 agent。
- 用不同模型处理不同 review 子任务。
- 用统一评测体系量化模型和 agent 的质量。
- 用多端产品形态嵌入真实开发流程。

## 3. 目标用户

### 3.1 个人开发者

典型场景：

- 在 VSCode / Cursor / PyCharm 中写代码。
- commit 前希望快速自查。
- 希望比较不同模型的 review 效果。
- 可能使用自己的 API Key 或本地模型。

核心诉求：

- 快速 review staged changes。
- 找出明显 bug 和风险。
- 控制模型成本。
- 不希望上传整个 repo。
- 能在 IDE 中直接看到 inline comment。

### 3.2 小型研发团队

典型场景：

- 使用 GitHub / GitLab 管理 PR。
- 人力有限，希望 AI 先做一轮初审。
- 希望团队统一 review 规则。

核心诉求：

- 自动 review PR。
- 标注高风险 issue。
- 生成 PR summary。
- 和 GitHub / GitLab / CI 集成。
- 保留 review 历史和反馈数据。

### 3.3 企业研发团队

典型场景：

- 有代码安全、隐私、合规要求。
- 可能使用私有模型、私有云、本地部署。
- 有权限、审计、团队管理诉求。

核心诉求：

- 支持内部模型。
- 代码不出内网。
- 可配置数据策略。
- 支持 SSO 和审计日志。
- 支持团队级模型质量评估。

## 4. 产品形态

MCodeFine 采用多入口、一套核心能力的设计。

### 4.1 CLI

CLI 是最基础的执行入口，也作为 IDE 插件、桌面端和 CI 的底层能力。

示例命令：

```bash
mcodefine review --staged
mcodefine review --commit HEAD~1..HEAD
mcodefine review --branch main...feature/foo
mcodefine review --repo .
mcodefine compare --models gpt-5,claude,gemini
mcodefine benchmark --dataset builtin
```

核心能力：

- 获取 git diff。
- 触发 LangGraph review workflow。
- 输出结构化 JSON / Markdown report。
- 支持模型配置。
- 支持 CI 集成。

### 4.2 IDE 插件

首批支持：

- VSCode
- Cursor
- PyCharm / JetBrains IDE

核心能力：

- Review 当前文件。
- Review 选中代码。
- Review staged changes。
- Review 当前 branch diff。
- 在 editor 中展示 inline issue。
- 在侧边栏展示 review summary。
- 一键接受、忽略、复制建议。
- 一键生成 commit 前 review report。

### 4.3 桌面端应用

目标平台：

- macOS
- Windows

后续可支持 Linux。

核心能力：

- 打开本地 repo。
- 管理 API Key 和模型配置。
- 管理 agent team 配置。
- 查看 review 历史。
- 多模型对比。
- 模型质量报告。
- 团队规则管理。
- 本地 benchmark。
- 本地数据与隐私策略设置。

桌面端是用户的主控台。

### 4.4 浏览器插件

首批支持：

- Chrome
- Edge

首批平台：

- GitHub

后续支持：

- GitLab
- Bitbucket
- Gitea

核心能力：

- 打开 GitHub PR 时识别 diff。
- 一键 review 当前 PR。
- 在页面侧边栏展示结果。
- 在 diff 行附近展示 inline comments。
- 支持生成 GitHub review comment。
- 支持模型对比。
- 可调用本地 desktop companion 或云端 API。

### 4.5 Git 平台 / CI 集成

后续支持：

- GitHub App
- GitLab Bot
- Bitbucket App
- GitHub Actions
- GitLab CI
- Jenkins

核心能力：

- PR 创建后自动 review。
- 根据 policy 阻断高风险 PR。
- 自动生成 review summary。
- 将 AI issue 转为 PR comment。
- 输出团队质量报告。

## 5. 核心功能

### 5.1 Review 对象

系统需要支持：

- 当前文件。
- 选中代码片段。
- staged changes。
- unstaged changes。
- 单个 commit。
- commit range。
- branch diff。
- Pull Request。
- 整个 repo。
- 指定目录 / 模块。

### 5.2 Review 模式

| 模式 | 说明 |
| --- | --- |
| Quick Review | 快速发现明显问题。 |
| Deep Review | 深度分析逻辑、架构、安全、性能。 |
| Security Review | 专注安全风险。 |
| Performance Review | 专注性能风险。 |
| Test Review | 检查测试缺失和测试质量。 |
| Architecture Review | 检查模块边界和设计风险。 |
| Style Review | 检查可读性、命名、风格一致性。 |
| Release Risk Review | 判断发布风险和回滚风险。 |

### 5.3 Review 输出

每条 issue 应该包含：

- issue id
- title
- severity
- category
- file path
- line number / diff hunk
- description
- risk explanation
- suggestion
- optional patch
- confidence
- source agent
- source model
- supporting context
- user feedback status

示例结构：

```json
{
  "id": "issue_001",
  "severity": "High",
  "category": "Bug",
  "file": "src/payment/checkout.ts",
  "line": 128,
  "title": "Potential null dereference",
  "description": "user.profile may be null when checkout is triggered from guest flow.",
  "risk": "This can cause checkout to fail for guest users.",
  "suggestion": "Add a guard before accessing user.profile.email.",
  "confidence": 0.86,
  "sourceAgent": "bug_reviewer",
  "sourceModel": "gpt-5"
}
```

### 5.4 Review 哲学与 Scoring Rubric

MCodeFine 采纳 Google Engineering Practices 的核心原则作为北极星：

> **A CL should be approved iff it improves the overall code health of the system, even if it isn't perfect.**

所有 agent 的 prompt 都以这句话为最终判据 —— 不追求完美，只问"改了这个问题，代码库是否变得更健康"。

#### 5.4.1 Severity Rubric

| 等级 | 定义 | 是否阻塞 merge |
| --- | --- | --- |
| critical | 会导致生产事故、数据丢失、安全漏洞、合规违规 | 必须修 |
| high | 会导致功能不正常、明显性能退化、用户可感知的错误 | 强烈建议修 |
| medium | 影响可维护性、可读性、有潜在风险但不会立刻出事 | 有时间就修 |
| low | 改了更好，不改也 OK；属于 nice-to-have | 否 |
| nit | 纯个人偏好或极小改进 | 否（默认不报，除非 mode=deep） |

#### 5.4.2 Confidence Rubric

| 分数 | 含义 |
| --- | --- |
| 0.9+ | 有明确证据（能指出具体行、能构造 failing case），几乎不可能是误报 |
| 0.7 - 0.9 | 大概率是问题，但可能有 agent 不知道的上下文 |
| 0.5 - 0.7 | 值得让 reviewer 看一眼，agent 自己也不完全确定 |
| < 0.5 | 不报出来，宁可漏报也不制造噪音 |

#### 5.4.3 Runtime 兜底

Judge Engine 在合并 issue 前会 **强制应用 rubric** —— 即使 specialist agent 没听 prompt，runtime 也会：

- 砍掉所有 `confidence < 0.5` 的 issue
- 砍掉 `severity = nit` 的 issue（除非 `mode = deep`）
- 按 severity 排序，同 severity 内按 confidence 降序
- 在 `summary.notes` 中告诉用户被砍了几个（保持 rubric 透明）

## 6. LangGraph Agent Team 设计

### 6.1 核心理念

MCodeFine 的 review 流程不是由单个模型完成，而是由多个 agent 协作完成。

系统使用 **LangGraph** 编排 review workflow：

- 主 agent 负责任务规划、调度、聚合。
- subagent 负责专项 review。
- 每个 agent 可以配置不同模型。
- agent 可以并行执行。
- workflow 可以根据 diff 内容动态分支。
- 每个 agent 的表现会被记录和评估。

### 6.2 Agent 角色

| Agent | 职责 | 推荐模型策略 |
| --- | --- | --- |
| Orchestrator Agent | 拆解任务、决定调用哪些 subagent、聚合流程。 | 强推理模型。 |
| Context Agent | 分析 repo、检索相关上下文、生成项目画像。 | 大上下文或低成本模型。 |
| Bug Review Agent | 检查逻辑 bug、边界条件、异常路径。 | 强代码推理模型。 |
| Security Agent | 检查注入、权限、secret、依赖风险。 | 强模型 + 安全规则。 |
| Performance Agent | 检查 N+1、重复计算、内存、并发风险。 | 中高能力模型。 |
| Test Agent | 检查测试缺失、测试质量、case 覆盖。 | 中等成本模型。 |
| Style Agent | 检查命名、可读性、规范一致性。 | 低成本模型。 |
| Architecture Agent | 检查模块边界、抽象、耦合、breaking change。 | 强推理模型。 |
| **DFX Agent** | **Reliability / Observability / Maintainability / Operability 四维生产就绪度审查。** | **强推理模型（判断需要工程 sense）。** |
| Patch Agent | 生成可应用 patch。 | 强代码生成模型。 |
| Judge Agent | 去重、校验、排序、裁定最终 issue。 | 强推理模型。 |

### 6.2.1 DFX Agent 详细边界

DFX（Design for X）Agent 的核心命题是：**LLM 时代实现功能已是基线，真正决定 coding 水平的是生产就绪度**。它覆盖其他 agent 不管的横切质量维度。

| 维度 | 关注点 |
| --- | --- |
| Reliability | 错误处理完整性、超时/重试/降级/熔断、幂等性、并发/竞态、事务边界、失败恢复路径。 |
| Observability | 关键路径 log/metric/trace 覆盖、error 可定位性、异常上报、变更可排障性。 |
| Maintainability | 命名达意、magic number、耦合度、抽象恰当性、可读性、注释解释 why、死代码、代码嗅觉。 |
| Operability | 配置管理、feature flag、健康检查、灰度/回滚安全性、部署可控性、运行时可调优。 |

**严格分工，避免与其他 agent 重叠**：

- Bug 类问题（null / 类型 / 边界）→ Bug Reviewer
- Security 类问题（注入 / 敏感信息）→ Security Reviewer
- Test 缺失 → Test Reviewer
- 纯 lint 级别建议不在 DFX 范围（DFX 只报告有工程价值的 quality 问题）

### 6.3 MVP Agent 范围

MVP 不需要一开始实现所有 agent。

第一版建议实现：

- Orchestrator Agent
- Context Agent
- Bug Review Agent
- Security Agent
- Test Agent
- **DFX Agent**（工程质量守门员，与其他 agent 严格分工）
- Judge Agent

后续再扩展：

- Performance Agent
- Style Agent
- Architecture Agent
- Patch Agent
- Dependency Agent
- Docs Agent
- Accessibility Agent
- Release Risk Agent

### 6.4 LangGraph Workflow

基础 workflow：

```text
Start
  |
  v
Load Review Target
  |
  v
Load Git Diff
  |
  v
Build Project Profile
  |
  v
Retrieve Context
  |
  v
Orchestrator Plan
  |
  v
Parallel Specialist Review
  |----------------------|
  | Bug Review Agent     |
  | Security Agent       |
  | Test Agent           |
  | Performance Agent    |
  | Architecture Agent   |
  |----------------------|
  |
  v
Normalize Issues
  |
  v
Judge / Deduplicate
  |
  v
Patch Suggestion
  |
  v
Final Report
```

### 6.5 动态调度规则

Orchestrator Agent 根据 diff 内容选择 subagent。

| Diff 类型 | 触发 Agent |
| --- | --- |
| auth / permission 代码 | Security Agent + Bug Agent |
| SQL / ORM / database 代码 | Security Agent + Performance Agent |
| public API / SDK 代码 | Architecture Agent + Test Agent |
| package lock / dependency | Dependency Agent + Security Agent |
| UI component | Style Agent + Accessibility Agent + Test Agent |
| CI / config 文件 | Config Agent + Security Agent |
| migration 文件 | Migration Agent + Release Risk Agent |
| 大规模重构 | Architecture Agent + Bug Agent + Test Agent |

### 6.6 Agent State

LangGraph state 建议包含：

```ts
type ReviewGraphState = {
  repoPath: string;

  reviewTarget: {
    type: "file" | "selection" | "staged" | "commit" | "branch" | "pr" | "repo";
    ref?: string;
  };

  diff: GitDiff;
  projectProfile: ProjectProfile;
  retrievedContext: RetrievedContext[];

  plan: ReviewPlan;

  agentResults: Record<string, AgentReviewResult>;

  normalizedIssues: ReviewIssue[];
  dedupedIssues: ReviewIssue[];

  finalReport: ReviewReport;

  metrics: {
    modelCalls: ModelCallMetric[];
    totalCost: number;
    totalLatencyMs: number;
  };
};
```

## 7. 多模型支持

### 7.1 支持模型厂商

首批建议支持：

- OpenAI
- Anthropic
- Google Gemini
- DeepSeek
- Qwen
- Moonshot / Kimi
- Mistral
- OpenRouter
- Ollama
- LM Studio

后续支持：

- Azure OpenAI
- AWS Bedrock
- Vertex AI
- 企业内部 OpenAI-compatible endpoint

### 7.2 模型配置

每个 provider 支持配置：

- provider name
- model name
- API key
- base URL
- context window
- max output tokens
- temperature
- timeout
- retry policy
- cost metadata
- 是否支持 streaming
- 是否支持 structured output
- 是否支持 tool calling

### 7.3 Agent 级模型配置

用户可以为不同 agent 配置不同模型。

示例：

```yaml
agents:
  orchestrator:
    provider: anthropic
    model: claude-sonnet

  context:
    provider: google
    model: gemini-pro

  bug_reviewer:
    provider: openai
    model: gpt-5

  security_reviewer:
    provider: openai
    model: gpt-5

  test_reviewer:
    provider: deepseek
    model: deepseek-chat

  judge:
    provider: anthropic
    model: claude-sonnet
```

### 7.4 模型组合模式

| 模式 | 说明 |
| --- | --- |
| Single Model | 所有 agent 使用同一个模型。 |
| Cost Saver | 普通 agent 用低成本模型，关键 agent 用强模型。 |
| Quality First | 主要 agent 全部使用强模型。 |
| Local Privacy | 全部使用 Ollama / LM Studio 本地模型。 |
| Hybrid Cloud Local | 本地模型预筛，云端模型复核。 |
| Ensemble | 多模型同时 review，再由 Judge Agent 聚合。 |
| Custom | 用户手动配置每个 agent。 |

### 7.5 模型路由策略

系统支持自动模型路由：

| 策略 | 说明 |
| --- | --- |
| Cheapest | 优先低成本。 |
| Fastest | 优先低延迟。 |
| Best Quality | 优先质量评分最高。 |
| Best for Agent | 根据 agent 类型选择历史表现最好的模型。 |
| Risk Based | 高风险代码使用强模型。 |
| Budget Based | 根据用户预算自动降级或升级。 |

## 8. Review 质量评测体系

### 8.1 评测目标

MCodeFine 不只输出 review 结果，还要评估：

- 哪个模型整体 review 最好。
- 哪个模型适合 bug review。
- 哪个模型适合 security review。
- 哪个 agent prompt 表现更稳定。
- 哪种模型组合性价比最高。
- 哪些 issue 被用户采纳。
- 哪些 issue 是误报。

### 8.2 质量指标

| 指标 | 含义 |
| --- | --- |
| Detection Rate | 发现真实问题的能力。 |
| False Positive Rate | 误报率。 |
| Actionability | 建议是否可执行。 |
| Severity Accuracy | 严重程度判断是否准确。 |
| Localization Accuracy | 是否定位到正确文件和行。 |
| Patch Quality | patch 是否正确可用。 |
| Context Awareness | 是否理解项目上下文。 |
| Consistency | 多次 review 是否稳定。 |
| Cost Efficiency | 单位成本发现有效问题数量。 |
| Latency | review 耗时。 |
| User Acceptance Rate | 用户采纳率。 |

### 8.3 评测数据来源

数据来源分三类：

1. 内置 benchmark dataset  
   包括公开 repo、bug fix commit、CVE 修复 diff、常见安全问题、测试缺失案例。

2. 用户反馈  
   用户可以对 issue 标记：
   - Helpful
   - False Positive
   - Not Relevant
   - Applied
   - Ignored
   - Duplicate

3. 团队历史 PR 数据  
   对比 AI review 结果与人工 review comment、后续 bug fix commit、线上 incident。

### 8.4 模型评分

综合评分示例：

```text
Review Quality Score =
0.30 * Detection Rate
+ 0.20 * Actionability
+ 0.15 * Low False Positive Rate
+ 0.10 * Localization Accuracy
+ 0.10 * Patch Quality
+ 0.05 * Context Awareness
+ 0.05 * Cost Efficiency
+ 0.05 * Latency
```

### 8.5 Agent 级评分

除了模型整体评分，还需要 agent 级评分：

| Agent | 核心评分 |
| --- | --- |
| Bug Agent | bug detection、false positive、localization。 |
| Security Agent | security finding accuracy、severity accuracy。 |
| Test Agent | missing test detection、test suggestion quality。 |
| Judge Agent | dedup accuracy、ranking accuracy。 |
| Patch Agent | patch correctness、apply success rate。 |

### 8.6 用户界面展示

桌面端展示：

- 模型排行榜。
- agent 表现排行榜。
- 不同模型组合对比。
- review 成本趋势。
- review 耗时趋势。
- 用户采纳率。
- 常见误报类型。
- 项目专属最佳模型推荐。

## 9. Repo Understanding

### 9.1 Project Profile

系统需要自动识别项目画像：

- 编程语言。
- framework。
- package manager。
- test framework。
- lint / format 配置。
- CI 配置。
- 目录结构。
- 关键模块。
- dependency graph。
- API schema。
- database schema。
- README / docs。

### 9.2 Context Retrieval

Review diff 时，需要自动检索相关上下文：

- 修改函数定义。
- 调用方。
- 被调用函数。
- 类型定义。
- 相关测试。
- 配置文件。
- 同目录代码风格。
- 最近相关 commit。
- 文档说明。

### 9.3 技术方式

可使用：

- git CLI。
- ripgrep。
- Tree-sitter。
- Language Server Protocol。
- AST parser。
- SQLite。
- local vector index。
- embedding retrieval。
- dependency graph analysis。

## 10. 隐私与安全

### 10.1 数据上传策略

用户可以选择：

| 策略 | 说明 |
| --- | --- |
| Diff Only | 只上传 diff。 |
| Diff + Context | 上传 diff 和检索出的相关上下文。 |
| Full File Context | 上传相关完整文件。 |
| Local Only | 仅使用本地模型，不上传代码。 |
| Custom Endpoint | 使用企业内部 endpoint。 |
| No Retention | 不保存 review 内容。 |

### 10.2 Secret Redaction

系统在发送模型前应自动检测并脱敏：

- API key。
- token。
- password。
- private key。
- database URL。
- cookie。
- credential config。

### 10.3 API Key 管理

桌面端本地管理 API Key：

- macOS Keychain。
- Windows Credential Manager。
- 本地加密存储。
- 不明文写入配置文件。

### 10.4 企业能力

企业版需要：

- 私有化部署。
- SSO。
- RBAC。
- audit log。
- 数据保留策略。
- 禁止外部模型。
- 内部模型白名单。
- 项目级安全策略。

## 11. 用户流程

### 11.1 IDE 中 review staged changes

1. 用户在 IDE 修改代码。
2. 用户点击 `Review Staged Changes`。
3. 插件调用本地 MCodeFine Core。
4. Core 获取 git diff。
5. Context Agent 检索上下文。
6. Orchestrator Agent 生成 review plan。
7. 多个 subagent 并行 review。
8. Judge Agent 聚合问题。
9. IDE 展示 inline comments 和 summary。
10. 用户标记 helpful / false positive / ignored。

### 11.2 GitHub PR 页面 review

1. 用户打开 GitHub PR。
2. 浏览器插件识别 diff。
3. 用户点击 `AI Review`。
4. 插件调用本地桌面端或云端 API。
5. Agent Team 执行 review。
6. 插件侧边栏展示结果。
7. 用户生成 PR review comment。
8. 用户可对 issue 反馈。

### 11.3 桌面端多模型对比

1. 用户打开本地 repo。
2. 选择 branch diff 或 commit range。
3. 选择多个模型组合。
4. 点击 `Compare Review`。
5. 系统并行执行多组 agent workflow。
6. 展示 issue overlap、独有发现、成本、延迟、质量评分。
7. 用户选择最佳组合保存为默认配置。

### 11.4 CI 自动 review

1. PR 创建或更新。
2. CI 调用 `mcodefine review --pr`。
3. 系统执行 review。
4. 输出 Markdown report。
5. 高风险 issue 写入 PR comment。
6. 如配置 policy，可阻断 merge。

## 12. MVP 范围

### 12.1 MVP 必须包含

第一版建议聚焦：

- CLI Core。
- VSCode 插件。
- Electron 桌面端基础版。
- LangGraph review runtime。
- staged changes review。
- commit range review。
- branch diff review。
- OpenAI / Anthropic / Gemini / OpenRouter / Ollama 支持。
- Agent 级模型配置。
- 基础 agent team：
  - Orchestrator。
  - Context。
  - Bug Reviewer。
  - Security Reviewer。
  - Test Reviewer。
  - Judge。
- 结构化 issue 输出。
- 本地 review 历史。
- 用户反馈标记。
- 基础模型对比报告。

### 12.2 MVP 暂不做

第一版不建议做：

- 完整 GitHub App。
- 完整浏览器插件生态。
- PyCharm 深度能力。
- 企业 SSO。
- 团队权限系统。
- 大规模云 benchmark 平台。
- 自动修复并提交代码。
- 完整私有化部署。
- 全语言 AST 深度支持。

### 12.3 MVP 成功指标

| 指标 | 目标 |
| --- | ---: |
| staged diff review 完成时间 | < 60 秒 |
| 结构化 issue 解析成功率 | > 95% |
| 单次 review 崩溃率 | < 1% |
| 用户认为 helpful 的 issue 占比 | > 40% |
| 误报反馈率 | 可被持续记录 |
| 支持 repo 规模 | 100k LOC 以内 |
| 支持模型厂商 | 至少 5 个 |
| agent 级模型切换 | 支持 |

## 13. 技术架构

### 13.1 总体架构

```text
IDE Plugin / Desktop App / Browser Extension / CLI
                |
                v
          MCodeFine Core
                |
  ---------------------------------
  | Git Adapter                   |
  | Repo Indexer                  |
  | Context Retriever             |
  | Model Provider Gateway        |
  | LangGraph Review Runtime      |
  | Evaluation Engine             |
  | Storage                       |
  ---------------------------------
                |
                v
 Model Providers / Local Models / Enterprise Endpoints
```

### 13.2 Core 模块

| 模块 | 说明 |
| --- | --- |
| Git Adapter | 获取 diff、commit、branch、PR 信息。 |
| Repo Indexer | 构建项目画像和索引。 |
| Context Retriever | 检索 review 相关上下文。 |
| Model Provider Gateway | 统一模型调用接口。 |
| LangGraph Runtime | 编排 agent workflow。 |
| Issue Normalizer | 将不同 agent 输出统一成结构化 issue。 |
| Judge Engine | 去重、排序、校验、合并。 |
| Evaluation Engine | 评估模型和 agent 质量。 |
| Storage | 保存配置、历史、反馈、指标。 |

### 13.3 技术选型建议

Core：

- TypeScript / Node.js。
- LangGraph.js。
- Zod for structured output validation。
- SQLite for local storage。
- git CLI。
- ripgrep。
- Tree-sitter。

桌面端：

- Electron：MVP 开发快，生态成熟。
- 后续可评估 Tauri。

IDE：

- VSCode Extension API。
- Cursor 兼容 VSCode 插件。
- JetBrains Plugin SDK 后续支持。

浏览器插件：

- Chrome Extension Manifest V3。
- Content Script。
- Side Panel API。

本地模型：

- Ollama。
- LM Studio。
- OpenAI-compatible endpoint。

## 14. 数据模型

### 14.1 Review Run

```ts
type ReviewRun = {
  id: string;
  repoPath: string;
  targetType: "staged" | "commit" | "branch" | "pr" | "repo";
  targetRef?: string;
  status: "running" | "completed" | "failed";
  startedAt: string;
  completedAt?: string;
  agentConfigId: string;
  totalCost: number;
  totalLatencyMs: number;
  issueCount: number;
};
```

### 14.2 Review Issue

```ts
type ReviewIssue = {
  id: string;
  runId: string;
  severity: "Critical" | "High" | "Medium" | "Low" | "Nit";
  category: "Bug" | "Security" | "Performance" | "Test" | "Style" | "Architecture";
  title: string;
  description: string;
  file: string;
  line?: number;
  suggestion: string;
  patch?: string;
  confidence: number;
  sourceAgent: string;
  sourceModel: string;
  feedback?: "helpful" | "false_positive" | "ignored" | "applied";
};
```

### 14.3 Model Metric

```ts
type ModelMetric = {
  provider: string;
  model: string;
  agentRole: string;
  calls: number;
  avgLatencyMs: number;
  totalCost: number;
  helpfulRate: number;
  falsePositiveRate: number;
  appliedRate: number;
};
```

## 15. 交互设计

### 15.1 IDE 插件

主要入口：

- Command Palette。
- Source Control 面板。
- Editor 右键菜单。
- Inline diagnostics。
- Review side panel。

核心界面：

- issue list。
- severity filter。
- agent / model source。
- apply suggestion。
- feedback button。
- review summary。

### 15.2 桌面端

主要页面：

- Repo Dashboard。
- New Review。
- Review Runs。
- Issue Detail。
- Model Compare。
- Agent Team Config。
- Benchmark。
- Settings。
- API Keys。
- Privacy。

### 15.3 浏览器插件

GitHub PR 页面：

- `AI Review` 按钮。
- side panel。
- inline annotations。
- model selector。
- copy summary。
- post comment。

## 16. Roadmap

### Phase 1：MVP

目标：完成本地 code review 闭环。

范围：

- CLI。
- VSCode 插件。
- Electron 桌面端基础版。
- LangGraph Agent Team。
- 多模型配置。
- staged / commit / branch review。
- 本地 review 历史。
- 用户反馈。

### Phase 2：多入口增强

目标：覆盖更多开发场景。

范围：

- Chrome 插件支持 GitHub PR。
- Cursor 优化。
- PyCharm 插件。
- Repo indexing 增强。
- 多模型对比 UI。
- agent 执行过程可视化。

### Phase 3：质量评测体系

目标：形成产品壁垒。

范围：

- benchmark dataset。
- model leaderboard。
- agent role leaderboard。
- 项目专属模型推荐。
- 自动模型路由。
- ensemble review。

### Phase 4：团队与企业

目标：商业化。

范围：

- GitHub App。
- GitLab integration。
- CI/CD review bot。
- team workspace。
- policy config。
- SSO。
- audit log。
- private deployment。
- enterprise model gateway。

## 17. 商业化

### Free

- CLI。
- 单用户。
- 自带 API Key。
- 基础 review。
- 有限历史记录。

### Pro

- 桌面端完整功能。
- 多模型对比。
- 本地 benchmark。
- 高级 repo indexing。
- 更多 IDE 插件。
- 无限 review 历史。

### Team

- 团队配置。
- PR bot。
- GitHub / GitLab 集成。
- 团队模型质量报告。
- 成员管理。
- 共享 review policy。

### Enterprise

- 私有化部署。
- 内部模型支持。
- SSO。
- audit log。
- 数据隔离。
- 合规策略。
- 专属支持。

## 18. 关键风险与应对

### 18.1 误报过多

应对：

- Judge Agent 复核。
- 用户反馈闭环。
- 项目级规则学习。
- severity 校准。
- 多模型交叉验证。

### 18.2 上下文不足

应对：

- Repo indexing。
- Context Agent。
- AST / LSP / dependency graph。
- git history retrieval。
- test file retrieval。

### 18.3 成本不可控

应对：

- 模型路由。
- cheap model 预筛。
- high-risk strong model 复核。
- token budget。
- diff chunking。
- context compression。

### 18.4 多端维护复杂

应对：

- 以 Core / CLI 为中心。
- IDE、桌面端、浏览器插件调用同一套 core API。
- UI 与 agent runtime 解耦。
- provider adapter 插件化。

### 18.5 隐私和安全顾虑

应对：

- Diff only 模式。
- Local only 模式。
- secret redaction。
- 自定义 endpoint。
- 企业私有化部署。

## 19. 推荐落地顺序

建议按这个顺序做：

1. 先做 `mcodefine-core`
   - git diff。
   - provider adapter。
   - LangGraph runtime。
   - structured issue output。

2. 再做 CLI
   - 让核心能力能被脚本、CI、IDE 调用。

3. 再做 VSCode 插件
   - 快速进入真实开发 workflow。
   - Cursor 顺带覆盖。

4. 再做桌面端
   - 配置管理。
   - review 历史。
   - 模型对比。
   - agent team 可视化。

5. 再做 Chrome 插件
   - 覆盖 GitHub PR 场景。

6. 最后做 GitHub App / Team / Enterprise
   - 进入团队协作和商业化阶段。

## 20. MVP 版本定义

### 20.1 MVP 版本目标

在本地仓库中，用户可以通过 CLI 或 VSCode 插件，对 staged changes / commit diff / branch diff 发起一次基于 LangGraph Agent Team 的多模型 code review，并获得结构化 issue、summary、模型成本、耗时和用户反馈记录。

### 20.2 MVP 交付物

- `mcodefine-core`
- `mcodefine-cli`
- VSCode extension
- Electron desktop basic
- local SQLite storage
- provider adapter
- LangGraph workflow
- basic model compare
- local config file
- issue feedback mechanism

### 20.3 MVP 不追求

- review 100% 正确。
- 支持所有语言。
- 支持所有 Git 平台。
- 完整企业协作。
- 自动修复所有问题。

MVP 的重点是证明：

**Agent Team + 多模型分工，确实能比单模型 review 更稳定、更可控、更可评估。**
