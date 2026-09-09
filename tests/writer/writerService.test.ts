import { DEFAULT_NORMALIZER_SETTINGS } from "../../src/domain/proposals";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { HistoryStore } from "../../src/history/historyStore";
import type { MusicMutationAdapter } from "../../src/music/appleMusicWriter";
import { historyBatchHasIncompleteAlbumRename, type ApplyRequest, type HistoryBatch, type SafetyScan } from "../../src/shared/history";
import { WriterService } from "../../src/writer/writerService";

const directories: string[] = [];
afterEach(() => {
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true });
});

function createStore(): HistoryStore {
  const directory = mkdtempSync(path.join(os.tmpdir(), "music-writer-"));
  directories.push(directory);
  return new HistoryStore(directory);
}

function applyRequest(): ApplyRequest {
  return { libraryId: "library", automaticRules: [...DEFAULT_NORMALIZER_SETTINGS.automaticRules], tracks: [{
    persistentId: "track-1",
    databaseId: "1",
    artist: "Artist",
    albumArtist: "Artist",
    albumGroupId: "group",
    currentTitle: "Song (Deluxe)",
    currentAlbum: "Album",
    title: { original: "Song (Deluxe)", intended: "Song" },
  }] };
}

function state(name = "Song (Deluxe)"): SafetyScan {
  return { libraryId: "library", tracks: [{ persistentId: "track-1", databaseId: "1", name, album: "Album", artist: "Artist", albumArtist: "Artist", cloudStatus: "matched", trackClass: "file track" }] };
}

function completeAdapter(partial: Pick<MusicMutationAdapter, "readSafetyState" | "readTrack" | "writeIfCurrent">): MusicMutationAdapter {
  return partial;
}

