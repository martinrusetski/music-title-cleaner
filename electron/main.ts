import { app, BrowserWindow, dialog, ipcMain, Menu, screen, shell, systemPreferences } from "electron";
import { existsSync, readFileSync, readlinkSync, renameSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  isMusicRunning,
  MusicNotRunningError,
  openMusic,
  scanMusicSafetyState,
  scanMusicLibrary,
  refreshMusicLibrary,
  ScanCanceledError,
} from "../src/music/appleMusicAdapter.js";
import type { MusicScan, ScanProgress } from "../src/music/types.js";
import { SnapshotStore } from "../src/music/snapshotStore.js";
import { readMusicTrack, writeMusicBatchIfCurrent, writeMusicFieldIfCurrent } from "../src/music/appleMusicWriter.js";
import { HistoryStore } from "../src/history/historyStore.js";
import { WriterService } from "../src/writer/writerService.js";
import { DEFAULT_NORMALIZER_SETTINGS } from "../src/domain/proposals.js";
import type { ApplyRequest } from "../src/shared/history.js";
import type { AboutInfo, ExternalLink, InterfaceCommand, InterfaceMenuState, SongInfoView, UpdateSettings } from "../src/shared/api.js";

const moduleDirectory = path.dirname(fileURLToPath(import.meta.url));
const FILTERS = ["all", "ready", "review", "not-eligible", "ignored"];
let historyWindow: BrowserWindow | null = null;
let aboutWindow: BrowserWindow | null = null;
let settingsWindow: BrowserWindow | null = null;
let mainWindow: BrowserWindow | null = null;
let songInfoWindow: BrowserWindow | null = null;
let songInfoView: SongInfoView | null = null;
/** The main window wants Song Info open; it stays hidden while another app is active. */
let songInfoWanted = false;
/** The panel is shown only once it has fitted itself to its content. */
let songInfoSized = false;
let quitting = false;
const SONG_INFO_ACTIONS = ["check", "uncheck", "ignore", "unignore"];
const SONG_INFO_WIDTH = 260;
let historyStore: HistoryStore;
let snapshotStore: SnapshotStore;
let writerService: WriterService;
let quitAfterCurrentGroup = false;
let allowQuit = false;

const LINKS: Record<ExternalLink, string> = {
  website: "https://martinrusetski.com",
  source: "https://github.com/martinrusetski/music-title-cleaner",
  license: "https://github.com/martinrusetski/music-title-cleaner/blob/main/LICENSE",
  help: "https://github.com/martinrusetski/music-title-cleaner#readme",
};

/** The Node-API addon in native/sparkle-bridge.m. */
interface SparkleBridge {
  start(): void;
  checkForUpdates(): void;
  automaticallyChecks(): boolean;
  setAutomaticallyChecks(value: boolean): void;
}

/**
 * Starts Sparkle, which scripts/build-app.sh puts in the packaged app's Contents/Frameworks with the addon.
 * Development runs have neither, so they have no updater and no Check for Updates.
 */
function startUpdater(): SparkleBridge | null {
  if (!app.isPackaged) return null;
  try {
    const bridge = createRequire(import.meta.url)(path.join(process.resourcesPath, "../Frameworks/SparkleBridge.node")) as SparkleBridge;
    bridge.start();
    return bridge;
  } catch (error) {
    console.error("Sparkle could not start:", error);
    return null;
  }
}

/** The build number Sparkle compares, from the packaged app's Info.plist. */
function buildNumber(): string | undefined {
  if (!app.isPackaged) return undefined;
  try {
    return readFileSync(path.join(process.resourcesPath, "../Info.plist"), "utf8").match(/<key>CFBundleVersion<\/key>\s*<string>([^<]*)<\/string>/)?.[1];
  } catch {
    return undefined;
  }
}

