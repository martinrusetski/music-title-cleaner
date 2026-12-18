import type { MusicScan, ScanProgress } from "../music/types.js";
import type {
  ApplyRequest,
  ApplyResult,
  ForgetHistoryResult,
  HistoryBatch,
  SnapshotUpdate,
  RestorePreviewResult,
  RestoreResult,
  WriterProgress,
} from "./history.js";

export type ScanResult =
  | { ok: true; scan: MusicScan }
  | { ok: false; code: "music-not-running" | "scan-failed" | "canceled"; message: string };

export type CachedScanResult =
  | { ok: true; scan: MusicScan | null }
  | { ok: false; message: string };

export type ScopeFilter = "all" | "ready" | "review" | "not-eligible" | "ignored";
export type InterfaceCommand = "settings" | "find" | "update-library" | "export-preview" | "review-apply" | "song-info" | ScopeFilter;
export interface InterfaceMenuState { canScan: boolean; canExport: boolean; canReview: boolean; canShowInfo: boolean; hasPreview: boolean; modalOpen: boolean; filter: ScopeFilter }
export type WindowControl = "close" | "minimize" | "zoom" | "title-double-click";
export interface WindowState { focused: boolean; maximized: boolean; minimizable?: boolean; maximizable?: boolean }

/** The highlighted song as Song Info shows it. */
export interface SongInfoRow {
  originalSong: string;
  proposedSong?: string;
  originalAlbum: string;
  proposedAlbum?: string;
  artist: string;
  status: "ready" | "review" | "not-eligible";
  reason: string;
  ignored: boolean;
  conflictingRecords?: string[];
  trackNumber: number;
  trackCount: number;
  discNumber: number;
  source: string;
}
/** What the main window sends to the Song Info panel window. */
export interface SongInfoView { count: number; row: SongInfoRow | null; eligibleCount: number; checkedCount: number; allIgnored: boolean; disabled: boolean }
/** Song Info buttons act on the main window's highlighted songs. */
export type SongInfoAction = "check" | "uncheck" | "ignore" | "unignore";

/** What the About window shows. The build number exists only in a packaged app. */
export interface AboutInfo { name: string; version: string; build?: string; copyright: string }
/** Pages the app links to; the main process holds their addresses. */
export type ExternalLink = "website" | "source" | "license" | "help";
/** Sparkle runs only in a packaged app; `automatic` is its "Check for updates automatically" setting. */
export interface UpdateSettings { available: boolean; automatic: boolean }

export interface MusicNormalizerApi {
  openSettings(): Promise<void>;
  windowControl(action: WindowControl): Promise<void>;
  getWindowState(): Promise<Required<WindowState>>;
  onWindowState(listener: (state: WindowState) => void): () => void;
  stopApply(): Promise<void>;
  setInterfaceMenuState(value: InterfaceMenuState): Promise<void>;
  onInterfaceCommand(listener: (command: InterfaceCommand) => void): () => void;
  isMusicRunning(): Promise<boolean>;
  openMusic(): Promise<void>;
  loadCachedScan(): Promise<CachedScanResult>;
  scan(): Promise<ScanResult>;
  refresh(): Promise<ScanResult>;
  /** Stops the running scan or refresh; it then resolves with code "canceled". */
  stopScan(): Promise<void>;
  onScanProgress(listener: (progress: ScanProgress) => void): () => void;
  exportPreview(csv: string): Promise<
    | { ok: true; filePath: string }
    | { ok: false; canceled?: boolean; message?: string }
  >;
  apply(request: ApplyRequest): Promise<ApplyResult>;
  onWriterProgress(listener: (progress: WriterProgress) => void): () => void;
  onSnapshotUpdated(listener: (batch: SnapshotUpdate) => void): () => void;
  /** Main window: show or hide the Song Info panel window, and keep it up to date. */
  showSongInfo(): Promise<void>;
  hideSongInfo(): Promise<void>;
  updateSongInfo(view: SongInfoView): Promise<void>;
  onSongInfoAction(listener: (action: SongInfoAction) => void): () => void;
  /** The user closed the panel window (its close button, Escape or Command-W). */
  onSongInfoClosed(listener: () => void): () => void;
  /** Song Info panel window. */
  getSongInfo(): Promise<SongInfoView | null>;
  onSongInfoView(listener: (view: SongInfoView) => void): () => void;
  songInfoAction(action: SongInfoAction): Promise<void>;
  /** Fits the panel window to its content height. */
  resizeSongInfo(height: number): Promise<void>;
  openHistory(): Promise<void>;
  listHistory(): Promise<HistoryBatch[]>;
  previewRestore(batchId: string, operationIds?: string[]): Promise<RestorePreviewResult>;
  restore(batchId: string, operationIds: string[]): Promise<RestoreResult>;
  forgetHistory(batchId: string): Promise<ForgetHistoryResult>;
  getAboutInfo(): Promise<AboutInfo>;
  openLink(link: ExternalLink): Promise<void>;
  getUpdateSettings(): Promise<UpdateSettings>;
  setAutomaticUpdates(value: boolean): Promise<void>;
}
