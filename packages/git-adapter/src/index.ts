import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { DiffFile, DiffHunk, GitDiff } from "@mcodefine/issue-schema";
import { MCodeFineError } from "@mcodefine/shared";

const execFileAsync = promisify(execFile);

export async function getRepoRoot(cwd: string): Promise<string> {
  try {
    const { stdout } = await execFileAsync("git", ["rev-parse", "--show-toplevel"], { cwd });
    return stdout.trim();
  } catch (error) {
    throw new MCodeFineError("GIT_ERROR", `当前目录不是 git repo：${cwd}`, error);
  }
}

export async function getStagedDiff(repoPath: string): Promise<GitDiff> {
  const raw = await runGit(repoPath, ["diff", "--cached", "--patch", "--stat"]);
  return parseGitDiff(raw);
}

export async function getUnstagedDiff(repoPath: string): Promise<GitDiff> {
  const raw = await runGit(repoPath, ["diff", "--patch", "--stat"]);
  return parseGitDiff(raw);
}

export async function getCommitDiff(repoPath: string, ref: string): Promise<GitDiff> {
  const raw = await runGit(repoPath, ["show", "--format=", "--patch", "--stat", ref]);
  return parseGitDiff(raw);
}

export async function getRangeDiff(repoPath: string, from: string, to: string): Promise<GitDiff> {
  const raw = await runGit(repoPath, ["diff", "--patch", "--stat", `${from}..${to}`]);
  return parseGitDiff(raw);
}

export async function getBranchDiff(repoPath: string, base: string, head: string): Promise<GitDiff> {
  const raw = await runGit(repoPath, ["diff", "--patch", "--stat", `${base}...${head}`]);
  return parseGitDiff(raw);
}

async function runGit(cwd: string, args: string[]): Promise<string> {
  try {
    const { stdout } = await execFileAsync("git", args, { cwd, maxBuffer: 50 * 1024 * 1024 });
    return stdout;
  } catch (error) {
    throw new MCodeFineError("GIT_ERROR", `git ${args.join(" ")} 执行失败`, error);
  }
}

export function parseGitDiff(raw: string): GitDiff {
  const files: DiffFile[] = [];
  let currentFile: DiffFile | undefined;
  let currentHunk: DiffHunk | undefined;
  let additions = 0;
  let deletions = 0;

  for (const line of raw.split("\n")) {
    if (line.startsWith("diff --git ")) {
      if (currentFile) {
        files.push(currentFile);
      }
      currentHunk = undefined;
      const match = /^diff --git a\/(.+) b\/(.+)$/.exec(line);
      currentFile = {
        path: match?.[2] ?? "unknown",
        oldPath: match?.[1],
        status: "modified",
        hunks: [],
      };
      continue;
    }

    if (!currentFile) {
      continue;
    }

    if (line.startsWith("new file mode")) {
      currentFile.status = "added";
      continue;
    }

    if (line.startsWith("deleted file mode")) {
      currentFile.status = "deleted";
      continue;
    }

    if (line.startsWith("rename from ")) {
      currentFile.status = "renamed";
      currentFile.oldPath = line.replace("rename from ", "").trim();
      continue;
    }

    if (line.startsWith("rename to ")) {
      currentFile.status = "renamed";
      currentFile.path = line.replace("rename to ", "").trim();
      continue;
    }

    if (line.startsWith("@@ ")) {
      const match = /^@@ -(\d+),?(\d*) \+(\d+),?(\d*) @@/.exec(line);
      currentHunk = {
        id: `${currentFile.path}:${currentFile.hunks.length + 1}`,
        header: line,
        oldStart: Number(match?.[1] ?? 0),
        oldLines: Number(match?.[2] || 1),
        newStart: Number(match?.[3] ?? 0),
        newLines: Number(match?.[4] || 1),
        lines: [],
      };
      currentFile.hunks.push(currentHunk);
      continue;
    }

    if (currentHunk) {
      currentHunk.lines.push(line);
      if (line.startsWith("+") && !line.startsWith("+++")) additions += 1;
      if (line.startsWith("-") && !line.startsWith("---")) deletions += 1;
    }
  }

  if (currentFile) {
    files.push(currentFile);
  }

  return {
    files,
    raw,
    stats: {
      filesChanged: files.length,
      additions,
      deletions,
    },
  };
}
