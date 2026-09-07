import type { MusicScan, ScanProgress } from "../music/types.js";

export type ScanResult =
  | { ok: true; scan: MusicScan }
  | { ok: false; code: "music-not-running" | "scan-failed"; message: string };

export interface MusicNormalizerApi {
  isMusicRunning(): Promise<boolean>;
  openMusic(): Promise<void>;
  scan(): Promise<ScanResult>;
  onScanProgress(listener: (progress: ScanProgress) => void): () => void;
  exportPreview(csv: string): Promise<
    | { ok: true; filePath: string }
    | { ok: false; canceled?: boolean; message?: string }
  >;
}
