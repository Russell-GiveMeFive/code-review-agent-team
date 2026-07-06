import type { ReviewMode, ReviewResponse, ReviewTarget } from "@mcodefine/issue-schema";
export type StoredReviewRun = {
    id: string;
    repoPath: string;
    targetType: string;
    targetRef?: string;
    mode: ReviewMode;
    status: "completed" | "failed";
    startedAt: string;
    completedAt?: string;
    totalCost: number;
    totalLatencyMs: number;
    issueCount: number;
    summaryTitle: string;
};
export type PersistReviewRunInput = {
    repoPath: string;
    target: ReviewTarget;
    mode: ReviewMode;
    response: ReviewResponse;
    startedAt?: string;
    completedAt?: string;
};
export declare class MCodeFineStorage {
    private readonly backend;
    constructor(dbPath?: string);
    persistReviewRun(input: PersistReviewRunInput): void;
    listReviewRuns(limit?: number): StoredReviewRun[];
    getReviewRun(runId: string): ReviewResponse | undefined;
    close(): void;
}
export declare function getDefaultDbPath(): string;
export declare function getDefaultJsonPath(): string;
