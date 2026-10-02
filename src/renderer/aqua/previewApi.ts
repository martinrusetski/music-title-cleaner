// Development-only fixture. It never invokes the Music bridge.
import type { MusicNormalizerApi } from "../../shared/api";
import type { HistoryBatch } from "../../shared/history";
import type { MusicScan, MusicTrackRecord } from "../../music/types";

const names = ["Southern Wind", "Refrain", "Horizon", "The Mother We Share", "We Sink", "Gun", "Night Sky", "Recover"];
const tracks: MusicTrackRecord[] = Array.from({ length: 120 }, (_, index) => ({
  persistentId: `PREVIEW-${index}`, databaseId: String(index), name: `${names[index % names.length]} (2022 Remaster)`,
  album: `Blue ${Math.floor(index / 8) + 1} (Deluxe Edition)`, artist: index % 2 ? "CHVRCHES" : "Akina Nakamori", albumArtist: index % 2 ? "CHVRCHES" : "Akina Nakamori",
  cloudStatus: "matched", trackClass: "file", mediaKind: "song", releaseDate: null, sortName: null, sortAlbum: null,
  trackNumber: index % 8 + 1, discNumber: 1, trackCount: 8, discCount: 1, duration: 210, compilation: false, hasLocation: true,
}));
const scan: MusicScan = { libraryId: "UI-PREVIEW", scannedAt: "2026-10-01T10:00:00Z", tracks };
const history: HistoryBatch[] = ["completed", "restored", "failed"].map((status, batchIndex) => ({
  version: 1, id: `PREVIEW-BATCH-${batchIndex}`, libraryId: "UI-PREVIEW",
  createdAt: `2026-10-0${1 + batchIndex}T10:00:00Z`, updatedAt: `2026-10-0${1 + batchIndex}T10:00:00Z`,
  status: status as HistoryBatch["status"],
  operations: tracks.slice(0, 40).map((track, index) => ({
    id: `PREVIEW-OP-${batchIndex}-${index}`, persistentId: track.persistentId!, artist: track.artist!, albumArtist: track.albumArtist!,
    albumGroupId: track.album!, trackTitle: track.name!, trackAlbum: track.album!, field: "name", originalValue: track.name!,
    intendedValue: track.name!.replace(" (2022 Remaster)", ""), status: status === "failed" ? "failed" : "applied",
    ...(status === "restored" ? { restoreStatus: "restored" as const } : {}),
  })),
}));
const blocked = async (): Promise<never> => { throw new Error("Music operations are disabled in the UI preview."); };
const subscribe = () => () => {};
export const previewApi: MusicNormalizerApi = {
  openSettings: async () => { window.open("/?preview=ui&window=settings", "settings"); },
  setInterfaceAppearance: async () => {},
  setInterfaceMenuState: async () => {}, onInterfaceCommand: subscribe,
  isMusicRunning: async () => false, openMusic: blocked, loadCachedScan: async () => ({ ok: true, scan }),
  scan: async () => ({ ok: true, scan }), refresh: async () => ({ ok: true, scan }),
  onScanProgress: subscribe, onWriterProgress: subscribe, onSnapshotUpdated: subscribe,
  exportPreview: blocked, apply: blocked, restore: blocked, previewRestore: blocked, forgetHistory: blocked,
  listHistory: async () => history, openHistory: async () => { window.open("/?preview=ui&window=history", "history"); },
};
