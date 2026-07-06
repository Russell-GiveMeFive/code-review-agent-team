import type { ReviewMode, ReviewResponse, ReviewTarget } from "@mcodefine/issue-schema";
import { type AgentConfig } from "@mcodefine/langgraph-runtime";
export type ReviewRequest = {
    repoPath: string;
    target: ReviewTarget;
    mode: ReviewMode;
    agentConfig?: AgentConfig;
    privacyPolicy?: "diff_only" | "diff_plus_context" | "local_only";
    persist?: boolean;
};
export declare function runReview(request: ReviewRequest): Promise<ReviewResponse>;
