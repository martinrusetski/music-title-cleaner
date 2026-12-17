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

export interface MusicNormalizerApi {
  openSettings(): Promise<void>;
  setInterfaceAppearance(value: { dark: boolean }): Promise<void>;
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
  openHistory(): Promise<void>;
  listHistory(): Promise<HistoryBatch[]>;
  previewRestore(batchId: string, operationIds?: string[]): Promise<RestorePreviewResult>;
  restore(batchId: string, operationIds: string[]): Promise<RestoreResult>;
  forgetHistory(batchId: string): Promise<ForgetHistoryResult>;
}
