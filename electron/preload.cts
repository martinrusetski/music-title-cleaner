import { contextBridge, ipcRenderer } from "electron";
import type { MusicNormalizerApi } from "../src/shared/api.js";
import type { ScanProgress } from "../src/music/types.js";

const api: MusicNormalizerApi = {
  openSettings: () => ipcRenderer.invoke("settings:open"),
  windowControl: (action) => ipcRenderer.invoke("window:control", action),
  getWindowState: () => ipcRenderer.invoke("window:state"),
  onWindowState: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, state: import("../src/shared/api.js").WindowState) => listener(state);
    ipcRenderer.on("window:state-changed", handler);
    return () => ipcRenderer.removeListener("window:state-changed", handler);
  },
  stopApply: () => ipcRenderer.invoke("writer:stop"),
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
  stopScan: () => ipcRenderer.invoke("music:stop-scan"),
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
  showSongInfo: () => ipcRenderer.invoke("song-info:show"),
  hideSongInfo: () => ipcRenderer.invoke("song-info:hide"),
  updateSongInfo: (view) => ipcRenderer.invoke("song-info:update", view),
  onSongInfoAction: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, action: import("../src/shared/api.js").SongInfoAction) => listener(action);
    ipcRenderer.on("song-info:action", handler);
    return () => ipcRenderer.removeListener("song-info:action", handler);
  },
  onSongInfoClosed: (listener) => {
    const handler = () => listener();
    ipcRenderer.on("song-info:closed", handler);
    return () => ipcRenderer.removeListener("song-info:closed", handler);
  },
  getSongInfo: () => ipcRenderer.invoke("song-info:get"),
  onSongInfoView: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, view: import("../src/shared/api.js").SongInfoView) => listener(view);
    ipcRenderer.on("song-info:view", handler);
    return () => ipcRenderer.removeListener("song-info:view", handler);
  },
  songInfoAction: (action) => ipcRenderer.invoke("song-info:act", action),
  resizeSongInfo: (height) => ipcRenderer.invoke("song-info:resize", height),
  openHistory: () => ipcRenderer.invoke("history:open"),
  listHistory: () => ipcRenderer.invoke("history:list"),
  previewRestore: (batchId, operationIds) => ipcRenderer.invoke("history:preview-restore", batchId, operationIds),
  restore: (batchId, operationIds) => ipcRenderer.invoke("history:restore", batchId, operationIds),
  forgetHistory: (batchId) => ipcRenderer.invoke("history:forget", batchId),
  getAboutInfo: () => ipcRenderer.invoke("about:info"),
  openLink: (link) => ipcRenderer.invoke("link:open", link),
  getUpdateSettings: () => ipcRenderer.invoke("updates:settings"),
  setAutomaticUpdates: (value) => ipcRenderer.invoke("updates:set-automatic", value),
};

contextBridge.exposeInMainWorld("musicNormalizer", api);
