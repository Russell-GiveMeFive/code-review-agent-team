import type { GitDiff } from "@mcodefine/issue-schema";
export declare function getRepoRoot(cwd: string): Promise<string>;
export declare function getStagedDiff(repoPath: string): Promise<GitDiff>;
export declare function getUnstagedDiff(repoPath: string): Promise<GitDiff>;
export declare function getCommitDiff(repoPath: string, ref: string): Promise<GitDiff>;
export declare function getRangeDiff(repoPath: string, from: string, to: string): Promise<GitDiff>;
export declare function getBranchDiff(repoPath: string, base: string, head: string): Promise<GitDiff>;
export declare function parseGitDiff(raw: string): GitDiff;
