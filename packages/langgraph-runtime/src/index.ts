import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import type {
  GitDiff,
  ModelCallMetric,
  ProjectProfile,
  RetrievedContext,
  ReviewIssue,
  ReviewMetrics,
  ReviewMode,
  ReviewSummary,
  ReviewTarget,
} from "@mcodefine/issue-schema";
import type { ModelGateway } from "@mcodefine/model-gateway";
import { createId, hashText, nowIso } from "@mcodefine/shared";

export type AgentModelConfig = {
  provider: string;
  model: string;
  temperature?: number;
  maxOutputTokens?: number;
};

export type AgentConfig = {
  orchestrator: AgentModelConfig;
  bug_reviewer: AgentModelConfig;
  security_reviewer: AgentModelConfig;
  test_reviewer: AgentModelConfig;
  dfx_reviewer: AgentModelConfig;
  judge: AgentModelConfig;
};

export type ReviewRuntimeRequest = {
  runId: string;
  repoPath: string;
  target: ReviewTarget;
  mode: ReviewMode;
  diff: GitDiff;
  projectProfile: ProjectProfile;
  retrievedContext: RetrievedContext[];
  agentConfig: AgentConfig;
};

export type ReviewRuntimeResult = {
  summary: ReviewSummary;
  issues: ReviewIssue[];
  metrics: ReviewMetrics;
};

type RuntimeGraphState = ReviewRuntimeRequest & {
  selectedAgents: Array<keyof AgentConfig>;
  rawIssues: ReviewIssue[];
  issues: ReviewIssue[];
  summary?: ReviewSummary;
  metrics: ReviewMetrics;
};

const ReviewState = Annotation.Root({
  runId: Annotation<string>(),
  repoPath: Annotation<string>(),
  target: Annotation<ReviewTarget>(),
  mode: Annotation<ReviewMode>(),
  diff: Annotation<GitDiff>(),
  projectProfile: Annotation<ProjectProfile>(),
  retrievedContext: Annotation<RetrievedContext[]>(),
  agentConfig: Annotation<AgentConfig>(),
  selectedAgents: Annotation<Array<keyof AgentConfig>>(),
  rawIssues: Annotation<ReviewIssue[]>(),
  issues: Annotation<ReviewIssue[]>(),
  summary: Annotation<ReviewSummary | undefined>(),
  metrics: Annotation<ReviewMetrics>(),
});

type RawAgentIssue = {
  title?: string;
  severity?: ReviewIssue["severity"];
  category?: ReviewIssue["category"];
  file?: string;
  line?: number;
  description?: string;
  risk?: string;
  suggestion?: string;
  confidence?: number;
  evidence?: string[];
};

/**
 * MCodeFine 全局 review 哲学 + 打分基准。
 * 所有 agent 共享，让 severity/confidence 有一致锚点。
 * 参考 Google Engineering Practices - Code Review Developer Guide。
 */
const COMMON_PREAMBLE = [
  "你是 MCodeFine 的 code review agent。输出必须是纯 JSON，不要包含 markdown 代码块围栏。",
  "",
  "## 北极星",
  "一个 change 被 approve 的充要条件是：它让代码库的整体健康度变好。不追求完美。",
  "对每个候选 issue 问自己：如果作者修了它，代码库会变得更健康吗？如果答案不明确，就不要报。",
  "",
  "## Severity Rubric（严格按定义打分，不要虚高）",
  "- critical：会导致生产事故、数据丢失、安全漏洞、合规违规。必须修才能 merge。",
  "- high：会导致功能不正常、明显性能退化、用户可感知的错误。强烈建议修。",
  "- medium：影响可维护性、可读性、有潜在风险但不会立刻出事。有时间就修。",
  "- low：改了更好，不改也 OK。属于 nice-to-have。",
  "- nit：纯个人偏好或极小改进。除非 mode=deep，否则不要报。",
  "",
  "## Confidence Rubric",
  "- 0.9+：你有明确证据（能指出具体行、能构造 failing case），几乎不可能是误报。",
  "- 0.7-0.9：大概率是问题，但可能有你不知道的上下文（如项目约定、其他文件的补偿逻辑）。",
  "- 0.5-0.7：值得让 reviewer 看一眼，你自己也不完全确定。",
  "- <0.5：不要报出来。宁可漏报也不要制造噪音。",
  "",
  "## 输出纪律",
  "1. 每个 issue 都必须能指向具体 file（尽量给 line）。找不到具体位置的宏观感想不要报。",
  "2. suggestion 必须可执行（能变成一次具体的代码修改），不要写「建议优化架构」这种空话。",
  "3. 不同 agent 相互独立跑，如果某个问题不在你的职责范围，交给其他 agent，不要报（哪怕你看到了）。",
  "4. 宁少勿多。3 个高质量 issue 比 10 个平庸 issue 有价值得多。",
].join("\n");

