import { describe, expect, it } from "vitest";
import {
  changedTrackIndices,
  musicScanNeedsFullRefresh,
  parseOsaListOutput,
} from "../../src/music/appleMusicAdapter";
import type { MusicScan } from "../../src/music/types";

describe("parseOsaListOutput", () => {
  it("decodes native OSA lists without losing punctuation, Unicode, or control characters", () => {
    const raw = '{"plain", "quote\\\" and backslash\\\\", "line 1\nline 2", "日本語 🎵", missing value, true, false, 123, 45.5, shared track, date "Sunday, 7 September 2026 at 12:34:56"}\n';
    expect(parseOsaListOutput(raw)).toEqual([
      "plain",
      'quote" and backslash\\',
      "line 1\nline 2",
      "日本語 🎵",
      null,
      true,
      false,
      123,
      45.5,
      "shared track",
      "Sunday, 7 September 2026 at 12:34:56",
    ]);
  });

  it("rejects trailing or structurally malformed output", () => {
    // The user sees one plain message; the technical detail stays in the error's cause.
    const causeOf = (output: string) => {
      try { parseOsaListOutput(output); } catch (error) {
        expect((error as Error).message).toBe("Music sent back data the app couldn’t read. Scan again.");
        return String((error as Error).cause);
      }
      throw new Error("Expected parseOsaListOutput to throw.");
    };
    expect(causeOf('{"one"} unexpected')).toMatch(/trailing/u);
    expect(causeOf('{"unterminated}')).toMatch(/string/u);
    expect(causeOf("{")).toMatch(/list/u);
  });
});

describe("changedTrackIndices", () => {
  const previous: MusicScan = {
    libraryId: "library",
    scannedAt: "2026-09-09T00:00:00.000Z",
    tracks: [
      { persistentId: "a", databaseId: null, name: "A", album: "Album", artist: "Artist", albumArtist: "Artist", cloudStatus: "matched", trackClass: "file track", mediaKind: "song", releaseDate: null, modificationDate: "date-1", sortName: null, sortAlbum: null, trackNumber: 1, discNumber: 1, trackCount: 2, discCount: 1, duration: 180, compilation: false, hasLocation: true },
      { persistentId: "b", databaseId: null, name: "B", album: "Album", artist: "Artist", albumArtist: "Artist", cloudStatus: "matched", trackClass: "file track", mediaKind: "song", releaseDate: null, modificationDate: "date-1", sortName: null, sortAlbum: null, trackNumber: 2, discNumber: 1, trackCount: 2, discCount: 1, duration: 180, compilation: false, hasLocation: false },
    ],
  };

  it("returns one-based positions for changed and new tracks", () => {
    expect(changedTrackIndices(
      previous,
      ["a", "b", "c"],
      ["date-1", "date-2", "date-1"],
      new Map([["a", true]]),
    )).toEqual([2, 3]);
  });

  it("detects location availability changes even when metadata did not change", () => {
    expect(changedTrackIndices(previous, ["a", "b"], ["date-1", "date-1"], new Map())).toEqual([1]);
  });

  it("re-reads tracks without a usable modification date", () => {
    expect(changedTrackIndices(previous, ["a", "b"], [null, "date-1"], new Map([["a", true]]))).toEqual([1]);
  });

  it("does not force a full refresh only because bulk database IDs are discarded", () => {
    expect(musicScanNeedsFullRefresh(previous)).toBe(false);
  });
});
