import { app, BrowserWindow, dialog, ipcMain, nativeTheme } from "electron";
import { createHash } from "node:crypto";
import { chmod, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  isMusicRunning,
  MusicNotRunningError,
  openMusic,
  scanMusicLibrary,
} from "../src/music/appleMusicAdapter.js";
import type { MusicScan } from "../src/music/types.js";

const moduleDirectory = path.dirname(fileURLToPath(import.meta.url));

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1360,
    height: 790,
    minWidth: 940,
    minHeight: 560,
    title: "Music Title Normalizer",
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 18, y: 17 },
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#1c1c1e" : "#f5f5f7",
    show: false,
    webPreferences: {
      preload: path.join(moduleDirectory, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  window.once("ready-to-show", () => window.show());
  const developmentUrl = process.env.VITE_DEV_SERVER_URL;
  if (developmentUrl) {
    void window.loadURL(developmentUrl);
  } else {
    void window.loadFile(path.join(moduleDirectory, "../../dist/index.html"));
  }
}

async function savePrivateSnapshot(scan: MusicScan): Promise<void> {
  const snapshotsDirectory = path.join(app.getPath("userData"), "Snapshots");
  await mkdir(snapshotsDirectory, { recursive: true, mode: 0o700 });
  await chmod(snapshotsDirectory, 0o700);
  const libraryKey = createHash("sha256").update(scan.libraryId).digest("hex").slice(0, 20);
  const destination = path.join(snapshotsDirectory, `${libraryKey}.json`);
  await writeFile(destination, JSON.stringify(scan), { encoding: "utf8", mode: 0o600 });
  await chmod(destination, 0o600);
}

app.whenReady().then(() => {
  ipcMain.handle("music:is-running", () => isMusicRunning());
  ipcMain.handle("music:open", () => openMusic());
  ipcMain.handle("music:scan", async (event) => {
    try {
      const scan = await scanMusicLibrary((progress) => {
        if (!event.sender.isDestroyed()) event.sender.send("music:scan-progress", progress);
      });
      await savePrivateSnapshot(scan);
      return { ok: true as const, scan };
    } catch (error) {
      const message = error instanceof Error ? error.message : "The scan could not be completed.";
      return {
        ok: false as const,
        code: error instanceof MusicNotRunningError ? "music-not-running" : "scan-failed",
        message,
      };
    }
  });
  ipcMain.handle("preview:export", async (_event, csv: unknown) => {
    if (typeof csv !== "string" || csv.length > 100 * 1024 * 1024) {
      return { ok: false as const, message: "The preview data was invalid." };
    }
    const result = await dialog.showSaveDialog({
      title: "Export Preview",
      defaultPath: `Music Title Preview ${new Date().toISOString().slice(0, 10)}.csv`,
      filters: [{ name: "CSV", extensions: ["csv"] }],
    });
    if (result.canceled || !result.filePath) return { ok: false as const, canceled: true };
    await writeFile(result.filePath, `\uFEFF${csv}`, "utf8");
    return { ok: true as const, filePath: result.filePath };
  });

  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => app.quit());
