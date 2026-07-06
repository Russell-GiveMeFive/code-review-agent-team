import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import type {
  ModelCallMetric,
  ReviewIssue,
  ReviewMode,
  ReviewResponse,
  ReviewTarget,
} from "@mcodefine/issue-schema";
import { createId, nowIso } from "@mcodefine/shared";

type DatabaseSyncLike = {
  exec(sql: string): void;
  prepare(sql: string): {
    run(...params: unknown[]): void;
    all(...params: unknown[]): unknown[];
    get(...params: unknown[]): unknown;
  };
  close(): void;
};

type StorageBackend = {
  persistReviewRun(input: PersistReviewRunInput): void;
  listReviewRuns(limit?: number): StoredReviewRun[];
  getReviewRun(runId: string): ReviewResponse | undefined;
  close(): void;
};

type JsonStore = {
  runs: StoredReviewRun[];
  issues: Record<string, ReviewIssue[]>;
  modelCalls: Record<string, ModelCallMetric[]>;
};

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

export class MCodeFineStorage {
  private readonly backend: StorageBackend;

  constructor(dbPath = getDefaultDbPath()) {
    this.backend = createStorageBackend(dbPath);
  }

  persistReviewRun(input: PersistReviewRunInput): void {
    this.backend.persistReviewRun(input);
  }

  listReviewRuns(limit = 50): StoredReviewRun[] {
    return this.backend.listReviewRuns(limit);
  }

  getReviewRun(runId: string): ReviewResponse | undefined {
    return this.backend.getReviewRun(runId);
  }

  close(): void {
    this.backend.close();
  }
}

class SqliteStorageBackend implements StorageBackend {
  private readonly db: DatabaseSyncLike;