describe("WriterService", () => {
  it("does not discard a selected track from the successful bulk safety scan", async () => {
    const history = createStore();
    const current = state();
    const adapter = completeAdapter({
      readSafetyState: async () => current,
      readTrack: async () => null,
      writeIfCurrent: async () => ({ status: "applied", value: "Song" }),
    });
    const result = await new WriterService(history, adapter).apply(applyRequest());
    expect(result).toMatchObject({ ok: true, batch: { status: "completed", operations: [{ status: "applied" }] } });
    expect(history.list()).toHaveLength(1);
    history.close();
  });

  it("does not repeat per-song library searches after the bulk preflight passes", async () => {
    const history = createStore();
    const current = state();
    current.tracks[0].itemId = "42";
    let writtenItemId: string | undefined;
    const adapter = completeAdapter({
      readSafetyState: async () => current,
      readTrack: async () => { throw new Error("Redundant lookup should not run"); },
      writeIfCurrent: async ({ intended, itemId }) => {
        writtenItemId = itemId;
        return { status: "applied", value: intended };
      },
    });
    const result = await new WriterService(history, adapter).apply(applyRequest());
    expect(result).toMatchObject({ ok: true, batch: { status: "completed", operations: [{ status: "applied" }] } });
    expect(writtenItemId).toBe("42");
    history.close();
  });

  it("keeps large Music writes in bounded batches and journals each boundary", async () => {
    const history = createStore();
    const tracks = Array.from({ length: 64 }, (_, index) => ({
      persistentId: `track-${index}`,
      databaseId: String(index),
      itemId: String(index + 1000),
      name: `Song ${index} (Deluxe)`,
      album: "Album",
      artist: "Artist",
      albumArtist: "Artist",
      cloudStatus: "matched",
      trackClass: "file track",
    }));
    const request: ApplyRequest = {
      automaticRules: [...DEFAULT_NORMALIZER_SETTINGS.automaticRules],
      libraryId: "library",
      tracks: tracks.map((track) => ({
        persistentId: track.persistentId,
        databaseId: track.databaseId,
        artist: track.artist,
        albumArtist: track.albumArtist,
        albumGroupId: "group",
        currentTitle: track.name,
        currentAlbum: track.album,
        title: { original: track.name, intended: track.name.replace(" (Deluxe)", "") },
      })),
    };
    const batchSizes: number[] = [];
    const sendingCounts: number[] = [];
    const progress: number[] = [];
    const adapter = completeAdapter({
      readSafetyState: async () => ({ libraryId: "library", tracks }),
      readTrack: async () => null,
      writeIfCurrent: async () => { throw new Error("Per-field writer should not run"); },
    }) as MusicMutationAdapter & { writeBatchIfCurrent(inputs: unknown[]): Promise<Array<{ status: "applied"; value: string }>> };
    adapter.writeBatchIfCurrent = async (inputs) => {
      batchSizes.push(inputs.length);
      sendingCounts.push(history.list()[0].operations.filter((operation) => operation.status === "sending").length);
      return inputs.map((input) => ({ status: "applied", value: (input as { intended: string }).intended }));
    };
    const result = await new WriterService(history, adapter, (update) => progress.push(update.completed)).apply(request);
    expect(batchSizes).toEqual([25, 25, 14]);
    expect(sendingCounts).toEqual([25, 25, 14]);
    expect(progress).toEqual([0, ...Array.from({ length: 64 }, (_, index) => index + 1)]);
    expect(result).toMatchObject({ ok: true, batch: { status: "completed" } });
    history.close();
  });

  it("stops after the active bounded batch instead of dispatching the remainder", async () => {
    const history = createStore();
    const tracks = Array.from({ length: 30 }, (_, index) => ({
      persistentId: `track-${index}`,
      databaseId: String(index),
      itemId: String(index + 1000),
      name: `Song ${index} (Deluxe)`,
      album: "Album",
      artist: "Artist",
      albumArtist: "Artist",
    }));
    const request: ApplyRequest = {
      automaticRules: [...DEFAULT_NORMALIZER_SETTINGS.automaticRules],
      libraryId: "library",
      tracks: tracks.map((track) => ({
        persistentId: track.persistentId,
        databaseId: track.databaseId,
        artist: track.artist,
        albumArtist: track.albumArtist,
        albumGroupId: "group",
        currentTitle: track.name,
        currentAlbum: track.album,
        title: { original: track.name, intended: track.name.replace(" (Deluxe)", "") },
      })),
    };
    const batchSizes: number[] = [];
    let writer: WriterService;
    const adapter = completeAdapter({
      readSafetyState: async () => ({ libraryId: "library", tracks }),
      readTrack: async () => null,
      writeIfCurrent: async () => { throw new Error("Per-field writer should not run"); },
    }) as MusicMutationAdapter & { writeBatchIfCurrent(inputs: Array<{ intended: string }>): Promise<Array<{ status: "applied"; value: string }>> };
    adapter.writeBatchIfCurrent = async (inputs) => {
      batchSizes.push(inputs.length);
      writer.requestStopAfterCurrent();
      return inputs.map((input) => ({ status: "applied", value: input.intended }));
    };
    writer = new WriterService(history, adapter);
    const result = await writer.apply(request);
    expect(batchSizes).toEqual([25]);
    expect(result).toMatchObject({
      ok: true,
      batch: {
        status: "partial",
        operations: [
          ...Array.from({ length: 25 }, () => expect.objectContaining({ status: "applied" })),
          ...Array.from({ length: 5 }, () => expect.objectContaining({ status: "skipped" })),
        ],
      },
    });
    history.close();
  });

  it("stops before the next group when Music rejects any field", async () => {
    const history = createStore();
    const tracks = Array.from({ length: 30 }, (_, index) => ({
      persistentId: `track-${index}`,
      databaseId: String(index),
      itemId: String(index + 1000),
      name: `Song ${index} (Deluxe)`,
      album: "Album",
      artist: "Artist",
      albumArtist: "Artist",
    }));
    const request: ApplyRequest = {
      automaticRules: [...DEFAULT_NORMALIZER_SETTINGS.automaticRules],
      libraryId: "library",
      tracks: tracks.map((track) => ({
        persistentId: track.persistentId,
        databaseId: track.databaseId,
        artist: track.artist,
        albumArtist: track.albumArtist,
        albumGroupId: "group",
        currentTitle: track.name,
        currentAlbum: track.album,
        title: { original: track.name, intended: track.name.replace(" (Deluxe)", "") },
      })),
    };
    const batchSizes: number[] = [];
    const adapter = completeAdapter({
      readSafetyState: async () => ({ libraryId: "library", tracks }),
      readTrack: async () => null,
      writeIfCurrent: async () => { throw new Error("Per-field writer should not run"); },
    }) as MusicMutationAdapter & { writeBatchIfCurrent(inputs: Array<{ expected: string; intended: string }>): Promise<Array<{ status: "applied" | "stale"; value: string }>> };
    adapter.writeBatchIfCurrent = async (inputs) => {
      batchSizes.push(inputs.length);
      return inputs.map((input, index) => index === 24
        ? { status: "stale", value: input.expected }
        : { status: "applied", value: input.intended });
    };

    const result = await new WriterService(history, adapter).apply(request);

    expect(batchSizes).toEqual([25]);
    expect(result).toMatchObject({
      ok: true,
      batch: {
        status: "partial",
        operations: [
          ...Array.from({ length: 24 }, () => expect.objectContaining({ status: "applied" })),
          ...Array.from({ length: 6 }, () => expect.objectContaining({ status: "skipped" })),
        ],
      },
    });
    history.close();
  });

  it("reconciles a failed Music batch with one fresh bulk read", async () => {
    const history = createStore();
    let reads = 0;
    const adapter: MusicMutationAdapter = {
      readSafetyState: async () => {
        reads += 1;
        return reads === 1 ? state() : state("Song");
      },
      readTrack: async () => { throw new Error("Per-track reconciliation should not run"); },
      writeIfCurrent: async () => { throw new Error("Per-field writer should not run"); },
      writeBatchIfCurrent: async () => { throw new Error("Apple event timed out"); },
    };
    const result = await new WriterService(history, adapter).apply(applyRequest());
    expect(reads).toBe(2);
    expect(result).toMatchObject({ ok: true, batch: { status: "completed", operations: [{ status: "applied", verifiedValue: "Song" }] } });
    history.close();
  });

  it("journals the sending state before dispatch and confirms the readback", async () => {
    const history = createStore();
    let current = state();
    let journalWasDurable = false;
    const adapter = completeAdapter({
      readSafetyState: async () => current,
      readTrack: async () => current.tracks[0],
      writeIfCurrent: async ({ intended }) => {
        journalWasDurable = history.list()[0]?.operations[0]?.status === "sending";
        current = state(intended);
        return { status: "applied", value: intended };
      },
    });
    const result = await new WriterService(history, adapter).apply(applyRequest());
    expect(journalWasDurable).toBe(true);
    expect(result).toMatchObject({ ok: true, batch: { status: "completed", operations: [{ status: "applied" }] } });
    history.close();
  });

  it("writes and records an explicitly approved review proposal", async () => {
    const history = createStore();
    let current = state("Song (XX Anniversary RemiXX)");
    const adapter = completeAdapter({
      readSafetyState: async () => current,
      readTrack: async () => current.tracks[0],
      writeIfCurrent: async ({ intended }) => {
        current = state(intended);
        return { status: "applied", value: intended };
      },
    });
    const request = applyRequest();
    request.tracks[0].currentTitle = "Song (XX Anniversary RemiXX)";
    request.tracks[0].title = { original: "Song (XX Anniversary RemiXX)", intended: "Song", approval: "manual" };
    const result = await new WriterService(history, adapter).apply(request);
    expect(result).toMatchObject({ ok: true, batch: { status: "completed", operations: [{ status: "applied", approval: "manual" }] } });
    history.close();
  });

  it("reconciles a thrown setter when Music contains the intended value", async () => {
    const history = createStore();
    let current = state();
    const adapter = completeAdapter({
      readSafetyState: async () => current,
      readTrack: async () => current.tracks[0],
      writeIfCurrent: async ({ intended }) => {
        current = state(intended);
        throw new Error("Apple event timed out");
      },
    });
    const result = await new WriterService(history, adapter).apply(applyRequest());
    expect(result).toMatchObject({ ok: true, batch: { status: "completed", operations: [{ status: "applied" }] } });
    history.close();
  });

  it("stops before journaling when the fresh bulk preflight finds a same-name peer", async () => {
    const history = createStore();
    const current: SafetyScan = {
      libraryId: "library",
      tracks: [...state().tracks, { ...state().tracks[0], persistentId: "late-peer", databaseId: "2", name: "Song" }],
    };
    let wrote = false;
    const adapter: MusicMutationAdapter = {
      readSafetyState: async () => current,
      readTrack: async () => current.tracks[0],
      writeIfCurrent: async () => {
        wrote = true;
        return { status: "applied", value: "Song" };
      },
    };
    const result = await new WriterService(history, adapter).apply(applyRequest());
    expect(wrote).toBe(false);
    expect(result).toMatchObject({ ok: false, code: "preflight-failed" });
    expect(history.list()).toHaveLength(0);
    history.close();
  });

  it("finalizes the journal when the conditional writer rejects the operation", async () => {
    const history = createStore();
    const current = state();
    const adapter = completeAdapter({
      readSafetyState: async () => current,
      readTrack: async () => current.tracks[0],
      writeIfCurrent: async () => ({ status: "library_mismatch" }),
    });
    const result = await new WriterService(history, adapter).apply(applyRequest());
    expect(result).toMatchObject({ ok: true, batch: { status: "failed", operations: [{ status: "skipped" }] } });
    expect(history.list()[0].status).toBe("failed");
    history.close();
  });

  it("keeps a post-dispatch transport error unknown and stops the remaining batch", async () => {
    const history = createStore();
    const current: SafetyScan = {
      libraryId: "library",
      tracks: [
        ...state().tracks,
        { ...state("Other (Deluxe)").tracks[0], persistentId: "track-2", databaseId: "2" },
      ],
    };
    let writes = 0;
    const adapter = completeAdapter({
      readSafetyState: async () => current,
      readTrack: async (persistentId) => current.tracks.find((track) => track.persistentId === persistentId) ?? null,
      writeIfCurrent: async () => {
        writes += 1;
        throw new Error("Apple event timed out");
      },
    });
    const request = applyRequest();
    request.tracks.push({
      persistentId: "track-2",
      databaseId: "2",
      artist: "Artist",
      albumArtist: "Artist",
      albumGroupId: "group",
      currentTitle: "Other (Deluxe)",
      currentAlbum: "Album",
      title: { original: "Other (Deluxe)", intended: "Other" },
    });
    const result = await new WriterService(history, adapter).apply(request);
    expect(writes).toBe(1);
    expect(result).toMatchObject({
      ok: true,
      batch: { status: "needs_attention", operations: [{ status: "unknown" }, { status: "skipped" }] },
    });
    history.close();
  });

  it("restores only while the current value still equals the app-written value", async () => {
    const history = createStore();
    let current = state();
    const adapter = completeAdapter({
      readSafetyState: async () => current,
      readTrack: async () => current.tracks[0],
      writeIfCurrent: async ({ intended }) => {
        current = state(intended);
        return { status: "applied", value: intended };
      },
    });
    const writer = new WriterService(history, adapter);
    const applied = await writer.apply(applyRequest());
    if (!applied.ok) throw new Error(applied.message);
    current = state("Edited elsewhere");
    const preview = await writer.previewRestore(applied.batch.id);
    expect(preview).toMatchObject({ ok: true, items: [{ eligibility: "changed-since-cleanup" }] });
    const restore = await writer.restore(applied.batch.id, [applied.batch.operations[0].id]);
    expect(restore).toMatchObject({ ok: false, code: "preflight-failed" });
    expect(current.tracks[0].name).toBe("Edited elsewhere");
    history.close();
  });

  it("restores a confirmed value and records the restore", async () => {
    const history = createStore();
    let current = state();
    const adapter = completeAdapter({
      readSafetyState: async () => current,
      readTrack: async () => current.tracks[0],
      writeIfCurrent: async ({ intended }) => {
        current = state(intended);
        return { status: "applied", value: intended };
      },
    });
    const writer = new WriterService(history, adapter);
    const applied = await writer.apply(applyRequest());
    if (!applied.ok) throw new Error(applied.message);
    const restored = await writer.restore(applied.batch.id, [applied.batch.operations[0].id]);
    expect(restored).toMatchObject({ ok: true, batch: { status: "restored", operations: [{ restoreStatus: "restored" }] } });
    expect(current.tracks[0].name).toBe("Song (Deluxe)");
    history.close();
  });

  it("keeps a complete album group valid while members move one at a time", async () => {
    const history = createStore();
    const current: SafetyScan = {
      libraryId: "library",
      tracks: [
        { ...state("One").tracks[0], persistentId: "one", databaseId: "1", album: "Album (Deluxe)" },
        { ...state("Two").tracks[0], persistentId: "two", databaseId: "2", album: "Album (Deluxe)" },
      ],
    };
    const adapter: MusicMutationAdapter = {
      readSafetyState: async () => current,
      readTrack: async (persistentId) => current.tracks.find((track) => track.persistentId === persistentId) ?? null,
      writeIfCurrent: async ({ persistentId, field, expected, intended }) => {
        const track = current.tracks.find((candidate) => candidate.persistentId === persistentId)!;
        const value = field === "name" ? track.name : track.album;
        if (value !== expected) return { status: "stale", value };
        if (field === "name") track.name = intended;
        else track.album = intended;
        return { status: "applied", value: intended };
      },
    };
    const request: ApplyRequest = {
      automaticRules: [...DEFAULT_NORMALIZER_SETTINGS.automaticRules],
      libraryId: "library",
      tracks: current.tracks.map((track) => ({
        persistentId: track.persistentId,
        databaseId: track.databaseId,
        artist: track.artist,
        albumArtist: track.albumArtist,
        albumGroupId: "group",
        currentTitle: track.name,
        currentAlbum: track.album,
        album: { original: "Album (Deluxe)", intended: "Album" },
      })),
    };
    const applied = await new WriterService(history, adapter).apply(request);
    expect(applied).toMatchObject({ ok: true, batch: { status: "completed" } });
    expect(current.tracks.map((track) => track.album)).toEqual(["Album", "Album"]);
    history.close();
  });

  it("resolves an interrupted third value as terminal and permits later work", async () => {
    const history = createStore();
    const interrupted: HistoryBatch = {
      version: 1,
      id: "interrupted",
      libraryId: "library",
      createdAt: "2026-09-08T10:00:00.000Z",
      updatedAt: "2026-09-08T10:00:00.000Z",
      status: "needs_attention",
      operations: [{
        id: "operation",
        persistentId: "track-1",
        databaseId: "1",
        artist: "Artist",
        albumArtist: "Artist",
        albumGroupId: "group",
        trackTitle: "Song (Deluxe)",
        trackAlbum: "Album",
        field: "name",
        originalValue: "Song (Deluxe)",
        intendedValue: "Song",
        status: "unknown",
      }],
    };
    history.save(interrupted);
    let current = state("Edited elsewhere");
    const adapter = completeAdapter({
      readSafetyState: async () => current,
      readTrack: async () => current.tracks[0],
      writeIfCurrent: async ({ intended }) => {
        current = state(intended);
        return { status: "applied", value: intended };
      },
    });
    const writer = new WriterService(history, adapter);
    await writer.previewRestore(interrupted.id);
    expect(history.get(interrupted.id)).toMatchObject({ status: "failed", operations: [{ status: "skipped", verifiedValue: "Edited elsewhere" }] });
    current = state();
    const later = await writer.apply(applyRequest());
    expect(later).toMatchObject({ ok: true, batch: { status: "completed" } });
    history.close();
  });

  it("resolves a missing interrupted song as terminal", async () => {
    const history = createStore();
    const interrupted: HistoryBatch = {
      version: 1,
      id: "missing-interrupted",
      libraryId: "library",
      createdAt: "2026-09-08T10:00:00.000Z",
      updatedAt: "2026-09-08T10:00:00.000Z",
      status: "needs_attention",
      operations: [{
        id: "operation",
        persistentId: "missing",
        databaseId: "9",
        artist: "Artist",
        albumArtist: "Artist",
        albumGroupId: "group",
        trackTitle: "Missing (Deluxe)",
        trackAlbum: "Album",
        field: "name",
        originalValue: "Missing (Deluxe)",
        intendedValue: "Missing",
        status: "unknown",
      }],
    };
    history.save(interrupted);
    const adapter = completeAdapter({
      readSafetyState: async () => ({ libraryId: "library", tracks: [] }),
      readTrack: async () => null,
      writeIfCurrent: async () => ({ status: "missing" }),
    });
    await new WriterService(history, adapter).previewRestore(interrupted.id);
    expect(history.get(interrupted.id)).toMatchObject({ status: "failed", operations: [{ status: "skipped", error: expect.stringMatching(/no longer be found/u) }] });
    history.close();
  });

  it("restores the applied side of a partially renamed album", async () => {
    const history = createStore();
    const partial: HistoryBatch = {
      version: 1,
      id: "partial-album",
      libraryId: "library",
      createdAt: "2026-09-08T10:00:00.000Z",
      updatedAt: "2026-09-08T10:00:00.000Z",
      status: "partial",
      operations: [
        { id: "one", persistentId: "one", databaseId: "1", artist: "Artist", albumArtist: "Artist", albumGroupId: "group", trackTitle: "One", trackAlbum: "Album (Deluxe)", field: "album", originalValue: "Album (Deluxe)", intendedValue: "Album", status: "applied" },
        { id: "two", persistentId: "two", databaseId: "2", artist: "Artist", albumArtist: "Artist", albumGroupId: "group", trackTitle: "Two", trackAlbum: "Album (Deluxe)", field: "album", originalValue: "Album (Deluxe)", intendedValue: "Album", status: "skipped" },
      ],
    };
    history.save(partial);
    const current: SafetyScan = {
      libraryId: "library",
      tracks: [
        { ...state("One").tracks[0], persistentId: "one", databaseId: "1", album: "Album" },
        { ...state("Two").tracks[0], persistentId: "two", databaseId: "2", album: "Album (Deluxe)" },
      ],
    };
    const adapter: MusicMutationAdapter = {
      readSafetyState: async () => current,
      readTrack: async (persistentId) => current.tracks.find((track) => track.persistentId === persistentId) ?? null,
      writeIfCurrent: async ({ persistentId, field, expected, intended }) => {
        const track = current.tracks.find((candidate) => candidate.persistentId === persistentId)!;
        const value = field === "name" ? track.name : track.album;
        if (value !== expected) return { status: "stale", value };
        if (field === "name") track.name = intended;
        else track.album = intended;
        return { status: "applied", value: intended };
      },
    };
    const writer = new WriterService(history, adapter);
    expect(historyBatchHasIncompleteAlbumRename(partial)).toBe(true);
    const restored = await writer.restore(partial.id, ["one"]);
    expect(restored).toMatchObject({ ok: true, batch: { status: "restored" } });
    expect(current.tracks.map((track) => track.album)).toEqual(["Album (Deluxe)", "Album (Deluxe)"]);
    expect(historyBatchHasIncompleteAlbumRename(history.get(partial.id)!)).toBe(false);
    history.close();
  });

  it("allows the main apply flow to finish an album left partial by an earlier batch", async () => {
    const history = createStore();
    const partial: HistoryBatch = {
      version: 1,
      id: "partial-album",
      libraryId: "library",
      createdAt: "2026-09-08T10:00:00.000Z",
      updatedAt: "2026-09-08T10:00:00.000Z",
      status: "partial",
      operations: [
        { id: "one", persistentId: "one", databaseId: "1", artist: "Artist", albumArtist: "Artist", albumGroupId: "group", trackTitle: "One", trackAlbum: "Album (Deluxe)", field: "album", originalValue: "Album (Deluxe)", intendedValue: "Album", status: "applied" },
        { id: "two", persistentId: "two", databaseId: "2", artist: "Artist", albumArtist: "Artist", albumGroupId: "group", trackTitle: "Two", trackAlbum: "Album (Deluxe)", field: "album", originalValue: "Album (Deluxe)", intendedValue: "Album", status: "skipped" },
      ],
    };
    history.save(partial);
    const current: SafetyScan = {
      libraryId: "library",
      tracks: [
        { ...state("One").tracks[0], persistentId: "one", databaseId: "1", album: "Album" },
        { ...state("Two").tracks[0], persistentId: "two", databaseId: "2", album: "Album (Deluxe)" },
      ],
    };
    const adapter = completeAdapter({
      readSafetyState: async () => current,
      readTrack: async () => null,
      writeIfCurrent: async ({ persistentId, intended }) => {
        current.tracks.find((track) => track.persistentId === persistentId)!.album = intended;
        return { status: "applied", value: intended };
      },
    });
    const request: ApplyRequest = {
      automaticRules: [...DEFAULT_NORMALIZER_SETTINGS.automaticRules],
      libraryId: "library",
      tracks: [{
        persistentId: "two",
        databaseId: "2",
        artist: "Artist",
        albumArtist: "Artist",
        albumGroupId: "group",
        currentTitle: "Two",
        currentAlbum: "Album (Deluxe)",
        album: { original: "Album (Deluxe)", intended: "Album", approval: "manual" },
      }],
    };

    const result = await new WriterService(history, adapter).apply(request);

    expect(result).toMatchObject({ ok: true, batch: { status: "completed" } });
    expect(current.tracks.map((track) => track.album)).toEqual(["Album", "Album"]);
    history.close();
  });
});


