import type { GitDiff, ProjectProfile, RetrievedContext, ReviewIssue, ReviewMetrics, ReviewMode, ReviewSummary, ReviewTarget } from "@mcodefine/issue-schema";
import type { ModelGateway } from "@mcodefine/model-gateway";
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
export declare function runReviewRuntime(request: ReviewRuntimeRequest, gateway: ModelGateway): Promise<ReviewRuntimeResult>;
