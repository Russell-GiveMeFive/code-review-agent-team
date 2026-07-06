# 技术设计文档：MCodeFine

## 1. 文档目标

本文档用于把 [PRD](PRD.md) 中的产品设想拆成可落地的工程方案。

MCodeFine 的技术目标是：构建一个可复用的本地核心能力层，让 CLI、IDE 插件、桌面端、浏览器插件、Git 平台集成都能调用同一套 Code Review Agent Team Runtime。

第一阶段以 MVP 为目标，优先实现：

- 本地 repo / staged changes / commit diff / branch diff review。
- 基于 LangGraph 的 Agent Team workflow。
- 多模型 provider adapter。
- Agent 级模型配置。
- 结构化 issue 输出。
- 本地 SQLite 存储 review 历史、配置和反馈。
- CLI 与 VSCode 插件作为首批入口。

## 2. 总体架构

```text
                    用户入口层
  ------------------------------------------------
  | CLI | VSCode/Cursor 插件 | Desktop | Browser |
  ------------------------------------------------
                         |
                         v
                 MCodeFine Local API
                         |
                         v
                  MCodeFine Core
  ------------------------------------------------
  | Git Adapter                                   |
  | Repo Analyzer / Indexer                       |
  | Context Retriever                             |
  | Secret Redactor                               |
  | Model Provider Gateway                        |
  | LangGraph Review Runtime                      |
  | Issue Normalizer / Judge Engine               |
  | Evaluation Engine                             |
  | Storage                                       |
  ------------------------------------------------
                         |
                         v
  ------------------------------------------------
  | OpenAI | Anthropic | Gemini | OpenRouter      |
  | DeepSeek | Qwen | Ollama | LM Studio | Custom |
  ------------------------------------------------
```

### 2.1 核心设计原则

- **Core 优先**：所有产品入口都调用同一套 core，避免多端重复实现 review 逻辑。
- **本地优先**：MVP 默认在用户本机运行，先解决个人开发者和小团队的本地 workflow。
- **模型可插拔**：所有模型调用走统一 provider adapter。
- **Agent 可配置**：每个 agent role 可以绑定不同 provider、model、prompt、token budget。
- **结构化输出**：review 结果必须落到稳定 schema，方便 IDE 展示、CI 消费、质量评测。
- **隐私可控**：所有发送给模型的内容必须经过 context budget、secret redaction、上传策略约束。

## 3. 推荐 Monorepo 结构

```text
mcodefine/
  apps/
    cli/
    desktop/
    vscode-extension/
    browser-extension/

  packages/
    core/
    langgraph-runtime/
    model-gateway/
    git-adapter/
    repo-analyzer/
    context-retriever/
    issue-schema/
    storage/
    evaluator/
    shared/

  configs/
    default-agents.yaml
    default-models.yaml
    review-rules.yaml

  docs/
    PRD.md
    TECHNICAL_DESIGN.md

  examples/
    sample-repo/
    sample-reports/

  scripts/
    dev.ts
    benchmark.ts
```

### 3.1 apps

| 目录 | 说明 |
| --- | --- |
| `apps/cli` | `mcodefine` 命令行入口，调用 core。 |
| `apps/desktop` | Electron 桌面端，负责配置、历史、模型对比、可视化。 |
| `apps/vscode-extension` | VSCode / Cursor 插件，展示 inline diagnostics 与 review panel。 |
| `apps/browser-extension` | Chrome / Edge 插件，后续支持 GitHub PR 页面 review。 |

### 3.2 packages

| 目录 | 说明 |
| --- | --- |
| `packages/core` | 对外暴露核心 review API，编排各模块。 |
| `packages/langgraph-runtime` | LangGraph workflow、nodes、state、agent registry。 |
| `packages/model-gateway` | 多模型 provider adapter、计费、重试、限流。 |
| `packages/git-adapter` | 获取 diff、commit、branch、repo metadata。 |
| `packages/repo-analyzer` | 项目画像、语言识别、依赖识别、配置识别。 |
| `packages/context-retriever` | 根据 diff 检索相关文件、测试、类型、调用关系。 |
| `packages/issue-schema` | ReviewIssue、ReviewRun、AgentResult 等类型与 Zod schema。 |
| `packages/storage` | SQLite schema、DAO、迁移脚本。 |
| `packages/evaluator` | 模型质量、agent 质量、用户反馈统计。 |
| `packages/shared` | 通用工具、日志、错误类型、配置读取。 |