it("updates only fields confirmed by this restore, preserving newer snapshot values", async () => {
  const { applyHistoryBatchToScan } = await import("../../src/music/scanReconciliation");
  const history = createStore();
  const original: HistoryBatch = {
    version: 1, id: "partial-restore", libraryId: "library",
    createdAt: "2026-09-08T10:00:00.000Z", updatedAt: "2026-09-08T10:00:00.000Z", status: "completed",
    operations: [
      { id: "title", persistentId: "track-1", artist: "Artist", albumArtist: "Artist", albumGroupId: "group", trackTitle: "Song (Deluxe)", trackAlbum: "Album (Deluxe)", field: "name", originalValue: "Song (Deluxe)", intendedValue: "Song", status: "applied" },
      { id: "album", persistentId: "track-1", artist: "Artist", albumArtist: "Artist", albumGroupId: "group", trackTitle: "Song (Deluxe)", trackAlbum: "Album (Deluxe)", field: "album", originalValue: "Album (Deluxe)", intendedValue: "Album", status: "applied" },
      { id: "old-restore", persistentId: "track-2", artist: "Artist", albumArtist: "Artist", albumGroupId: "other", trackTitle: "Other (Deluxe)", trackAlbum: "Other", field: "name", originalValue: "Other (Deluxe)", intendedValue: "Other", status: "applied", restoreStatus: "restored" },
    ],
  };
  history.save(original);
  const current = state("Edited elsewhere");
  const adapter = completeAdapter({
    readSafetyState: async () => current,
    readTrack: async () => current.tracks[0],
    writeIfCurrent: async ({ intended }) => ({ status: "applied", value: intended }),
  });
  const result = await new WriterService(history, adapter).restore(original.id, ["album"]);
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error(result.message);
  expect(result.snapshotUpdate.operations.map((operation) => operation.id)).toEqual(["album"]);
  const snapshot = { libraryId: "library", scannedAt: "now", tracks: current.tracks } as import("../../src/music/types").MusicScan;
  expect(applyHistoryBatchToScan(snapshot, result.snapshotUpdate).tracks[0]).toMatchObject({ name: "Edited elsewhere", album: "Album (Deluxe)" });
  history.close();
});

