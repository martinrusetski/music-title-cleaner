import { afterEach, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { HistoryStore } from "../../src/history/historyStore";
import type { HistoryBatch } from "../../src/shared/history";

const directories: string[] = [];
afterEach(() => {
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true });
});

function store(): HistoryStore {
  const directory = mkdtempSync(path.join(os.tmpdir(), "music-history-"));
  directories.push(directory);
  return new HistoryStore(directory);
}

function batch(status: HistoryBatch["status"] = "completed"): HistoryBatch {
  return {
    version: 1,
    id: "batch-1",
    libraryId: "library",
    createdAt: "2026-09-08T10:00:00.000Z",
    updatedAt: "2026-09-08T10:00:00.000Z",
    status,
    operations: [{
      id: "operation-1",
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
      status: status === "running" ? "sending" : status === "needs_attention" ? "unknown" : "applied",
    }],
  };
}

describe("HistoryStore", () => {
  it("persists batches across store instances", () => {
    const first = store();
    const directory = directories[0];
    first.save(batch());
    first.close();
    const second = new HistoryStore(directory);
    expect(second.list()[0]).toMatchObject({ id: "batch-1", status: "completed" });
    second.close();
  });

  it("turns an interrupted dispatched write into recovery state", () => {
    const instance = store();
    instance.save(batch("running"));
    const recovered = instance.recoverInterrupted();
    expect(recovered[0]).toMatchObject({ status: "needs_attention" });
    expect(recovered[0].operations[0]).toMatchObject({ status: "unknown" });
    instance.close();
  });

  it("does not forget a recovery record", () => {
    const instance = store();
    instance.save(batch("needs_attention"));
    expect(() => instance.forget("batch-1")).toThrow(/recovery/u);
    instance.close();
  });

  it("does not forget a record needed to reunite a partially renamed album", () => {
    const instance = store();
    const record = batch("partial");
    record.operations = [
      { ...record.operations[0], id: "one", persistentId: "one", field: "album", originalValue: "Album (Deluxe)", intendedValue: "Album", status: "applied" },
      { ...record.operations[0], id: "two", persistentId: "two", field: "album", originalValue: "Album (Deluxe)", intendedValue: "Album", status: "skipped" },
    ];
    instance.save(record);
    expect(() => instance.forget(record.id)).toThrow(/recovery/u);
    instance.close();
  });

  it("recognizes when a later normal batch finishes the missing album members", () => {
    const instance = store();
    const record = batch("partial");
    record.operations = [
      { ...record.operations[0], id: "one", persistentId: "one", field: "album", originalValue: "Album (Deluxe)", intendedValue: "Album", status: "applied" },
      { ...record.operations[0], id: "two", persistentId: "two", field: "album", originalValue: "Album (Deluxe)", intendedValue: "Album", status: "skipped" },
    ];
    const later = batch("completed");
    later.id = "batch-2";
    later.createdAt = "2026-09-08T11:00:00.000Z";
    later.updatedAt = later.createdAt;
    later.operations = [{
      ...record.operations[1],
      id: "two-later",
      status: "applied",
      appliedAt: later.createdAt,
    }];
    instance.save(record);
    instance.save(later);

    expect(instance.forget(record.id)).toBe(true);
    instance.close();
  });
});