## 4. 技术选型

### 4.1 语言与运行时

- **TypeScript / Node.js**：MVP 主语言，方便复用到 CLI、VSCode 插件、Electron。
- **LangGraph.js**：实现 Agent Team workflow。
- **Zod**：结构化输出校验、配置校验、API schema。
- **SQLite**：本地配置、历史、反馈、指标存储。
- **pnpm workspace**：管理 monorepo。
- **tsup / tsx**：构建与开发运行。

### 4.2 桌面端

MVP 建议用 **Electron**：

- 与 Node.js / TypeScript 生态贴合。
- 和 VSCode extension / CLI 共享代码更容易。
- 跨 macOS、Windows 更快落地。

后续可以评估 Tauri，但不建议 MVP 一开始就引入 Rust 复杂度。

### 4.3 Repo 分析工具

- `git` CLI：获取 diff、commit、branch、status、merge-base。
- `ripgrep`：快速搜索相关上下文。
- `tree-sitter`：后续做 AST 分析和语言感知。
- LSP：后续用于引用查找、定义跳转、类型信息。

## 5. Core API 设计

### 5.1 Core 对外接口

`packages/core` 对外提供稳定 API：

```ts
export type ReviewRequest = {
  repoPath: string;
  target:
    | { type: "staged" }
    | { type: "unstaged" }
    | { type: "commit"; ref: string }
    | { type: "range"; from: string; to: string }
    | { type: "branch"; base: string; head: string }
    | { type: "file"; path: string }
    | { type: "selection"; path: string; startLine: number; endLine: number };
  mode: "quick" | "deep" | "security" | "test" | "architecture";
  agentConfigId?: string;
  privacyPolicy?: "diff_only" | "diff_plus_context" | "local_only";
  output?: "json" | "markdown";
};

export type ReviewResponse = {
  runId: string;
  summary: ReviewSummary;
  issues: ReviewIssue[];
  metrics: ReviewMetrics;
};

export async function runReview(request: ReviewRequest): Promise<ReviewResponse>;
```

### 5.2 Core 执行流程

```text
runReview(request)
  -> validate request
  -> load config
  -> resolve review target
  -> load git diff
  -> build project profile
  -> retrieve context
  -> redact secrets
  -> run LangGraph workflow
  -> normalize issues
  -> persist review run
  -> return response
```

## 6. LangGraph Runtime 设计

### 6.1 Graph State

```ts
export type ReviewGraphState = {
  repoPath: string;
  target: ReviewTarget;
  mode: ReviewMode;

  diff: GitDiff;
  projectProfile: ProjectProfile;
  retrievedContext: RetrievedContext[];
  redactedPayload: ReviewPayload;

  plan?: ReviewPlan;
  agentResults: Record<string, AgentReviewResult>;

  rawIssues: ReviewIssue[];
  normalizedIssues: ReviewIssue[];
  dedupedIssues: ReviewIssue[];

  finalReport?: ReviewReport;

  metrics: {
    modelCalls: ModelCallMetric[];
    nodeTimings: NodeTiming[];
    totalCost: number;
    totalLatencyMs: number;
  };

  errors: ReviewRuntimeError[];
};
```

### 6.2 MVP Graph Nodes

```text
load_target
  -> load_diff
  -> build_project_profile
  -> retrieve_context
  -> redact_secrets
  -> orchestrator_plan
  -> parallel_specialists
      -> bug_review
      -> security_review
      -> test_review
  -> normalize_issues
  -> judge_issues
  -> build_final_report
  -> persist_run
```

### 6.3 Agent 职责

