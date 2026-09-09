import { mkdtemp, readFile, readdir, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { SnapshotStore } from "../../src/music/snapshotStore";
import type { MusicScan } from "../../src/music/types";
import type { HistoryBatch } from "../../src/shared/history";

const temporaryDirectories: string[] = [];

async function storeFixture(): Promise<{ directory: string; store: SnapshotStore }> {
  const directory = await mkdtemp(path.join(os.tmpdir(), "music-title-snapshot-"));
  temporaryDirectories.push(directory);
  return { directory, store: new SnapshotStore(directory) };
}

function scan(libraryId = "library", name = "Song (2011 Remaster)"): MusicScan {
  return {
    libraryId,
    scannedAt: "2026-09-09T00:00:00.000Z",
    tracks: [{
      persistentId: "track",
      databaseId: null,
      name,
      album: "Album",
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

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

describe("SnapshotStore", () => {
  it("loads the most recently saved scan and keeps the file private", async () => {
    const { directory, store } = await storeFixture();
    await store.save(scan("library-a", "A"));
    await new Promise((resolve) => setTimeout(resolve, 5));
    await store.save(scan("library-b", "B"));

    expect(await store.loadLatest()).toMatchObject({ libraryId: "library-b" });
    for (const file of await readdir(directory)) {
      expect((await stat(path.join(directory, file))).mode & 0o777).toBe(0o600);
    }
  });

  it("updates a saved scan from confirmed writer history", async () => {
    const { directory, store } = await storeFixture();
    await store.save(scan());
    const batch: HistoryBatch = {
      version: 1,
      id: "batch",
      libraryId: "library",
      createdAt: "2026-09-09T00:00:00.000Z",
      updatedAt: "2026-09-09T00:00:01.000Z",
      status: "completed",
      operations: [{
        id: "operation",
        persistentId: "track",
        artist: "Artist",
        albumArtist: "Artist",
        albumGroupId: "album",
        trackTitle: "Song (2011 Remaster)",
        trackAlbum: "Album",
        field: "name",
        originalValue: "Song (2011 Remaster)",
        intendedValue: "Song",
        status: "applied",
      }],
    };

    expect((await store.apply(batch))?.tracks[0].name).toBe("Song");
    expect((await store.load("library"))?.tracks[0].name).toBe("Song");
    expect((await readFile(path.join(directory, (await readdir(directory))[0]), "utf8"))).toContain('"name":"Song"');
  });
});
