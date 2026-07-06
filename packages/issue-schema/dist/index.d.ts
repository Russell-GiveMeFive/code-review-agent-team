export type ReviewMode = "quick" | "deep" | "security" | "test" | "architecture";
export type ReviewTarget = {
    type: "staged";
} | {
    type: "unstaged";
} | {
    type: "commit";
    ref: string;
} | {
    type: "range";
    from: string;
    to: string;
} | {
    type: "branch";
    base: string;
    head: string;
} | {
    type: "file";
    path: string;
} | {
    type: "selection";
    path: string;
    startLine: number;
    endLine: number;
};
export type IssueSeverity = "critical" | "high" | "medium" | "low" | "nit";
export type IssueCategory = "bug" | "security" | "performance" | "test" | "style" | "architecture" | "dfx";
export type ReviewIssue = {
    id: string;
    runId: string;
    title: string;
    severity: IssueSeverity;
    category: IssueCategory;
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
export type ReviewSummary = {
    title: string;
    totalIssues: number;
    bySeverity: Record<IssueSeverity, number>;
    byCategory: Partial<Record<IssueCategory, number>>;
    notes: string[];
};
export type ModelCallMetric = {
    provider: string;
    model: string;
    agentRole: string;
    inputTokens: number;
    outputTokens: number;
    cost: number;
    latencyMs: number;
    status: "success" | "failed";
    errorMessage?: string;
};
export type ReviewMetrics = {
    modelCalls: ModelCallMetric[];
    totalCost: number;
    totalLatencyMs: number;
};
export type ReviewResponse = {
    runId: string;
    summary: ReviewSummary;
    issues: ReviewIssue[];
    metrics: ReviewMetrics;
};
export type DiffHunk = {
    id: string;
    header: string;
    oldStart: number;
    oldLines: number;
    newStart: number;
    newLines: number;
    lines: string[];
};
export type DiffFile = {
    path: string;
    oldPath?: string;
    status: "added" | "modified" | "deleted" | "renamed";
    hunks: DiffHunk[];
};
export type GitDiff = {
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
export type ProjectProfile = {
    languages: string[];
    packageManagers: string[];
    frameworks: string[];
    configFiles: string[];
};
export type RetrievedContext = {
    file: string;
    reason: string;
    content: string;
};