| Agent | 输入 | 输出 |
| --- | --- | --- |
| Orchestrator | diff、projectProfile、mode | ReviewPlan，决定调用哪些 specialist。 |
| Context Agent | diff、repo metadata | retrievedContext。MVP 可先用规则检索，不一定调用模型。 |
| Bug Reviewer | diff + context | bug 类 issues。 |
| Security Reviewer | diff + context + security checklist | security 类 issues。 |
| Test Reviewer | diff + related tests | test 类 issues。 |
| Judge Agent | 所有 raw issues | 去重、降噪、排序后的 issues。 |

### 6.4 并行策略

MVP 中 `bug_review`、`security_review`、`test_review` 可以并行执行。

并行节点失败策略：

- 单个 specialist 失败，不中断整次 review。
- 失败信息写入 `errors`。
- Final report 中展示“部分 agent 执行失败”。
- Judge Agent 只处理成功 agent 的结果。

### 6.5 动态调度

Orchestrator 输出 `ReviewPlan`：

```ts
type ReviewPlan = {
  selectedAgents: Array<"bug" | "security" | "test" | "performance" | "architecture">;
  riskHints: string[];
  contextNeeds: string[];
  tokenBudget: {
    total: number;
    perAgent: Record<string, number>;
  };
};
```

MVP 可以先用规则调度：

- 修改 `auth`、`permission`、`token`、`session` 相关文件时启用 Security Agent。
- 修改 `test`、`spec`、`__tests__` 相关文件时启用 Test Agent。
- 其他情况默认启用 Bug + Test。

后续再让 Orchestrator LLM 动态生成 plan。

## 7. Model Provider Gateway

### 7.1 Provider 抽象

```ts
export interface ModelProvider {
  name: string;
  invoke(request: ModelInvokeRequest): Promise<ModelInvokeResponse>;
  stream?(request: ModelInvokeRequest): AsyncIterable<ModelStreamEvent>;
  getModelInfo(model: string): ModelInfo;
}
```

### 7.2 ModelInvokeRequest

```ts
type ModelInvokeRequest = {
  provider: string;
  model: string;
  messages: ChatMessage[];
  temperature?: number;
  maxOutputTokens?: number;
  responseFormat?: "text" | "json_schema";
  jsonSchema?: unknown;
  timeoutMs?: number;
  metadata: {
    runId: string;
    agentRole: string;
    nodeName: string;
  };
};
```

### 7.3 MVP Provider

第一批建议实现：

- OpenAI-compatible adapter：覆盖 OpenAI、OpenRouter、DeepSeek、Qwen、LM Studio。
- Anthropic adapter。
- Gemini adapter。
- Ollama adapter。

Provider Gateway 统一负责：

- API key 读取。
- base URL。
- timeout。
- retry。
- structured output。
- token 统计。
- cost 估算。
- 错误标准化。

### 7.4 Agent 级模型配置

配置示例：

```yaml
agents:
  orchestrator:
    provider: anthropic
    model: claude-sonnet
    temperature: 0.1
    maxOutputTokens: 2000

  bug_reviewer:
    provider: openai
    model: gpt-5
    temperature: 0.1
    maxOutputTokens: 3000

  security_reviewer:
    provider: openrouter
    model: anthropic/claude-sonnet
    temperature: 0.1
    maxOutputTokens: 3000

  test_reviewer:
    provider: ollama
    model: qwen2.5-coder
    temperature: 0.1
    maxOutputTokens: 2000

  judge:
    provider: openai
    model: gpt-5
    temperature: 0
    maxOutputTokens: 3000
```

## 8. Git Adapter 设计

### 8.1 能力范围

```ts
export interface GitAdapter {
  getRepoRoot(cwd: string): Promise<string>;
  getStatus(repoPath: string): Promise<GitStatus>;
  getStagedDiff(repoPath: string): Promise<GitDiff>;
  getUnstagedDiff(repoPath: string): Promise<GitDiff>;
  getCommitDiff(repoPath: string, ref: string): Promise<GitDiff>;
  getRangeDiff(repoPath: string, from: string, to: string): Promise<GitDiff>;
  getBranchDiff(repoPath: string, base: string, head: string): Promise<GitDiff>;
  getChangedFiles(diff: GitDiff): ChangedFile[];
}
```

