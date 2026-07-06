#!/usr/bin/env node
import { cwd, exit } from "node:process";
import { resolve } from "node:path";
import { runReview, type ReviewRequest } from "@mcodefine/core";

type CliOptions = {
  command?: string;
  staged?: boolean;
  unstaged?: boolean;
  commit?: string;
  range?: string;
  branch?: string;
  repoPath: string;
  mode: ReviewRequest["mode"];
  format: "json" | "markdown";
  privacyPolicy: ReviewRequest["privacyPolicy"];
};

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));

  if (options.command !== "review") {
    printHelp();
    return;
  }

  const request: ReviewRequest = {
    repoPath: options.repoPath,
    target: buildTarget(options),
    mode: options.mode,
    privacyPolicy: options.privacyPolicy,
  };

  const response = await runReview(request);

  if (options.format === "json") {
    console.log(JSON.stringify(response, null, 2));
  } else {
    console.log(renderMarkdown(response));
  }
}

function parseArgs(args: string[]): CliOptions {
  if (args[0] === "--") {
    args = args.slice(1);
  }

  const options: CliOptions = {
    command: args[0],
    repoPath: process.env.INIT_CWD ?? cwd(),
    mode: "quick",
    format: "markdown",
    privacyPolicy: "diff_plus_context",
  };

  for (let index = 1; index < args.length; index += 1) {
    const arg = args[index];
    const next = args[index + 1];

    if (arg === "--staged") options.staged = true;
    else if (arg === "--unstaged") options.unstaged = true;
    else if (arg === "--commit") {
      options.commit = requireValue(arg, next);
      index += 1;
    } else if (arg === "--range") {
      options.range = requireValue(arg, next);
      index += 1;
    } else if (arg === "--branch") {
      options.branch = requireValue(arg, next);
      index += 1;
    } else if (arg === "--repo") {
      options.repoPath = resolve(process.env.INIT_CWD ?? cwd(), requireValue(arg, next));
      index += 1;
    } else if (arg === "--mode") {
      options.mode = requireValue(arg, next) as CliOptions["mode"];
      index += 1;
    } else if (arg === "--format") {
      options.format = requireValue(arg, next) as CliOptions["format"];
      index += 1;
    } else if (arg === "--privacy") {
      options.privacyPolicy = requireValue(arg, next) as CliOptions["privacyPolicy"];
      index += 1;
    } else if (arg === "--help" || arg === "-h") {
      options.command = "help";
    } else {
      throw new Error(`未知参数：${arg}`);
    }
  }

  return options;
}

function requireValue(flag: string, value: string | undefined): string {
  if (!value || value.startsWith("--")) {
    throw new Error(`${flag} 缺少参数值`);
  }
  return value;
}

function buildTarget(options: CliOptions): ReviewRequest["target"] {
  if (options.staged) return { type: "staged" };
  if (options.unstaged) return { type: "unstaged" };
  if (options.commit) return { type: "commit", ref: options.commit };
  if (options.range) {
    const [from, to] = options.range.split("..");
    if (!from || !to) throw new Error("--range 需要使用 from..to 格式");
    return { type: "range", from, to };
  }
  if (options.branch) {
    const [base, head] = options.branch.split("...");
    if (!base || !head) throw new Error("--branch 需要使用 base...head 格式");
    return { type: "branch", base, head };
  }
  return { type: "staged" };
}

function renderMarkdown(response: Awaited<ReturnType<typeof runReview>>): string {
  const lines = [
    `# MCodeFine Review`,
    "",
    `Run: \`${response.runId}\``,
    "",
    `## Summary`,
    "",
    `- ${response.summary.title}`,
    `- Total issues: ${response.summary.totalIssues}`,
    `- Cost: $${response.metrics.totalCost.toFixed(4)}`,
    `- Latency: ${response.metrics.totalLatencyMs}ms`,
    "",
  ];

  if (response.summary.notes.length > 0) {
    lines.push("## Notes", "", ...response.summary.notes.map((note) => `- ${note}`), "");
  }

  if (response.issues.length === 0) {
    lines.push("## Issues", "", "未发现明确问题。");
    return lines.join("\n");
  }

  lines.push("## Issues", "");
  for (const issue of response.issues) {
    lines.push(
      `### [${issue.severity}] ${issue.title}`,
      "",
      `- File: \`${issue.file}${issue.line ? `:${issue.line}` : ""}\``,
      `- Category: \`${issue.category}\``,
      `- Confidence: ${Math.round(issue.confidence * 100)}%`,
      `- Source: \`${issue.sourceAgent}/${issue.sourceModel}\``,
      "",
      issue.description,
      "",
      `Risk: ${issue.risk}`,
      "",
      `Suggestion: ${issue.suggestion}`,
      "",
    );
  }

  return lines.join("\n");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  exit(1);
});

function printHelp(): void {
  console.log(`MCodeFine CLI

Usage:
  mcodefine review --staged
  mcodefine review --unstaged
  mcodefine review --commit HEAD
  mcodefine review --range HEAD~3..HEAD
  mcodefine review --branch main...feature/foo

Options:
  --repo <path>              repo 路径，默认当前目录
  --mode <mode>              quick | deep | security | test | architecture
  --format <format>          markdown | json
  --privacy <policy>         diff_only | diff_plus_context | local_only
`);
}