function isApplyRequest(value: unknown): value is ApplyRequest {
  if (!value || typeof value !== "object") return false;
  const request = value as { libraryId?: unknown; tracks?: unknown; automaticRules?: unknown };
  if (typeof request.libraryId !== "string" || !Array.isArray(request.tracks) || request.tracks.length > 10_000) return false;
  if (!Array.isArray(request.automaticRules) || request.automaticRules.some((rule) => !DEFAULT_NORMALIZER_SETTINGS.automaticRules.has(rule))) return false;
  const isChange = (change: unknown) => {
    if (change === undefined) return true;
    if (!change || typeof change !== "object") return false;
    const candidate = change as Record<string, unknown>;
    return typeof candidate.original === "string" &&
      typeof candidate.intended === "string" &&
      (candidate.approval === undefined || candidate.approval === "automatic" || candidate.approval === "manual");
  };
  return request.tracks.every((track) => {
    if (!track || typeof track !== "object") return false;
    const candidate = track as Record<string, unknown>;
    return typeof candidate.persistentId === "string" &&
      typeof candidate.artist === "string" &&
      typeof candidate.albumArtist === "string" &&
      typeof candidate.albumGroupId === "string" &&
      typeof candidate.currentTitle === "string" &&
      typeof candidate.currentAlbum === "string" &&
      isChange(candidate.title) &&
      isChange(candidate.album);
  });
}