  constructor(dbPath: string, DatabaseSync: new (path: string) => DatabaseSyncLike) {
    mkdirSync(dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.migrate();
  }

  persistReviewRun(input: PersistReviewRunInput): void {
    const startedAt = input.startedAt ?? nowIso();
    const completedAt = input.completedAt ?? nowIso();
    const targetRef = stringifyTargetRef(input.target);

    this.db.exec("BEGIN");
    try {
      this.db
        .prepare(
          `INSERT OR REPLACE INTO review_runs (
            id, repo_path, target_type, target_ref, mode, status, started_at, completed_at,
            total_cost, total_latency_ms, issue_count, summary_title
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          input.response.runId,
          input.repoPath,
          input.target.type,
          targetRef ?? null,
          input.mode,
          "completed",
          startedAt,
          completedAt,
          input.response.metrics.totalCost,
          input.response.metrics.totalLatencyMs,
          input.response.summary.totalIssues,
          input.response.summary.title,
        );

      this.db.prepare("DELETE FROM review_issues WHERE run_id = ?").run(input.response.runId);
      this.db.prepare("DELETE FROM model_calls WHERE run_id = ?").run(input.response.runId);

      for (const issue of input.response.issues) {
        this.insertIssue(input.response.runId, issue);
      }

      for (const call of input.response.metrics.modelCalls) {
        this.insertModelCall(input.response.runId, call);
      }

      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  listReviewRuns(limit = 50): StoredReviewRun[] {
    const rows = this.db
      .prepare(
        `SELECT
          id,
          repo_path AS repoPath,
          target_type AS targetType,
          target_ref AS targetRef,
          mode,
          status,
          started_at AS startedAt,
          completed_at AS completedAt,
          total_cost AS totalCost,
          total_latency_ms AS totalLatencyMs,
          issue_count AS issueCount,
          summary_title AS summaryTitle
        FROM review_runs
        ORDER BY completed_at DESC
        LIMIT ?`,
      )
      .all(limit);

    return rows as StoredReviewRun[];
  }

  getReviewRun(runId: string): ReviewResponse | undefined {
    const run = this.db
      .prepare(
        "SELECT id, summary_title AS summaryTitle, total_cost AS totalCost, total_latency_ms AS totalLatencyMs FROM review_runs WHERE id = ?",
      )
      .get(runId) as { id: string; summaryTitle: string; totalCost: number; totalLatencyMs: number } | undefined;

    if (!run) return undefined;

    const issues = this.db
      .prepare("SELECT issue_json AS issueJson FROM review_issues WHERE run_id = ? ORDER BY created_at ASC")
      .all(runId) as Array<{ issueJson: string }>;
    const calls = this.db
      .prepare("SELECT call_json AS callJson FROM model_calls WHERE run_id = ? ORDER BY created_at ASC")
      .all(runId) as Array<{ callJson: string }>;

    return buildReviewResponse(
      runId,
      run.summaryTitle,
      issues.map((row) => JSON.parse(row.issueJson) as ReviewIssue),
      calls.map((row) => JSON.parse(row.callJson) as ModelCallMetric),
      run.totalCost,
      run.totalLatencyMs,
    );
  }

  close(): void {
    this.db.close();
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS review_runs (
        id TEXT PRIMARY KEY,
        repo_path TEXT NOT NULL,
        target_type TEXT NOT NULL,
        target_ref TEXT,
        mode TEXT NOT NULL,
        status TEXT NOT NULL,
        started_at TEXT NOT NULL,
        completed_at TEXT,
        total_cost REAL DEFAULT 0,
        total_latency_ms INTEGER DEFAULT 0,
        issue_count INTEGER DEFAULT 0,
        summary_title TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS review_issues (
        id TEXT PRIMARY KEY,
        run_id TEXT NOT NULL,
        fingerprint TEXT NOT NULL,
        severity TEXT NOT NULL,
        category TEXT NOT NULL,
        title TEXT NOT NULL,
        file TEXT NOT NULL,
        line INTEGER,
        confidence REAL,
        source_agent TEXT,
        source_model TEXT,
        status TEXT DEFAULT 'open',
        issue_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY(run_id) REFERENCES review_runs(id)
      );

      CREATE TABLE IF NOT EXISTS model_calls (
        id TEXT PRIMARY KEY,
        run_id TEXT NOT NULL,
        agent_role TEXT NOT NULL,
        provider TEXT NOT NULL,
        model TEXT NOT NULL,
        input_tokens INTEGER DEFAULT 0,
        output_tokens INTEGER DEFAULT 0,
        cost REAL DEFAULT 0,
        latency_ms INTEGER DEFAULT 0,
        status TEXT NOT NULL,
        call_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY(run_id) REFERENCES review_runs(id)
      );
    `);
  }

  private insertIssue(runId: string, issue: ReviewIssue): void {
    this.db
      .prepare(
        `INSERT INTO review_issues (
          id, run_id, fingerprint, severity, category, title, file, line,
          confidence, source_agent, source_model, status, issue_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        issue.id,
        runId,
        issue.fingerprint,
        issue.severity,
        issue.category,
        issue.title,
        issue.file,
        issue.line ?? null,
        issue.confidence,
        issue.sourceAgent,
        issue.sourceModel,
        issue.status,
        JSON.stringify(issue),
        nowIso(),
      );
  }

  private insertModelCall(runId: string, call: ModelCallMetric): void {
    this.db
      .prepare(
        `INSERT INTO model_calls (
          id, run_id, agent_role, provider, model, input_tokens, output_tokens,
          cost, latency_ms, status, call_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        createId("call"),
        runId,
        call.agentRole,
        call.provider,
        call.model,
        call.inputTokens,
        call.outputTokens,
        call.cost,
        call.latencyMs,
        call.status,
        JSON.stringify(call),
        nowIso(),
      );
  }
}

class JsonStorageBackend implements StorageBackend {
  constructor(private readonly filePath = getDefaultJsonPath()) {
    mkdirSync(dirname(this.filePath), { recursive: true });
  }

  persistReviewRun(input: PersistReviewRunInput): void {
    const store = this.readStore();
    const startedAt = input.startedAt ?? nowIso();
    const completedAt = input.completedAt ?? nowIso();
    const run: StoredReviewRun = {
      id: input.response.runId,
      repoPath: input.repoPath,
      targetType: input.target.type,
      targetRef: stringifyTargetRef(input.target),
      mode: input.mode,
      status: "completed",
      startedAt,
      completedAt,
      totalCost: input.response.metrics.totalCost,
      totalLatencyMs: input.response.metrics.totalLatencyMs,
      issueCount: input.response.summary.totalIssues,
      summaryTitle: input.response.summary.title,
    };

    store.runs = [run, ...store.runs.filter((item) => item.id !== run.id)];
    store.issues[run.id] = input.response.issues;
    store.modelCalls[run.id] = input.response.metrics.modelCalls;
    this.writeStore(store);
  }

  listReviewRuns(limit = 50): StoredReviewRun[] {
    return this.readStore()
      .runs.sort((left, right) => (right.completedAt ?? "").localeCompare(left.completedAt ?? ""))
      .slice(0, limit);
  }

  getReviewRun(runId: string): ReviewResponse | undefined {
    const store = this.readStore();
    const run = store.runs.find((item) => item.id === runId);
    if (!run) return undefined;

    return buildReviewResponse(
      run.id,
      run.summaryTitle,
      store.issues[run.id] ?? [],
      store.modelCalls[run.id] ?? [],
      run.totalCost,
      run.totalLatencyMs,
    );
  }

  close(): void {
    return;
  }

  private readStore(): JsonStore {
    if (!existsSync(this.filePath)) {
      return createEmptyStore();
    }

    try {
      return { ...createEmptyStore(), ...(JSON.parse(readFileSync(this.filePath, "utf8")) as Partial<JsonStore>) };
    } catch {
      return createEmptyStore();
    }
  }

  private writeStore(store: JsonStore): void {
    writeFileSync(this.filePath, `${JSON.stringify(store, null, 2)}\n`, "utf8");
  }
}

export function getDefaultDbPath(): string {
  return join(homedir(), ".mcodefine", "mcodefine.db");
}

export function getDefaultJsonPath(): string {
  return join(homedir(), ".mcodefine", "mcodefine.json");
}

function createStorageBackend(dbPath: string): StorageBackend {
  try {
    const require = createRequire(import.meta.url);
    const sqlite = require("node:sqlite") as { DatabaseSync: new (path: string) => DatabaseSyncLike };
    return new SqliteStorageBackend(dbPath, sqlite.DatabaseSync);
  } catch {
    return new JsonStorageBackend(getDefaultJsonPath());
  }
}

function createEmptyStore(): JsonStore {
  return {
    runs: [],
    issues: {},
    modelCalls: {},
  };
}

function buildReviewResponse(
  runId: string,
  title: string,
  issues: ReviewIssue[],
  modelCalls: ModelCallMetric[],
  totalCost: number,
  totalLatencyMs: number,
): ReviewResponse {
  return {
    runId,
    summary: {
      title,
      totalIssues: issues.length,
      bySeverity: {
        critical: issues.filter((issue) => issue.severity === "critical").length,
        high: issues.filter((issue) => issue.severity === "high").length,
        medium: issues.filter((issue) => issue.severity === "medium").length,
        low: issues.filter((issue) => issue.severity === "low").length,
        nit: issues.filter((issue) => issue.severity === "nit").length,
      },
      byCategory: issues.reduce<Record<string, number>>((categories, issue) => {
        categories[issue.category] = (categories[issue.category] ?? 0) + 1;
        return categories;
      }, {}),
      notes: [],
    },
    issues,
    metrics: {
      modelCalls,
      totalCost,
      totalLatencyMs,
    },
  };
}

function stringifyTargetRef(target: ReviewTarget): string | undefined {
  if (target.type === "commit") return target.ref;
  if (target.type === "range") return `${target.from}...${target.to}`;
  if (target.type === "branch") return `${target.base}...${target.head}`;
  if (target.type === "file" || target.type === "selection") return target.path;
  return undefined;
}
