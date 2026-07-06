import { contextBridge, ipcRenderer } from "electron";
contextBridge.exposeInMainWorld("mcodefine", {
    runReview: (request) => ipcRenderer.invoke("review:run", request),
    getPlatform: () => ipcRenderer.invoke("app:platform"),
    openRepoDialog: () => ipcRenderer.invoke("dialog:open-repo"),
    listHistory: () => ipcRenderer.invoke("history:list"),
    getHistoryRun: (runId) => ipcRenderer.invoke("history:get", runId),
});
//# sourceMappingURL=preload.js.map