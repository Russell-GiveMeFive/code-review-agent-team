export declare function createId(prefix: string): string;
export declare function hashText(input: string): string;
export declare function nowIso(): string;
export declare class MCodeFineError extends Error {
    readonly code: "GIT_ERROR" | "CONFIG_ERROR" | "MODEL_AUTH_ERROR" | "MODEL_RATE_LIMIT" | "MODEL_TIMEOUT" | "MODEL_INVALID_OUTPUT" | "GRAPH_NODE_FAILED" | "STORAGE_ERROR";
    readonly cause?: unknown | undefined;
    constructor(code: "GIT_ERROR" | "CONFIG_ERROR" | "MODEL_AUTH_ERROR" | "MODEL_RATE_LIMIT" | "MODEL_TIMEOUT" | "MODEL_INVALID_OUTPUT" | "GRAPH_NODE_FAILED" | "STORAGE_ERROR", message: string, cause?: unknown | undefined);
}