/** Whether the Electron app that owns this data folder is running: its single-instance lock names its pid. */
function folderInUse(folder: string): boolean {
  try {
    const pid = Number(readlinkSync(path.join(folder, "SingletonLock")).split("-").pop());
    if (!Number.isInteger(pid) || pid <= 0) return false;
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

// The saved scan, settings and history live in Application Support/Music Title Cleaner. Builds from before
// the rename kept them in "music-title-normalizer", which moves over on the first launch, unless an old
// build still has it open.
const dataFolder = path.join(app.getPath("appData"), "Music Title Cleaner");
const oldDataFolder = path.join(app.getPath("appData"), "music-title-normalizer");
if (!existsSync(dataFolder) && existsSync(oldDataFolder) && !folderInUse(oldDataFolder)) {
  try {
    renameSync(oldDataFolder, dataFolder);
  } catch (error) {
    console.error("The saved data could not be moved:", error);
  }
}
app.setPath("userData", existsSync(dataFolder) || !existsSync(oldDataFolder) ? dataFolder : oldDataFolder);
app.setName("Music Title Cleaner");

if (!app.requestSingleInstanceLock()) app.quit();
app.on("second-instance", () => {
  const window = mainWindow ?? BrowserWindow.getAllWindows()[0];
  if (window) {
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
  }
});

function finishDeferredQuit(): void {
  if (!quitAfterCurrentGroup) return;
  allowQuit = true;
  app.quit();
}

/** System language with the macOS region (e.g. en-PL), which Intl uses for date and time order and the 24-hour clock. */
function formatLocale(): string {
  const language = app.getSystemLocale().split(/[-_]/)[0] || "en";
  const country = app.getLocaleCountryCode();
  return /^[A-Z]{2}$/.test(country) ? `${language}-${country}` : app.getSystemLocale();
}

function loadWindow(window: BrowserWindow, route?: "history" | "settings" | "song-info" | "about"): void {
  const developmentUrl = process.env.VITE_DEV_SERVER_URL;
  if (developmentUrl) {
    const url = new URL(developmentUrl);
    if (route) url.searchParams.set("window", route);
    url.searchParams.set("locale", formatLocale());
    void window.loadURL(url.toString());
  } else {
    // The system locale carries the macOS region, so dates follow it rather than the app's language.
    void window.loadFile(path.join(moduleDirectory, "../../dist/index.html"), { query: { ...(route ? { window: route } : {}), locale: formatLocale() } });
  }
}

// The renderer draws Mavericks window chrome, including the traffic lights and the window's corner shape.
// The window is frameless and transparent with native rounding off, because modern macOS corners are far rounder than Mavericks'.
function aquaWindow(options: Electron.BrowserWindowConstructorOptions): BrowserWindow {
  const window = new BrowserWindow({
    frame: false,
    roundedCorners: false,
    transparent: true,
    backgroundColor: "#00000000",
    fullscreenable: false,
    show: false,
    ...options,
    webPreferences: {
      preload: path.join(moduleDirectory, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  // Focus moves between the main window and Song Info as a blur then a focus; wait for both before redrawing.
  const sendFocus = () => setImmediate(() => {
    const paired = window === mainWindow || window === songInfoWindow;
    for (const target of paired ? [mainWindow, songInfoWindow] : [window]) if (target) sendWindowState(target);
  });
  for (const name of ["focus", "blur", "maximize", "unmaximize"] as const) window.on(name as "focus", sendFocus);
  return window;
}

/** Song Info is a utility panel: like a Mavericks main window and its panel, both look active while either has focus. */
function chromeFocused(window: BrowserWindow): boolean {
  const pair = [mainWindow, songInfoWindow];
  if (!pair.includes(window)) return window.isFocused();
  return pair.some((candidate) => candidate && !candidate.isDestroyed() && candidate.isFocused());
}

function sendWindowState(window: BrowserWindow): void {
  if (window.isDestroyed() || window.webContents.isDestroyed()) return;
  window.webContents.send("window:state-changed", { focused: chromeFocused(window), maximized: window.isMaximized() });
}

function liveSongInfoWindow(): BrowserWindow | null {
  return songInfoWindow && !songInfoWindow.isDestroyed() ? songInfoWindow : null;
}

/** Hides the panel; when it had focus, the main window takes it back. */
function hideSongInfo(): void {
  const panel = liveSongInfoWindow();
  if (!panel?.isVisible()) return;
  const hadFocus = panel.isFocused();
  panel.hide();
  if (hadFocus && mainWindow && !mainWindow.isDestroyed()) mainWindow.focus();
}

// Song Info is its own window, independent of the main window's frame. It floats above the app's windows,
// is not listed in the Window menu, and hides while another app is active, as Mavericks utility panels do.
// It opens without taking focus, so the song list keeps the keyboard.
function showSongInfo(): void {
  songInfoWanted = true;
  const existing = liveSongInfoWindow();
  if (existing) {
    if (songInfoSized && !existing.isVisible() && BrowserWindow.getFocusedWindow()) existing.showInactive();
    return;
  }
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const main = mainWindow.getBounds();
  const area = screen.getDisplayMatching(main).workArea;
  const panel = aquaWindow({
    x: Math.max(area.x, Math.min(main.x + main.width - 30 - SONG_INFO_WIDTH, area.x + area.width - SONG_INFO_WIDTH)),
    y: Math.max(area.y, main.y + 120),
    width: SONG_INFO_WIDTH, height: 360,
    resizable: false, minimizable: false, maximizable: false, title: "Song Info",
  });
  panel.setAlwaysOnTop(true, "floating");
  panel.excludedFromShownWindowsMenu = true;
  songInfoWindow = panel;
  songInfoSized = false;
  // Closing the panel (its close button, Escape or Command-W) hides it for reuse and tells the main window.
  panel.on("close", (event) => {
    if (quitting || !mainWindow || mainWindow.isDestroyed()) return;
    event.preventDefault();
    songInfoWanted = false;
    hideSongInfo();
    mainWindow.webContents.send("song-info:closed");
  });
  panel.on("closed", () => { if (songInfoWindow === panel) { songInfoWindow = null; songInfoSized = false; } });
  loadWindow(panel, "song-info");
}

function createWindow(): void {
  const window = aquaWindow({ width: 1120, height: 640, minWidth: 720, minHeight: 420, title: "Music Title Cleaner" });

  mainWindow = window;
  window.on("closed", () => {
    mainWindow = null;
    songInfoWanted = false;
    liveSongInfoWindow()?.destroy();
  });

  window.once("ready-to-show", () => window.show());
  loadWindow(window);
}

function openHistoryWindow(): void {
  if (historyWindow && !historyWindow.isDestroyed()) {
    historyWindow.show();
    historyWindow.focus();
    return;
  }
  historyWindow = aquaWindow({ width: 720, height: 440, minWidth: 520, minHeight: 300, title: "History" });
  historyWindow.once("ready-to-show", () => historyWindow?.show());
  historyWindow.on("closed", () => { historyWindow = null; });
  loadWindow(historyWindow, "history");
}

function openSettingsWindow(): void {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    if (settingsWindow.isMinimized()) settingsWindow.restore();
    settingsWindow.show(); settingsWindow.focus(); return;
  }
  // A packaged app adds the Updates row.
  settingsWindow = aquaWindow({ width: 460, height: updater ? 335 : 292, resizable: false, maximizable: false, minimizable: false, fullscreenable: false, title: "Preferences" });
  settingsWindow.once("ready-to-show", () => settingsWindow?.show());
  settingsWindow.on("closed", () => { settingsWindow = null; });
  loadWindow(settingsWindow, "settings");
}

// Like the Mavericks About panel: close button only, and one window however often it's chosen.
function openAboutWindow(): void {
  if (aboutWindow && !aboutWindow.isDestroyed()) { aboutWindow.show(); aboutWindow.focus(); return; }
  aboutWindow = aquaWindow({ width: 284, height: 276, resizable: false, maximizable: false, minimizable: false, title: `About ${app.getName()}` });
  aboutWindow.once("ready-to-show", () => aboutWindow?.show());
  aboutWindow.on("closed", () => { aboutWindow = null; });
  loadWindow(aboutWindow, "about");
}

function broadcastSnapshotUpdate(batch: import("../src/shared/history.js").SnapshotUpdate): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.webContents.isDestroyed()) window.webContents.send("music:snapshot-updated", batch);
  }
}

let updater: SparkleBridge | null = null;

app.whenReady().then(() => {
  updater = startUpdater();
  const checkForUpdates = updater ? [{ label: "Check for Updates…", click: () => updater?.checkForUpdates() }] : [];
  const command = (value: InterfaceCommand) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.show(); mainWindow.focus();
    mainWindow.webContents.send("ui:command", value);
  };
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: app.getName(), submenu: [{ label: `About ${app.getName()}`, click: openAboutWindow }, ...checkForUpdates, { type: "separator" }, { id: "settings", label: "Preferences…", accelerator: "CmdOrCtrl+,", click: openSettingsWindow }, { type: "separator" }, { role: "services" }, { type: "separator" }, { role: "hide" }, { role: "hideOthers" }, { role: "unhide" }, { type: "separator" }, { role: "quit" }] },
    { label: "File", submenu: [
      { id: "scan", label: "Scan Library", accelerator: "CmdOrCtrl+R", enabled: false, click: () => command("update-library") },
      { id: "review", label: "Apply…", enabled: false, click: () => command("review-apply") },
      { type: "separator" },
      { id: "export", label: "Export Preview…", enabled: false, click: () => command("export-preview") },
      { type: "separator" }, { role: "close" },
    ] },
    { label: "Edit", submenu: [{ role: "undo" }, { role: "redo" }, { type: "separator" }, { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "delete" }, { role: "selectAll" }, { type: "separator" }, { id: "find", label: "Find", accelerator: "CmdOrCtrl+F", click: () => command("find") }] },
    { label: "View", submenu: [
      { id: "song-info", label: "Song Info", accelerator: "CmdOrCtrl+I", enabled: false, click: () => command("song-info") },
      { id: "history", label: "History", accelerator: "CmdOrCtrl+Shift+H", click: openHistoryWindow },
      { type: "separator" },
      ...([["all", "All"], ["ready", "Ready"], ["review", "Needs Review"], ["not-eligible", "Not Eligible"], ["ignored", "Ignored"]] as const).map(([value, label], index) => ({ id: `filter-${value}`, label, accelerator: `CmdOrCtrl+${index + 1}`, type: "radio" as const, checked: value === "all", click: () => command(value) })),
      { type: "separator" }, { role: "togglefullscreen" },
    ] },
    { role: "windowMenu" },
    { role: "help", submenu: [{ label: `${app.getName()} Help`, click: () => void shell.openExternal(LINKS.help) }] },
  ]));
  ipcMain.handle("settings:open", openSettingsWindow);
  ipcMain.handle("about:info", (): AboutInfo => ({ name: app.getName(), version: app.getVersion(), build: buildNumber(), copyright: "© 2026 Martin Rusetski" }));
  ipcMain.handle("link:open", (_event, link: unknown) => {
    if (typeof link === "string" && Object.hasOwn(LINKS, link)) return shell.openExternal(LINKS[link as ExternalLink]);
  });
  ipcMain.handle("updates:settings", (): UpdateSettings => ({ available: Boolean(updater), automatic: updater?.automaticallyChecks() ?? false }));
  ipcMain.handle("updates:set-automatic", (_event, value: unknown) => {
    if (typeof value === "boolean") updater?.setAutomaticallyChecks(value);
  });
  ipcMain.handle("ui:menu-state", (event, value: unknown) => {
    if (event.sender !== mainWindow?.webContents || !value || typeof value !== "object") return;
    const state = value as InterfaceMenuState;
    if (![state.canScan, state.canExport, state.canReview, state.hasPreview, state.modalOpen, state.canShowInfo].every((flag) => typeof flag === "boolean") || !FILTERS.includes(state.filter)) throw new Error("Invalid interface menu state.");
    const menu = Menu.getApplicationMenu();
    const enable = (id: string, enabled: boolean) => { const item = menu?.getMenuItemById(id); if (item) item.enabled = enabled; };
    enable("scan", state.canScan && !state.modalOpen); enable("export", state.canExport && !state.modalOpen); enable("review", state.canReview && !state.modalOpen);
    for (const id of ["settings", "history"]) enable(id, !state.modalOpen);
    enable("find", state.hasPreview && !state.modalOpen);
    enable("song-info", state.canShowInfo && !state.modalOpen);
    for (const filter of FILTERS) {
      const item = menu?.getMenuItemById(`filter-${filter}`);
      if (item) { item.checked = state.filter === filter; item.enabled = state.hasPreview && !state.modalOpen; }
    }
  });
  ipcMain.handle("window:control", (event, action: unknown) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    if (!window || window.isDestroyed()) return;
    if (action === "close") window.close();
    else if (action === "minimize" && window.isMinimizable()) window.minimize();
    else if (action === "zoom" && window.isMaximizable()) {
      if (window.isMaximized()) window.unmaximize(); else window.maximize();
    } else if (action === "title-double-click") {
      const preference = systemPreferences.getUserDefault("AppleActionOnDoubleClick", "string");
      if (preference === "Minimize" && window.isMinimizable()) window.minimize();
      else if (preference !== "None" && window.isMaximizable()) { if (window.isMaximized()) window.unmaximize(); else window.maximize(); }
    }
  });
  ipcMain.handle("window:state", (event) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    return { focused: Boolean(window && chromeFocused(window)), maximized: Boolean(window?.isMaximized()), minimizable: Boolean(window?.isMinimizable()), maximizable: Boolean(window?.isMaximizable()) };
  });
  historyStore = new HistoryStore(path.join(app.getPath("userData"), "History"));
  snapshotStore = new SnapshotStore(path.join(app.getPath("userData"), "Snapshots"));
  historyStore.recoverInterrupted();
  writerService = new WriterService(historyStore, {
    readSafetyState: scanMusicSafetyState,
    readTrack: readMusicTrack,
    writeIfCurrent: writeMusicFieldIfCurrent,
    writeBatchIfCurrent: writeMusicBatchIfCurrent,
  }, (progress) => {
    for (const window of BrowserWindow.getAllWindows()) {
      if (!window.webContents.isDestroyed()) window.webContents.send("writer:progress", progress);
    }
  });
  ipcMain.handle("music:is-running", () => isMusicRunning());
  ipcMain.handle("music:open", () => openMusic());
  ipcMain.handle("music:cached-scan", async () => {
    try {
      return { ok: true as const, scan: await snapshotStore.loadLatest() };
    } catch (error) {
      return { ok: false as const, message: error instanceof Error ? error.message : "The saved scan could not be opened." };
    }
  });
  // One library read runs at a time; Stop aborts it and kills its osascript processes.
  let activeRead: AbortController | null = null;
  const readLibrary = async (
    event: Electron.IpcMainInvokeEvent,
    read: (onProgress: (progress: ScanProgress) => void, signal: AbortSignal) => Promise<MusicScan>,
    fallbackMessage: string,
  ) => {
    activeRead?.abort();
    const controller = new AbortController();
    activeRead = controller;
    try {
      const scan = await read((progress) => {
        if (!controller.signal.aborted && !event.sender.isDestroyed()) event.sender.send("music:scan-progress", progress);
      }, controller.signal);
      if (controller.signal.aborted) throw new ScanCanceledError();
      await snapshotStore.save(scan);
      return { ok: true as const, scan };
    } catch (error) {
      const canceled = error instanceof ScanCanceledError || controller.signal.aborted;
      if (!canceled && error instanceof Error && error.cause) console.error("Music read failed:", error.cause);
      return {
        ok: false as const,
        code: canceled ? "canceled" as const : error instanceof MusicNotRunningError ? "music-not-running" as const : "scan-failed" as const,
        message: canceled ? "The scan was stopped." : error instanceof Error ? error.message : fallbackMessage,
      };
    } finally {
      if (activeRead === controller) activeRead = null;
    }
  };
  ipcMain.handle("music:scan", (event) => readLibrary(event, scanMusicLibrary, "The scan could not be completed."));
  ipcMain.handle("music:refresh", (event) => readLibrary(event, async (onProgress, signal) => {
    const previous = await snapshotStore.loadLatest();
    return previous ? refreshMusicLibrary(previous, onProgress, signal) : scanMusicLibrary(onProgress, signal);
  }, "The library could not be updated."));
  ipcMain.handle("music:stop-scan", () => { activeRead?.abort(); });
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
  ipcMain.handle("writer:apply", async (_event, request: unknown) => {
    if (!isApplyRequest(request)) return { ok: false as const, code: "preflight-failed" as const, message: "Something went wrong. Scan again and retry." };
    const result = await writerService.apply(request);
    if (result.ok) {
      broadcastSnapshotUpdate(result.snapshotUpdate);
      try {
        await snapshotStore.apply(result.snapshotUpdate);
      } catch {
        result.snapshotWarning = "Update the library before applying more changes.";
      }
    }
    finishDeferredQuit();
    return result;
  });
  ipcMain.handle("writer:stop", () => { if (writerService.isBusy()) writerService.requestStopAfterCurrent(); });
  ipcMain.handle("song-info:show", (event) => { if (event.sender === mainWindow?.webContents) showSongInfo(); });
  ipcMain.handle("song-info:hide", (event) => {
    if (event.sender !== mainWindow?.webContents) return;
    songInfoWanted = false;
    hideSongInfo();
  });
  ipcMain.handle("song-info:update", (event, view: unknown) => {
    if (event.sender !== mainWindow?.webContents || !view || typeof view !== "object") return;
    songInfoView = view as SongInfoView;
    const panel = liveSongInfoWindow();
    if (panel && !panel.webContents.isDestroyed()) panel.webContents.send("song-info:view", songInfoView);
  });
  ipcMain.handle("song-info:get", (event) => event.sender === liveSongInfoWindow()?.webContents ? songInfoView : null);
  ipcMain.handle("song-info:act", (event, action: unknown) => {
    if (event.sender !== liveSongInfoWindow()?.webContents || typeof action !== "string" || !SONG_INFO_ACTIONS.includes(action)) return;
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("song-info:action", action);
  });
  // The panel hugs its content, scrolling only when that would run past the bottom of the screen.
  ipcMain.handle("song-info:resize", (event, height: unknown) => {
    const panel = liveSongInfoWindow();
    if (!panel || event.sender !== panel.webContents || typeof height !== "number" || !Number.isFinite(height)) return;
    const bounds = panel.getBounds();
    const area = screen.getDisplayMatching(bounds).workArea;
    const room = area.y + area.height - bounds.y;
    const fitted = Math.round(Math.max(Math.min(height, 200), Math.min(height, room)));
    if (fitted !== bounds.height) panel.setBounds({ ...bounds, height: fitted });
    songInfoSized = true;
    if (songInfoWanted && !panel.isVisible() && BrowserWindow.getFocusedWindow()) panel.showInactive();
  });
  app.on("did-resign-active", () => liveSongInfoWindow()?.hide());
  app.on("did-become-active", () => {
    const panel = liveSongInfoWindow();
    if (panel && songInfoWanted && songInfoSized && !panel.isVisible()) panel.showInactive();
  });
  ipcMain.handle("history:open", () => openHistoryWindow());
  ipcMain.handle("history:list", () => historyStore.list());
  ipcMain.handle("history:preview-restore", async (_event, batchId: unknown, operationIds?: unknown) => {
    if (typeof batchId !== "string" || (operationIds !== undefined && (!Array.isArray(operationIds) || operationIds.some((id) => typeof id !== "string")))) {
      return { ok: false as const, message: "The restore request was invalid." };
    }
    try {
      return await writerService.previewRestore(batchId, operationIds as string[] | undefined);
    } finally {
      finishDeferredQuit();
    }
  });
  ipcMain.handle("history:restore", async (_event, batchId: unknown, operationIds: unknown) => {
    if (typeof batchId !== "string" || !Array.isArray(operationIds) || operationIds.some((id) => typeof id !== "string")) {
      return { ok: false as const, code: "preflight-failed" as const, message: "The restore request was invalid." };
    }
    const result = await writerService.restore(batchId, operationIds as string[]);
    if (result.ok) {
      broadcastSnapshotUpdate(result.snapshotUpdate);
      try {
        await snapshotStore.apply(result.snapshotUpdate);
      } catch {
        result.snapshotWarning = "Update the library before applying more changes.";
      }
    }
    finishDeferredQuit();
    return result;
  });
  ipcMain.handle("history:forget", (_event, batchId: unknown) => {
    if (typeof batchId !== "string") return { ok: false as const, message: "The history request was invalid." };
    try {
      const forgotten = historyStore.forget(batchId);
      return forgotten ? { ok: true as const } : { ok: false as const, message: "This history record no longer exists." };
    } catch (error) {
      return { ok: false as const, message: error instanceof Error ? error.message : "This history record cannot be forgotten." };
    }
  });

  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("before-quit", (event) => {
  if (allowQuit || !writerService?.isBusy()) { quitting = true; return; }
  event.preventDefault();
  const choice = dialog.showMessageBoxSync({
    type: "warning",
    title: "Applying changes in Music",
    message: "Applying changes in Music",
    detail: "Stop and Quit finishes the songs in progress, then quits. The rest won’t be changed.",
    buttons: ["Cancel", "Stop and Quit"],
    defaultId: 0,
    cancelId: 0,
  });
  if (choice === 1) {
    quitAfterCurrentGroup = true;
    writerService.requestStopAfterCurrent();
  } else if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
app.on("will-quit", () => historyStore?.close());

app.on("window-all-closed", () => app.quit());