it("loads history once per restore preview while respecting later field ownership", async () => {
  const history = createStore();
  const batch: HistoryBatch = {
    version: 1, id: "large", libraryId: "library",
    createdAt: "2026-09-08T10:00:00.000Z", updatedAt: "2026-09-08T10:00:00.000Z", status: "completed",
    operations: Array.from({ length: 100 }, (_, index) => ({ id: String(index), persistentId: String(index), artist: "Artist", albumArtist: "Artist", albumGroupId: "group", trackTitle: `Song ${index} (Deluxe)`, trackAlbum: "Album", field: "name", originalValue: `Song ${index} (Deluxe)`, intendedValue: `Song ${index}`, status: "applied" })),
  };
  history.save(batch);
  history.save({ ...batch, id: "later", createdAt: "2026-09-08T11:00:00.000Z", operations: [batch.operations[0]] });
  const list = vi.spyOn(history, "list");
  const adapter = completeAdapter({
    readSafetyState: async () => ({ libraryId: "library", tracks: batch.operations.map((operation) => ({ ...state().tracks[0], persistentId: operation.persistentId, name: operation.intendedValue })) }),
    readTrack: async () => null,
    writeIfCurrent: async () => { throw new Error("Preview must not write"); },
  });
  const result = await new WriterService(history, adapter).previewRestore(batch.id);
  expect(list).toHaveBeenCalledTimes(1);
  expect(result).toMatchObject({ ok: true, items: [expect.objectContaining({ eligibility: "changed-since-cleanup" }), ...Array.from({ length: 99 }, () => expect.objectContaining({ eligibility: "ready" }))] });
  history.close();
});
