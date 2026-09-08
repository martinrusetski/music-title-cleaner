import { contextBridge, ipcRenderer } from "electron";
import type { MusicNormalizerApi } from "../src/shared/api.js";
import type { ScanProgress } from "../src/music/types.js";

const api: MusicNormalizerApi = {
  isMusicRunning: () => ipcRenderer.invoke("music:is-running"),
  openMusic: () => ipcRenderer.invoke("music:open"),
  scan: () => ipcRenderer.invoke("music:scan"),
  onScanProgress: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, progress: ScanProgress) => listener(progress);
    ipcRenderer.on("music:scan-progress", handler);
    return () => ipcRenderer.removeListener("music:scan-progress", handler);
  },
  exportPreview: (csv) => ipcRenderer.invoke("preview:export", csv),
  apply: (request) => ipcRenderer.invoke("writer:apply", request),
  onWriterProgress: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, progress: import("../src/shared/history.js").WriterProgress) => listener(progress);
    ipcRenderer.on("writer:progress", handler);
    return () => ipcRenderer.removeListener("writer:progress", handler);
  },
  openHistory: () => ipcRenderer.invoke("history:open"),
  listHistory: () => ipcRenderer.invoke("history:list"),
  previewRestore: (batchId, operationIds) => ipcRenderer.invoke("history:preview-restore", batchId, operationIds),
  restore: (batchId, operationIds) => ipcRenderer.invoke("history:restore", batchId, operationIds),
  forgetHistory: (batchId) => ipcRenderer.invoke("history:forget", batchId),
};

contextBridge.exposeInMainWorld("musicNormalizer", api);
