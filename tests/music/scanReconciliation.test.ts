import { describe, expect, it } from "vitest";
import { applyHistoryBatchToScan } from "../../src/music/scanReconciliation";
import type { MusicScan } from "../../src/music/types";
import { createProposalRows } from "../../src/renderer/proposals";
import type { HistoryBatch, HistoryOperation } from "../../src/shared/history";
import { DEFAULT_SETTINGS } from "../../src/renderer/viewTypes";

function scan(): MusicScan {
  return {
    libraryId: "library",
    scannedAt: "2026-09-09T00:00:00.000Z",
    tracks: [{
      persistentId: "track-1",
      databaseId: null,
      name: "Song (2011 Remaster)",
      album: "Album (Deluxe Edition)",
      artist: "Artist",
      albumArtist: "Artist",
      cloudStatus: "matched",
      trackClass: "file track",
      mediaKind: "song",
      releaseDate: null,
      sortName: null,
      sortAlbum: null,
      trackNumber: 1,
      discNumber: 1,
      trackCount: 1,
      discCount: 1,
      duration: 180,
      compilation: false,
      hasLocation: true,
    }],
  };
}

function operation(field: "name" | "album", status: HistoryOperation["status"]): HistoryOperation {
  return {
    id: `${field}-operation`,
    persistentId: "track-1",
    artist: "Artist",
    albumArtist: "Artist",
    albumGroupId: "album",
    trackTitle: "Song (2011 Remaster)",
    trackAlbum: "Album (Deluxe Edition)",
    field,
    originalValue: field === "name" ? "Song (2011 Remaster)" : "Album (Deluxe Edition)",
    intendedValue: field === "name" ? "Song" : "Album",
    status,
  };
}

function batch(operations: HistoryOperation[]): HistoryBatch {
  return {
    version: 1,
    id: "batch",
    libraryId: "library",
    createdAt: "2026-09-09T00:00:00.000Z",
    updatedAt: "2026-09-09T00:00:01.000Z",
    status: "completed",
    operations,
  };
}

describe("applyHistoryBatchToScan", () => {
  it("removes a fully resolved track from the proposal list", () => {
    const current = scan();
    expect(createProposalRows(current, DEFAULT_SETTINGS)).toHaveLength(1);

    const updated = applyHistoryBatchToScan(current, batch([
      operation("name", "applied"),
      operation("album", "applied"),
    ]));

    expect(createProposalRows(updated, DEFAULT_SETTINGS)).toHaveLength(0);
  });

  it("keeps only the failed part of a partial change visible", () => {
    const updated = applyHistoryBatchToScan(scan(), batch([
      operation("name", "applied"),
      operation("album", "failed"),
    ]));

    expect(updated.tracks[0]).toMatchObject({ name: "Song", album: "Album (Deluxe Edition)" });
    expect(createProposalRows(updated, DEFAULT_SETTINGS)[0]).toMatchObject({
      title: { original: "Song", proposed: "Song" },
      album: { original: "Album (Deluxe Edition)", proposed: "Album" },
    });
  });

  it("shows the unfinished side of a partial album rename as Review needed", () => {
    const current = scan();
    current.tracks[0].name = "First song";
    current.tracks.push({
      ...current.tracks[0],
      persistentId: "track-2",
      name: "Second song",
      trackNumber: 2,
      trackCount: 2,
    });
    current.tracks[0].trackCount = 2;
    const partial = operation("album", "applied");
    const skipped = { ...partial, id: "skipped-album", persistentId: "track-2", trackTitle: "Second song", status: "skipped" as const };

    const updated = applyHistoryBatchToScan(current, batch([partial, skipped]));
    const rows = createProposalRows(updated, DEFAULT_SETTINGS);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      persistentId: "track-2",
      status: "review_needed",
      album: { original: "Album (Deluxe Edition)", proposed: "Album", status: "blocked" },
    });
  });

  it("reconciles a confirmed restore back to the original value", () => {
    const current = scan();
    current.tracks[0].name = "Song";
    const restored = operation("name", "applied");
    restored.restoreStatus = "restored";

    expect(applyHistoryBatchToScan(current, batch([restored])).tracks[0].name).toBe("Song (2011 Remaster)");
  });
});
