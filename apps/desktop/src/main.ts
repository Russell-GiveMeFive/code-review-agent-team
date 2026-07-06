import { app, BrowserWindow, dialog, ipcMain } from "electron";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runReview, type ReviewRequest } from "@mcodefine/core";
import { MCodeFineStorage } from "@mcodefine/storage";

const __dirname = dirname(fileURLToPath(import.meta.url));

type DesktopReviewRequest = {
  repoPath: string;
  targetType: "staged" | "unstaged" | "commit" | "range" | "branch";
  targetRef?: string;
  mode: ReviewRequest["mode"];
  privacyPolicy: ReviewRequest["privacyPolicy"];
  provider?: string;
  model?: string;
};

async function createWindow(): Promise<void> {
  const window = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1040,
    minHeight: 700,
    title: "MCodeFine",
    backgroundColor: "#f7f8fa",
    titleBarStyle: "hiddenInset",
    webPreferences: {
      preload: join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  await window.loadFile(join(__dirname, "../src/index.html"));
}

ipcMain.handle("review:run", async (_event, request: DesktopReviewRequest) => {
  return runReview({
    repoPath: request.repoPath,
    target: parseTarget(request),
    mode: request.mode,
    privacyPolicy: request.privacyPolicy,
    agentConfig: request.provider && request.model ? createAgentConfig(request.provider, request.model) : undefined,
  });
});

ipcMain.handle("app:platform", () => ({
  platform: process.platform,
  versions: process.versions,
}));

ipcMain.handle("dialog:open-repo", async () => {
  const result = await dialog.showOpenDialog({
    title: "选择 Git 仓库",
    properties: ["openDirectory"],
  });

  return {
    canceled: result.canceled,
    path: result.filePaths[0],
  };
});

ipcMain.handle("history:list", () => {
  const storage = new MCodeFineStorage();
  try {
    return storage.listReviewRuns(50);
  } finally {
    storage.close();
  }
});

ipcMain.handle("history:get", (_event, runId: string) => {
  const storage = new MCodeFineStorage();
  try {
    return storage.getReviewRun(runId);
  } finally {
    storage.close();
  }
});

app.whenReady().then(async () => {
  await createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

function parseTarget(request: DesktopReviewRequest): ReviewRequest["target"] {
  if (request.targetType === "staged") return { type: "staged" };
  if (request.targetType === "unstaged") return { type: "unstaged" };
  if (request.targetType === "commit") return { type: "commit", ref: requireTargetRef(request) };
  if (request.targetType === "range") {
    const [from, to] = requireTargetRef(request).split("..");
    if (!from || !to) throw new Error("commit range 需要使用 from..to 格式");
    return { type: "range", from, to };
  }
  if (request.targetType === "branch") {
    const [base, head] = requireTargetRef(request).split("...");
    if (!base || !head) throw new Error("branch diff 需要使用 base...head 格式");
    return { type: "branch", base, head };
  }
  return { type: "staged" };
}

function requireTargetRef(request: DesktopReviewRequest): string {
  if (!request.targetRef?.trim()) {
    throw new Error(`${request.targetType} review 需要填写 ref`);
  }
  return request.targetRef.trim();
}

function createAgentConfig(provider: string, model: string): NonNullable<ReviewRequest["agentConfig"]> {
  return {
    orchestrator: { provider, model, temperature: 0.1, maxOutputTokens: 1200 },
    bug_reviewer: { provider, model, temperature: 0.1, maxOutputTokens: 3000 },
    security_reviewer: { provider, model, temperature: 0.1, maxOutputTokens: 3000 },
    test_reviewer: { provider, model, temperature: 0.1, maxOutputTokens: 2200 },
    dfx_reviewer: { provider, model, temperature: 0.1, maxOutputTokens: 2800 },
    judge: { provider, model, temperature: 0, maxOutputTokens: 2400 },
  };
}