### 8.2 Diff 数据结构

```ts
type GitDiff = {
  baseRef?: string;
  headRef?: string;
  files: DiffFile[];
  raw: string;
  stats: {
    filesChanged: number;
    additions: number;
    deletions: number;
  };
};

type DiffFile = {
  path: string;
  oldPath?: string;
  status: "added" | "modified" | "deleted" | "renamed";
  hunks: DiffHunk[];
};
```

MVP 可以先保留 raw diff，同时解析出 file / hunk / line metadata，方便后续 inline comments。

## 9. Context Retriever 设计

### 9.1 MVP 检索策略

MVP 先用轻量规则，不急着上 embedding：

- 对每个 changed file 读取完整文件内容，设置 token budget。
- 查找同目录下测试文件：`*.test.*`、`*.spec.*`、`__tests__`。
- 查找 import / export 相关文件。
- 查找配置文件：`package.json`、`tsconfig.json`、`.eslintrc`、`pyproject.toml` 等。
- 用 `rg` 搜索被修改函数名、class 名、export 名的引用。

### 9.2 Context Budget

```ts
type ContextBudget = {
  maxTotalTokens: number;
  maxFileTokens: number;
  maxRelatedFiles: number;
  includeFullChangedFile: boolean;
};
```

建议 MVP 默认：

- quick review：`maxTotalTokens = 20000`
- deep review：`maxTotalTokens = 80000`
- diff-only：不读取额外上下文

### 9.3 后续增强

- Tree-sitter 识别函数 / class 级 diff。
- LSP 查找定义与引用。
- 本地 vector index。
- git history 相关 commit 检索。
- dependency graph。

## 10. Secret Redaction

### 10.1 脱敏位置

所有发送给外部模型的内容都必须经过 `SecretRedactor`。

处理对象：

- raw diff。
- changed file content。
- retrieved context。
- config files。

### 10.2 检测规则

MVP 支持：

- 常见 API key pattern。
- 私钥块。
- JWT。
- GitHub token。
- AWS access key。
- database URL。
- `.env` 文件内容。

### 10.3 脱敏格式

```text
sk-xxxx -> [REDACTED:OPENAI_API_KEY]
postgres://user:pass@host/db -> [REDACTED:DATABASE_URL]
```

脱敏结果需要记录计数，但不记录原始 secret。

## 11. Issue Schema

### 11.1 ReviewIssue

```ts
type ReviewIssue = {
  id: string;
  runId: string;
  title: string;
  severity: "critical" | "high" | "medium" | "low" | "nit";
  category: "bug" | "security" | "performance" | "test" | "style" | "architecture";
  file: string;
  line?: number;
  hunkId?: string;
  description: string;
  risk: string;
  suggestion: string;
  patch?: string;
  confidence: number;
  sourceAgent: string;
  sourceModel: string;
  evidence?: string[];
  fingerprint: string;
  status: "open" | "ignored" | "applied" | "false_positive";
  createdAt: string;
};
```

### 11.2 Issue fingerprint

用于去重和跨 run 追踪：

```text
hash(repo + file + normalized_line_context + category + normalized_title)
```

MVP 可先使用：

```text
hash(file + category + title + line)
```

## 12. Judge Engine

Judge Engine 负责：

- 合并重复 issue。
- 降低低置信度噪音。
- 修正 severity。
- 判断是否可定位到具体文件和行。
- 输出最终 summary。

MVP 可以先采用两段式：

1. 规则去重：基于 `file + line + category + title similarity`。
2. LLM judge：对剩余 issues 进行合并、排序、裁定。

Judge 输出：

```ts
type JudgeResult = {
  issues: ReviewIssue[];
  droppedIssues: Array<{
    issueId: string;
    reason: "duplicate" | "low_confidence" | "not_actionable" | "unsupported";
  }>;
  summary: ReviewSummary;
};
```