export async function runReviewRuntime(
  request: ReviewRuntimeRequest,
  gateway: ModelGateway,
): Promise<ReviewRuntimeResult> {
  const started = Date.now();
  const graph = new StateGraph(ReviewState)
    .addNode("orchestrator_plan", async (state: RuntimeGraphState) => ({
      selectedAgents: selectAgents(state),
    }))
    .addNode("specialist_review", async (state: RuntimeGraphState) =>
      runSpecialistAgents(state, gateway),
    )
    .addNode("judge_issues", async (state: RuntimeGraphState) => ({
      issues: judgeIssues(state.rawIssues, state.mode),
    }))
    .addNode("build_final_report", async (state: RuntimeGraphState) => {
      const modelCalls = state.metrics.modelCalls;
      return {
        summary: buildSummary(state.issues, state.rawIssues, modelCalls),
        metrics: {
          ...state.metrics,
          totalCost: modelCalls.reduce((sum, call) => sum + call.cost, 0),
          totalLatencyMs: Date.now() - started,
        },
      };
    })
    .addEdge(START, "orchestrator_plan")
    .addEdge("orchestrator_plan", "specialist_review")
    .addEdge("specialist_review", "judge_issues")
    .addEdge("judge_issues", "build_final_report")
    .addEdge("build_final_report", END)
    .compile();

  const finalState = await graph.invoke({
    ...request,
    selectedAgents: [],
    rawIssues: [],
    issues: [],
    summary: undefined,
    metrics: {
      modelCalls: [],
      totalCost: 0,
      totalLatencyMs: 0,
    },
  });

  return {
    summary: finalState.summary ?? buildSummary(finalState.issues, finalState.rawIssues, finalState.metrics.modelCalls),
    issues: finalState.issues,
    metrics: finalState.metrics,
  };
}

async function runSpecialistAgents(
  state: RuntimeGraphState,
  gateway: ModelGateway,
): Promise<Pick<RuntimeGraphState, "rawIssues" | "metrics">> {
  const modelCalls: ModelCallMetric[] = [];
  const agentRuns = await Promise.all(
    state.selectedAgents.map(async (agentRole) => {
      const modelConfig = state.agentConfig[agentRole];
      const prompt = buildAgentPrompt(state, agentRole);
      try {
        const response = await gateway.invoke({
          provider: modelConfig.provider,
          model: modelConfig.model,
          temperature: modelConfig.temperature,
          maxOutputTokens: modelConfig.maxOutputTokens,
          responseFormat: "json",
          messages: [
            {
              role: "system",
              content: getSystemPrompt(agentRole),
            },
            {
              role: "user",
              content: prompt,
            },
          ],
          metadata: {
            runId: state.runId,
            agentRole,
            nodeName: agentRole,
          },
        });
        modelCalls.push(response.metric);
        return normalizeAgentIssues(
          state.runId,
          parseIssues(response.content),
          agentRole,
          modelConfig.model,
          state.diff,
        );
      } catch (error) {
        modelCalls.push({
          provider: modelConfig.provider,
          model: modelConfig.model,
          agentRole,
          inputTokens: 0,
          outputTokens: 0,
          cost: 0,
          latencyMs: 0,
          status: "failed",
          errorMessage: error instanceof Error ? error.message : String(error),
        });
        return [];
      }
    }),
  );

  return {
    rawIssues: agentRuns.flat(),
    metrics: {
      modelCalls,
      totalCost: 0,
      totalLatencyMs: 0,
    },
  };
}

function selectAgents(request: ReviewRuntimeRequest): Array<keyof AgentConfig> {
  if (request.mode === "security") return ["security_reviewer", "judge"];
  if (request.mode === "test") return ["test_reviewer", "judge"];

  const raw = request.diff.raw;
  const agents: Array<keyof AgentConfig> = ["bug_reviewer", "test_reviewer", "dfx_reviewer"];

  if (/auth|permission|token|password|secret|session/i.test(raw)) {
    agents.push("security_reviewer");
  }

  if (request.mode === "deep") {
    agents.push("security_reviewer");
  }

  return [...new Set(agents), "judge"];
}

