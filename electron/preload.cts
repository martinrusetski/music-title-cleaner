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
};

contextBridge.exposeInMainWorld("musicNormalizer", api);
