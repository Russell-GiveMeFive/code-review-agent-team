import { createHash, randomUUID } from "node:crypto";
export function createId(prefix) {
    return `${prefix}_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
}
export function hashText(input) {
    return createHash("sha256").update(input).digest("hex").slice(0, 24);
}
export function nowIso() {
    return new Date().toISOString();
}
export class MCodeFineError extends Error {
    code;
    cause;
    constructor(code, message, cause) {
        super(message);
        this.code = code;
        this.cause = cause;
        this.name = "MCodeFineError";
    }
}
//# sourceMappingURL=index.js.map