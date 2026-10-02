import { contextBridge, ipcRenderer } from "electron";
import type { MusicNormalizerApi } from "../src/shared/api.js";
import type { ScanProgress } from "../src/music/types.js";

const api: MusicNormalizerApi = {
  openSettings: () => ipcRenderer.invoke("settings:open"),
  setInterfaceAppearance: (value) => ipcRenderer.invoke("ui:appearance", value),
  setInterfaceMenuState: (value) => ipcRenderer.invoke("ui:menu-state", value),
  onInterfaceCommand: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, command: import("../src/shared/api.js").InterfaceCommand) => listener(command);
    ipcRenderer.on("ui:command", handler);
    return () => ipcRenderer.removeListener("ui:command", handler);
  },
  isMusicRunning: () => ipcRenderer.invoke("music:is-running"),
  openMusic: () => ipcRenderer.invoke("music:open"),
  loadCachedScan: () => ipcRenderer.invoke("music:cached-scan"),
  scan: () => ipcRenderer.invoke("music:scan"),
  refresh: () => ipcRenderer.invoke("music:refresh"),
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
  onSnapshotUpdated: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, batch: import("../src/shared/history.js").SnapshotUpdate) => listener(batch);
    ipcRenderer.on("music:snapshot-updated", handler);
    return () => ipcRenderer.removeListener("music:snapshot-updated", handler);
  },
  openHistory: () => ipcRenderer.invoke("history:open"),
  listHistory: () => ipcRenderer.invoke("history:list"),
  previewRestore: (batchId, operationIds) => ipcRenderer.invoke("history:preview-restore", batchId, operationIds),
  restore: (batchId, operationIds) => ipcRenderer.invoke("history:restore", batchId, operationIds),
  forgetHistory: (batchId) => ipcRenderer.invoke("history:forget", batchId),
};

contextBridge.exposeInMainWorld("musicNormalizer", api);
