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
      issues: dedupeIssues(state.rawIssues),
    }))
    .addNode("build_final_report", async (state: RuntimeGraphState) => {
      const modelCalls = state.metrics.modelCalls;
      return {
        summary: buildSummary(state.issues, modelCalls),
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
    summary: finalState.summary ?? buildSummary(finalState.issues, finalState.metrics.modelCalls),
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
  const agents: Array<keyof AgentConfig> = ["bug_reviewer", "test_reviewer"];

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
  const common = "你是 MCodeFine 的 code review subagent。你必须专注真实风险，避免泛泛而谈。输出必须是 JSON。";
  const rolePrompts: Record<keyof AgentConfig, string> = {
    orchestrator: `${common} 你负责拆解 review 计划。`,
    bug_reviewer: `${common} 你负责发现逻辑 bug、边界条件、异常路径和类型风险。`,
    security_reviewer: `${common} 你负责发现权限、认证、注入、secret、依赖和数据泄漏风险。`,
    test_reviewer: `${common} 你负责发现测试缺失、测试质量不足和回归风险。`,
    judge: `${common} 你负责复核、去重、降噪和排序 review issues。`,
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
  return "bug";
}

function clampConfidence(value: unknown): number {
  if (typeof value !== "number" || Number.isNaN(value)) return 0.5;
  return Math.max(0, Math.min(1, value));
}

function dedupeIssues(issues: ReviewIssue[]): ReviewIssue[] {
  const byFingerprint = new Map<string, ReviewIssue>();
  for (const issue of issues) {
    const existing = byFingerprint.get(issue.fingerprint);
    if (!existing || issue.confidence > existing.confidence) {
      byFingerprint.set(issue.fingerprint, issue);
    }
  }
  return [...byFingerprint.values()].sort((a, b) => severityRank(b.severity) - severityRank(a.severity));
}

function severityRank(severity: ReviewIssue["severity"]): number {
  return { critical: 5, high: 4, medium: 3, low: 2, nit: 1 }[severity];
}

function buildSummary(issues: ReviewIssue[], modelCalls: ModelCallMetric[]): ReviewSummary {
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

  const failedAgents = modelCalls.filter((call) => call.status === "failed").map((call) => call.agentRole);

  return {
    title: issues.length > 0 ? `发现 ${issues.length} 个潜在问题` : "没有发现明确问题",
    totalIssues: issues.length,
    bySeverity,
    byCategory,
    notes: failedAgents.length > 0 ? [`以下 agent 执行失败：${failedAgents.join(", ")}`] : [],
  };
}