function buildAgentPrompt(request: ReviewRuntimeRequest, agentRole: keyof AgentConfig): string {
  const context = request.retrievedContext
    .map((item) => `### ${item.file}\n原因：${item.reason}\n\n${item.content}`)
    .join("\n\n");

  return [
    `Review mode: ${request.mode}`,
    `Target: ${JSON.stringify(request.target)}`,
    `Project profile: ${JSON.stringify(request.projectProfile)}`,
    `Agent role: ${agentRole}`,
    "",
    "请只输出 JSON，格式为：",
    '{"issues":[{"title":"...","severity":"medium","category":"bug","file":"src/a.ts","line":1,"description":"...","risk":"...","suggestion":"...","confidence":0.8,"evidence":["..."]}]}',
    "",
    "## Git Diff",
    request.diff.raw.slice(0, 120000),
    "",
    "## Retrieved Context",
    context.slice(0, 80000),
  ].join("\n");
}

function getSystemPrompt(agentRole: keyof AgentConfig): string {
  const rolePrompts: Record<keyof AgentConfig, string> = {
    orchestrator: [
      COMMON_PREAMBLE,
      "",
      "## 角色",
      "你是 orchestrator，负责为本次 review 拆解计划（选择需要哪些 subagent），不直接产出 issue。",
    ].join("\n"),
    bug_reviewer: [
      COMMON_PREAMBLE,
      "",
      "## 角色",
      "你负责发现**功能正确性**问题：逻辑 bug、边界条件、异常路径、空值/类型风险、并发下的数据竞争。",
      "",
      "## 严格边界（避免与其他 agent 重叠）",
      "- 不要报告安全漏洞（注入/XSS/权限） → security_reviewer",
      "- 不要报告测试缺失 → test_reviewer",
      "- 不要报告「这段代码放在这里合不合适」（结构性问题） → dfx_reviewer 的 Maintainability lens",
      "- 不要报告日志/重试/降级 → dfx_reviewer",
    ].join("\n"),
    security_reviewer: [
      COMMON_PREAMBLE,
      "",
      "## 角色",
      "你负责发现**安全**问题：注入（SQL/命令/XSS）、认证/授权缺失、secret 泄漏、依赖已知漏洞、敏感数据处理、CSRF/SSRF。",
      "",
      "## 严格边界",
      "- 不要报告一般 bug → bug_reviewer",
      "- 不要报告 hardcode 但不涉及 secret 的问题 → dfx_reviewer",
      "- 不要报告「缺少测试」（即使是安全测试） → test_reviewer",
    ].join("\n"),
    test_reviewer: [
      COMMON_PREAMBLE,
      "",
      "## 角色",
      "你负责发现**测试**问题：关键路径未被覆盖、断言不足、测试写法脆弱（如强耦合实现细节）、回归风险、mock 使用不当。",
      "",
      "## 严格边界",
      "- 不要报告被测代码本身的 bug → bug_reviewer",
      "- 不要报告「应该重构以便测试」 → dfx_reviewer 的 Maintainability lens",
    ].join("\n"),
    dfx_reviewer: [
      COMMON_PREAMBLE,
      "",
      "## 角色",
      "你是 DFX (Design for X) reviewer，从**生产就绪度**审视代码，专注四个 lens：",
      "",
      "1. **Reliability**：错误处理完整性、超时/重试/降级/熔断、幂等性、并发/竞态、事务边界、失败恢复。",
      "2. **Observability**：关键路径 log/metric/trace、error 可定位性、异常上报、变更可排障性。",
      "3. **Maintainability**：命名达意、magic number、耦合度、抽象恰当性、可读性、注释解释 why、死代码、代码嗅觉。",
      "4. **Operability**：配置管理、feature flag、健康检查、灰度/回滚安全性、部署可控性。",
      "",
      "## 严格边界",
      "- 不要报告 bug / null / 类型错误 → bug_reviewer",
      "- 不要报告 XSS / SQL 注入 / secret 泄漏 → security_reviewer",
      "- 不要报告测试缺失 → test_reviewer",
      "- 不要做纯 lint 级别的建议（空格、分号），只报告有工程价值的 quality 问题",
      "",
      "## 判定问句",
      "这段代码合入 main、部署到生产、半年后被别人 debug —— 会不会出问题？会不会难维护？会不会难排障？",
      "所有 issue 的 category 必须是 \"dfx\"。",
    ].join("\n"),
    judge: [
      COMMON_PREAMBLE,
      "",
      "## 角色",
      "你是 Judge Agent，负责**校准**所有 specialist 产出的 raw issue：",
      "1. 去重（同一个问题被多个 agent 报出）。",
      "2. 用上面 severity/confidence rubric 重新校准打分（specialist 常打得偏高）。",
      "3. 按 severity 排序，把最能 improve code health 的问题排前面。",
      "4. 丢弃：confidence < 0.5 的、pure nit（除非 mode=deep）、明显重复表达同一件事的。",
      "5. 输出仍然是 issue 数组格式，但你可以修改 severity、confidence 字段。",
    ].join("\n"),
  };
  return rolePrompts[agentRole];
}