## 13. Storage 设计

### 13.1 SQLite 表

```sql
CREATE TABLE review_runs (
  id TEXT PRIMARY KEY,
  repo_path TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_ref TEXT,
  mode TEXT NOT NULL,
  status TEXT NOT NULL,
  started_at TEXT NOT NULL,
  completed_at TEXT,
  total_cost REAL DEFAULT 0,
  total_latency_ms INTEGER DEFAULT 0,
  issue_count INTEGER DEFAULT 0,
  error_message TEXT
);

CREATE TABLE review_issues (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  severity TEXT NOT NULL,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  risk TEXT,
  suggestion TEXT,
  patch TEXT,
  file TEXT NOT NULL,
  line INTEGER,
  confidence REAL,
  source_agent TEXT,
  source_model TEXT,
  status TEXT DEFAULT 'open',
  created_at TEXT NOT NULL,
  FOREIGN KEY(run_id) REFERENCES review_runs(id)
);

CREATE TABLE model_calls (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  agent_role TEXT NOT NULL,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  input_tokens INTEGER DEFAULT 0,
  output_tokens INTEGER DEFAULT 0,
  cost REAL DEFAULT 0,
  latency_ms INTEGER DEFAULT 0,
  status TEXT NOT NULL,
  error_message TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY(run_id) REFERENCES review_runs(id)
);

CREATE TABLE issue_feedback (
  id TEXT PRIMARY KEY,
  issue_id TEXT NOT NULL,
  feedback TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY(issue_id) REFERENCES review_issues(id)
);

CREATE TABLE agent_configs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  config_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
```

### 13.2 本地数据路径

建议：

- macOS：`~/Library/Application Support/MCodeFine/mcodefine.db`
- Windows：`%APPDATA%/MCodeFine/mcodefine.db`
- CLI fallback：`~/.mcodefine/mcodefine.db`

## 14. CLI 设计

### 14.1 命令

```bash
mcodefine review --staged
mcodefine review --unstaged
mcodefine review --commit HEAD
mcodefine review --range HEAD~3..HEAD
mcodefine review --branch main...feature/foo
mcodefine review --file src/foo.ts

mcodefine compare --staged --models openai:gpt-5,anthropic:claude-sonnet
mcodefine config list
mcodefine config set-agent bug_reviewer openai:gpt-5
mcodefine history list
mcodefine feedback issue_123 helpful
```

### 14.2 输出格式

```bash
mcodefine review --staged --format markdown
mcodefine review --staged --format json
```

Markdown 用于终端和 CI comment；JSON 用于 IDE、桌面端、自动化集成。

## 15. VSCode / Cursor 插件设计

### 15.1 插件与 Core 通信

MVP 推荐两种方式：

1. 直接调用 CLI：实现最快，插件通过 child process 调用 `mcodefine review --format json`。
2. 后续改为本地 daemon：桌面端启动 local API server，插件通过 HTTP / IPC 调用。

MVP 先用 CLI，后续桌面端成熟后再切 local daemon。

### 15.2 插件功能

- Command Palette：
  - `MCodeFine: Review Staged Changes`
  - `MCodeFine: Review Current File`
  - `MCodeFine: Review Selection`
  - `MCodeFine: Open Review Panel`

- Editor：
  - inline diagnostics。
  - gutter icon。
  - hover 展示 issue 详情。

- Side Panel：
  - summary。
  - issue list。
  - severity filter。
  - agent / model source。
  - feedback 操作。

## 16. Desktop App 设计

### 16.1 MVP 页面

- Repo Dashboard：最近 repo、最近 review。
- New Review：选择 repo、target、mode、agent config。
- Review Runs：历史记录。
- Issue Detail：问题详情、建议、patch。
- Agent Config：配置不同 agent 的模型。
- Model Settings：provider、API key、base URL。

### 16.2 本地 API Server

桌面端后续可以提供 local API：

```text
POST /api/reviews
GET  /api/reviews/:id
GET  /api/reviews/:id/issues
POST /api/issues/:id/feedback
GET  /api/config/agents
PUT  /api/config/agents/:id
```

