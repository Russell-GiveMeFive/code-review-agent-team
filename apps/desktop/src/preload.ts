import { contextBridge, ipcRenderer } from "electron";
import type { ReviewRequest } from "@mcodefine/core";

type DesktopReviewRequest = {
  repoPath: string;
  targetType: "staged" | "unstaged" | "commit" | "range" | "branch";
  targetRef?: string;
  mode: ReviewRequest["mode"];
  privacyPolicy: ReviewRequest["privacyPolicy"];
  provider?: string;
  model?: string;
};

contextBridge.exposeInMainWorld("mcodefine", {
  runReview: (request: DesktopReviewRequest) => ipcRenderer.invoke("review:run", request),
  getPlatform: () => ipcRenderer.invoke("app:platform"),
  openRepoDialog: () => ipcRenderer.invoke("dialog:open-repo"),
  listHistory: () => ipcRenderer.invoke("history:list"),
  getHistoryRun: (runId: string) => ipcRenderer.invoke("history:get", runId),
});
