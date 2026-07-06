import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  getBranchDiff,
  getCommitDiff,
  getRangeDiff,
  getRepoRoot,
  getStagedDiff,
  getUnstagedDiff,
} from "@mcodefine/git-adapter";
import type {
  GitDiff,
  ProjectProfile,
  RetrievedContext,
  ReviewMode,
  ReviewResponse,
  ReviewTarget,
} from "@mcodefine/issue-schema";
import { runReviewRuntime, type AgentConfig } from "@mcodefine/langgraph-runtime";
import { createDefaultModelGateway } from "@mcodefine/model-gateway";
import { createId } from "@mcodefine/shared";
import { MCodeFineStorage } from "@mcodefine/storage";

export type ReviewRequest = {
  repoPath: string;
  target: ReviewTarget;
  mode: ReviewMode;
  agentConfig?: AgentConfig;
  privacyPolicy?: "diff_only" | "diff_plus_context" | "local_only";
  persist?: boolean;
};

export async function runReview(request: ReviewRequest): Promise<ReviewResponse> {
  const startedAt = new Date().toISOString();
  const repoPath = await getRepoRoot(request.repoPath);
  const runId = createId("run");
  const diff = await loadDiff(repoPath, request.target);
  const projectProfile = await buildProjectProfile(repoPath, diff);
  const retrievedContext =
    request.privacyPolicy === "diff_only" ? [] : await retrieveContext(repoPath, diff);
  const agentConfig = request.agentConfig ?? createDefaultAgentConfig();
  const gateway = createDefaultModelGateway();

  const response = {
    runId,
    ...(await runReviewRuntime(
      {
        runId,
        repoPath,
        target: request.target,
        mode: request.mode,
        diff,
        projectProfile,
        retrievedContext,
        agentConfig,
      },
      gateway,
    )),
  };

  if (request.persist !== false) {
    const storage = new MCodeFineStorage();
    try {
      storage.persistReviewRun({
        repoPath,
        target: request.target,
        mode: request.mode,
        response,
        startedAt,
        completedAt: new Date().toISOString(),
      });
    } finally {
      storage.close();
    }
  }

  return response;
}

async function loadDiff(repoPath: string, target: ReviewTarget): Promise<GitDiff> {
  switch (target.type) {
    case "staged":
      return getStagedDiff(repoPath);
    case "unstaged":
      return getUnstagedDiff(repoPath);
    case "commit":
      return getCommitDiff(repoPath, target.ref);
    case "range":
      return getRangeDiff(repoPath, target.from, target.to);
    case "branch":
      return getBranchDiff(repoPath, target.base, target.head);
    case "file":
    case "selection":
      throw new Error("file / selection review 会在 IDE 插件阶段实现");
  }
}

async function buildProjectProfile(repoPath: string, diff: GitDiff): Promise<ProjectProfile> {
  const changedPaths = diff.files.map((file) => file.path);
  const languages = [...new Set(changedPaths.map(detectLanguage).filter(Boolean))] as string[];
  const configFiles = await existingFiles(repoPath, [
    "package.json",
    "pnpm-lock.yaml",
    "package-lock.json",
    "yarn.lock",
    "tsconfig.json",
    "pyproject.toml",
    "requirements.txt",
    "Cargo.toml",
  ]);

  return {
    languages,
    packageManagers: detectPackageManagers(configFiles),
    frameworks: [],
    configFiles,
  };
}

async function retrieveContext(repoPath: string, diff: GitDiff): Promise<RetrievedContext[]> {
  const contexts: RetrievedContext[] = [];
  for (const file of diff.files.slice(0, 8)) {
    if (file.status === "deleted") continue;
    try {
      const content = await readFile(join(repoPath, file.path), "utf8");
      contexts.push({
        file: file.path,
        reason: "changed file",
        content: content.slice(0, 24000),
      });
    } catch {
      // 文件可能已删除或为二进制，MVP 阶段跳过即可。
    }
  }
  return contexts;
}

async function existingFiles(repoPath: string, candidates: string[]): Promise<string[]> {
  const existing: string[] = [];
  for (const candidate of candidates) {
    try {
      await readFile(join(repoPath, candidate), "utf8");
      existing.push(candidate);
    } catch {
      // ignore
    }
  }
  return existing;
}

function detectLanguage(path: string): string | undefined {
  if (/\.(ts|tsx)$/.test(path)) return "TypeScript";
  if (/\.(js|jsx|mjs|cjs)$/.test(path)) return "JavaScript";
  if (/\.py$/.test(path)) return "Python";
  if (/\.go$/.test(path)) return "Go";
  if (/\.rs$/.test(path)) return "Rust";
  if (/\.(java|kt)$/.test(path)) return "JVM";
  return undefined;
}

function detectPackageManagers(configFiles: string[]): string[] {
  const managers = [];
  if (configFiles.includes("pnpm-lock.yaml")) managers.push("pnpm");
  if (configFiles.includes("package-lock.json")) managers.push("npm");
  if (configFiles.includes("yarn.lock")) managers.push("yarn");
  if (configFiles.includes("pyproject.toml")) managers.push("python");
  if (configFiles.includes("Cargo.toml")) managers.push("cargo");
  return managers;
}

function createDefaultAgentConfig(): AgentConfig {
  return {
    orchestrator: { provider: "mock", model: "mock-reviewer", temperature: 0.1, maxOutputTokens: 1000 },
    bug_reviewer: { provider: "mock", model: "mock-reviewer", temperature: 0.1, maxOutputTokens: 2000 },
    security_reviewer: { provider: "mock", model: "mock-reviewer", temperature: 0.1, maxOutputTokens: 2000 },
    test_reviewer: { provider: "mock", model: "mock-reviewer", temperature: 0.1, maxOutputTokens: 2000 },
    dfx_reviewer: { provider: "mock", model: "mock-reviewer", temperature: 0.1, maxOutputTokens: 2400 },
    judge: { provider: "mock", model: "mock-reviewer", temperature: 0, maxOutputTokens: 2000 },
  };
}