浏览器插件和 IDE 插件可以选择调用该 local API。

## 17. Browser Extension 设计

浏览器插件不是 MVP 第一优先，但架构上要预留。

### 17.1 GitHub PR 数据获取

可选方式：

- DOM 解析 GitHub PR diff。
- 使用 GitHub API 获取 PR files。
- 调用本地 repo 的 `mcodefine review --branch`。

建议优先使用 GitHub API + 用户 token，DOM 解析作为 fallback。

### 17.2 调用方式

```text
Browser Extension
  -> Local Desktop API
  -> MCodeFine Core
```

如果用户没有启动桌面端，则提示启动 desktop companion 或改用 cloud API。

## 18. Evaluation Engine

### 18.1 MVP 指标

MVP 先记录可稳定拿到的数据：

- agent role。
- provider / model。
- input tokens / output tokens。
- latency。
- cost。
- issue 数量。
- 用户反馈：helpful、false_positive、ignored、applied。

### 18.2 聚合指标

```ts
type AgentModelMetric = {
  agentRole: string;
  provider: string;
  model: string;
  runCount: number;
  issueCount: number;
  helpfulRate: number;
  falsePositiveRate: number;
  appliedRate: number;
  avgLatencyMs: number;
  avgCost: number;
};
```

后续接入 benchmark dataset 后，再引入 detection rate、localization accuracy、severity accuracy。

## 19. 错误处理与降级

### 19.1 错误类型

```ts
type MCodeFineError =
  | "GIT_ERROR"
  | "CONFIG_ERROR"
  | "MODEL_AUTH_ERROR"
  | "MODEL_RATE_LIMIT"
  | "MODEL_TIMEOUT"
  | "MODEL_INVALID_OUTPUT"
  | "GRAPH_NODE_FAILED"
  | "STORAGE_ERROR";
```

### 19.2 降级策略

- 模型 timeout：重试一次，仍失败则标记该 agent failed。
- structured output 解析失败：尝试 repair parse；失败则记录 raw output。
- 某个 specialist 失败：不中断整次 review。
- Judge 失败：返回规则去重后的 issue list。
- Storage 失败：返回结果，但提示历史保存失败。

## 20. 安全与隐私

### 20.1 上传策略

| 策略 | 行为 |
| --- | --- |
| `diff_only` | 只发送 diff，不读取额外上下文。 |
| `diff_plus_context` | 发送 diff 和检索出的上下文。 |
| `local_only` | 只允许调用 Ollama / LM Studio / custom local endpoint。 |

### 20.2 API Key 存储

MVP：

- CLI 可使用环境变量：`OPENAI_API_KEY`、`ANTHROPIC_API_KEY` 等。
- 桌面端使用系统凭证管理：
  - macOS Keychain。
  - Windows Credential Manager。

禁止把 API key 明文写入项目 repo。

## 21. MVP 里程碑

### Milestone 1：Core + CLI

- 初始化 monorepo。
- 实现 git adapter。
- 实现 provider gateway MVP。
- 实现 LangGraph workflow MVP。
- 实现 `mcodefine review --staged --format json`。

### Milestone 2：结构化输出 + 存储

- 定义 issue schema。
- 实现 normalizer。
- 实现 SQLite storage。
- 支持 history list。
- 支持 feedback 写入。

### Milestone 3：VSCode 插件

- 调用 CLI。
- 展示 side panel。
- 展示 inline diagnostics。
- 支持 issue feedback。

### Milestone 4：桌面端基础版

- Provider 配置。
- Agent 模型配置。
- Review run 历史。
- Issue detail。
- Model metrics 初版。

## 22. 后续演进

MVP 之后优先增强：

- 更强 repo indexing：Tree-sitter、LSP、dependency graph。
- Browser extension：GitHub PR review。
- Desktop local API server。
- Model compare workflow。
- Benchmark dataset。
- 自动模型路由。
- Patch Agent。
- Team / GitHub App / CI bot。