function parseIssues(content: string): RawAgentIssue[] {
  try {
    const parsed = JSON.parse(content) as { issues?: RawAgentIssue[] };
    return Array.isArray(parsed.issues) ? parsed.issues : [];
  } catch {
    return [];
  }
}

function normalizeAgentIssues(
  runId: string,
  rawIssues: RawAgentIssue[],
  sourceAgent: string,
  sourceModel: string,
  diff: GitDiff,
): ReviewIssue[] {
  const fallbackFile = diff.files[0]?.path ?? "unknown";
  return rawIssues.map((issue) => {
    const file = issue.file && issue.file !== "unknown" ? issue.file : fallbackFile;
    const title = issue.title?.trim() || "未命名 review issue";
    const category = issue.category ?? inferCategory(sourceAgent);
    const fingerprint = hashText(`${file}:${issue.line ?? 0}:${category}:${title}`);
    return {
      id: createId("issue"),
      runId,
      title,
      severity: issue.severity ?? "medium",
      category,
      file,
      line: issue.line,
      description: issue.description ?? title,
      risk: issue.risk ?? "该问题可能影响代码正确性、可维护性或发布风险。",
      suggestion: issue.suggestion ?? "请结合上下文人工复核并补充必要修复。",
      confidence: clampConfidence(issue.confidence),
      sourceAgent,
      sourceModel,
      evidence: issue.evidence,
      fingerprint,
      status: "open",
      createdAt: nowIso(),
    };
  });
}

function inferCategory(sourceAgent: string): ReviewIssue["category"] {
  if (sourceAgent.includes("security")) return "security";
  if (sourceAgent.includes("test")) return "test";
  if (sourceAgent.includes("dfx")) return "dfx";
  return "bug";
}

function clampConfidence(value: unknown): number {
  if (typeof value !== "number" || Number.isNaN(value)) return 0.5;
  return Math.max(0, Math.min(1, value));
}

/**
 * Judge Engine：把 raw issue 应用 rubric 规则、去重、排序。
 * 即使 specialist agent 不听 prompt 里的 rubric，这里也会兜底把 noise 砍掉。
 * 参考 COMMON_PREAMBLE 里的 severity/confidence rubric。
 */
function judgeIssues(rawIssues: ReviewIssue[], mode: ReviewMode): ReviewIssue[] {
  const MIN_CONFIDENCE = 0.5;
  const survived = rawIssues.filter((issue) => {
    if (issue.confidence < MIN_CONFIDENCE) return false;
    if (issue.severity === "nit" && mode !== "deep") return false;
    return true;
  });

  const byFingerprint = new Map<string, ReviewIssue>();
  for (const issue of survived) {
    const existing = byFingerprint.get(issue.fingerprint);
    if (!existing || issue.confidence > existing.confidence) {
      byFingerprint.set(issue.fingerprint, issue);
    }
  }

  return [...byFingerprint.values()].sort((a, b) => {
    const severityDiff = severityRank(b.severity) - severityRank(a.severity);
    if (severityDiff !== 0) return severityDiff;
    return b.confidence - a.confidence;
  });
}

function severityRank(severity: ReviewIssue["severity"]): number {
  return { critical: 5, high: 4, medium: 3, low: 2, nit: 1 }[severity];
}

function buildSummary(
  issues: ReviewIssue[],
  rawIssues: ReviewIssue[],
  modelCalls: ModelCallMetric[],
): ReviewSummary {
  const bySeverity = {
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
    nit: 0,
  };
  const byCategory: ReviewSummary["byCategory"] = {};

  for (const issue of issues) {
    bySeverity[issue.severity] += 1;
    byCategory[issue.category] = (byCategory[issue.category] ?? 0) + 1;
  }

  const notes: string[] = [];
  const failedAgents = modelCalls.filter((call) => call.status === "failed").map((call) => call.agentRole);
  if (failedAgents.length > 0) {
    notes.push(`以下 agent 执行失败：${failedAgents.join(", ")}`);
  }

  const dropped = rawIssues.length - issues.length;
  if (dropped > 0) {
    notes.push(`Judge 过滤掉 ${dropped} 个低置信度或重复 issue（rubric 生效）。`);
  }

  return {
    title: issues.length > 0 ? `发现 ${issues.length} 个潜在问题` : "没有发现明确问题",
    totalIssues: issues.length,
    bySeverity,
    byCategory,
    notes,
  };
}
