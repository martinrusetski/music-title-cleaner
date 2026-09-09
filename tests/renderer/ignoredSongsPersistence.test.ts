import { describe, expect, it } from "vitest";
import {
  excludeIgnoredRows,
  loadIgnoredTrackIds,
  saveIgnoredTrackIds,
} from "../../src/renderer/ignoredSongsPersistence";

class MemoryStorage {
  private readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}

describe("ignored songs persistence", () => {
  it("restores ignored persistent IDs for the same library", () => {
    const storage = new MemoryStorage();
    saveIgnoredTrackIds(storage, "library-a", new Set(["track-2", "track-1"]));

    expect([...loadIgnoredTrackIds(storage, "library-a")].sort()).toEqual(["track-1", "track-2"]);
    expect(loadIgnoredTrackIds(storage, "library-b").size).toBe(0);
  });

  it("ignores malformed saved data instead of hiding tracks", () => {
    const storage = new MemoryStorage();
    storage.setItem("music-title-normalizer.ignored-songs.v1.library", JSON.stringify(["track", 123, "", null]));

    expect([...loadIgnoredTrackIds(storage, "library")]).toEqual(["track"]);
  });

  it("filters rows by persistent ID rather than their current title", () => {
    const rows = [
      { persistentId: "track-1", title: "Old title" },
      { persistentId: "track-2", title: "Other title" },
    ];

    expect(excludeIgnoredRows(rows, new Set(["track-1"]))).toEqual([rows[1]]);
  });
});
