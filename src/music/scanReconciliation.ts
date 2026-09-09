import type { SnapshotUpdate, HistoryOperation } from "../shared/history.js";
import type { MusicScan, MusicTrackRecord } from "./types.js";

function confirmedValue(operation: HistoryOperation): string | null {
  if (operation.restoreStatus === "restored") return operation.originalValue;
  if (operation.status === "applied") return operation.intendedValue;
  return null;
}

export function applyHistoryBatchToScan(scan: MusicScan, batch: SnapshotUpdate): MusicScan {
  if (scan.libraryId !== batch.libraryId) return scan;

  const changes = new Map<string, Partial<Pick<MusicTrackRecord, "name" | "album">>>();
  for (const operation of batch.operations) {
    const value = confirmedValue(operation);
    if (value === null) continue;
    const current = changes.get(operation.persistentId) ?? {};
    if (operation.field === "name") current.name = value;
    else current.album = value;
    changes.set(operation.persistentId, current);
  }
  if (changes.size === 0) return scan;

  let changed = false;
  const tracks = scan.tracks.map((track) => {
    if (!track.persistentId) return track;
    const update = changes.get(track.persistentId);
    if (!update) return track;
    const next = { ...track, ...update };
    if (next.name === track.name && next.album === track.album) return track;
    changed = true;
    return next;
  });
  return changed ? { ...scan, tracks } : scan;
}
