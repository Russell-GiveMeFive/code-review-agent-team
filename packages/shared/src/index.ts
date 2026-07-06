import { createHash, randomUUID } from "node:crypto";

export function createId(prefix: string): string {
  return `${prefix}_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
}

export function hashText(input: string): string {
  return createHash("sha256").update(input).digest("hex").slice(0, 24);
}

export function nowIso(): string {
  return new Date().toISOString();
}

export class MCodeFineError extends Error {
  constructor(
    public readonly code:
      | "GIT_ERROR"
      | "CONFIG_ERROR"
      | "MODEL_AUTH_ERROR"
      | "MODEL_RATE_LIMIT"
      | "MODEL_TIMEOUT"
      | "MODEL_INVALID_OUTPUT"
      | "GRAPH_NODE_FAILED"
      | "STORAGE_ERROR",
    message: string,
    public readonly cause?: unknown,
  ) {
    super(message);
    this.name = "MCodeFineError";
  }
}
