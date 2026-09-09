import { DEFAULT_NORMALIZER_SETTINGS } from "../../src/domain/proposals";
import { describe, expect, it } from "vitest";
import type { ApplyRequest, SafetyScan } from "../../src/shared/history";
import { preflightApply } from "../../src/writer/preflight";

function safetyTrack(id: string, name: string, album = "Album") {
  return { persistentId: id, databaseId: id, name, album, artist: "Artist", albumArtist: "Artist", cloudStatus: "matched", trackClass: "file track" };
}

function request(tracks: ApplyRequest["tracks"]): ApplyRequest {
  return { libraryId: "library", automaticRules: [...DEFAULT_NORMALIZER_SETTINGS.automaticRules], tracks };
}

function titleChange(id: string, original: string, intended: string, album = "Album"): ApplyRequest["tracks"][number] {
  return {
    persistentId: id,
    databaseId: id,
    artist: "Artist",
    albumArtist: "Artist",
    albumGroupId: `artist\0${album}`,
    currentTitle: original,
    currentAlbum: album,
    title: { original, intended },
  };
}

describe("writer preflight", () => {
  it("allows a fresh title change that does not create a same-name track", () => {
    const current: SafetyScan = { libraryId: "library", tracks: [safetyTrack("1", "Song (Deluxe)"), safetyTrack("2", "Other")] };
    expect(preflightApply(request([titleChange("1", "Song (Deluxe)", "Song")]), current)).toEqual([]);
  });

  it("blocks a same-name result inside the current destination album", () => {
    const current: SafetyScan = { libraryId: "library", tracks: [safetyTrack("1", "Song (Deluxe)"), safetyTrack("2", "Song")] };
    expect(preflightApply(request([titleChange("1", "Song (Deluxe)", "Song")]), current)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: "title-collision", persistentIds: ["1", "2"] })]),
    );
  });

  it("does not block a duplicate that already existed unchanged", () => {
    const current: SafetyScan = { libraryId: "library", tracks: [safetyTrack("1", "Song"), safetyTrack("2", "Song"), safetyTrack("3", "Other (Deluxe)")] };
    expect(preflightApply(request([titleChange("3", "Other (Deluxe)", "Other")]), current)).toEqual([]);
  });

  it("rejects an album change that omits a current album member", () => {
    const current: SafetyScan = { libraryId: "library", tracks: [safetyTrack("1", "One", "Album (Deluxe)"), safetyTrack("2", "Two", "Album (Deluxe)")] };
    const changed = titleChange("1", "One", "One", "Album (Deluxe)");
    delete changed.title;
    changed.album = { original: "Album (Deluxe)", intended: "Album" };
    expect(preflightApply(request([changed]), current).some((issue) => issue.code === "incomplete-album")).toBe(true);
  });

  it("rejects values that changed after review", () => {
    const current: SafetyScan = { libraryId: "library", tracks: [safetyTrack("1", "Edited elsewhere")] };
    expect(preflightApply(request([titleChange("1", "Song (Deluxe)", "Song")]), current).some((issue) => issue.code === "value-changed")).toBe(true);
  });

  it("uses the persistent ID as identity when the bulk database ID is mispaired", () => {
    const current: SafetyScan = { libraryId: "library", tracks: [{ ...safetyTrack("1", "Song (Deluxe)"), databaseId: "different-bulk-value" }] };
    expect(preflightApply(request([titleChange("1", "Song (Deluxe)", "Song")]), current)).toEqual([]);
  });

  it("allows a selected track regardless of its cloud status", () => {
    const candidate = { ...safetyTrack("1", "Song (Deluxe)"), cloudStatus: "subscription" };
    const current: SafetyScan = { libraryId: "library", tracks: [candidate] };
    expect(preflightApply(request([titleChange("1", "Song (Deluxe)", "Song")]), current)).toEqual([]);
  });

  it("accepts an explicitly approved review proposal", () => {
    const current: SafetyScan = { libraryId: "library", tracks: [safetyTrack("1", "Song (XX Anniversary RemiXX)")] };
    const change = titleChange("1", "Song (XX Anniversary RemiXX)", "Song");
    change.title!.approval = "manual";
    expect(preflightApply(request([change]), current, { validateNormalizationApproval: true })).toEqual([]);
  });

  it("does not accept an arbitrary value as a manual review approval", () => {
    const current: SafetyScan = { libraryId: "library", tracks: [safetyTrack("1", "Song (XX Anniversary RemiXX)")] };
    const change = titleChange("1", "Song (XX Anniversary RemiXX)", "Different");
    change.title!.approval = "manual";
    expect(preflightApply(request([change]), current, { validateNormalizationApproval: true })).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: "invalid-request" })]),
    );
  });

  it("does not impose a fixed track-count limit", () => {
    const tracks = Array.from({ length: 12 }, (_, index) => safetyTrack(String(index), `Song ${index} (Deluxe)`));
    const changes = tracks.map((track) => titleChange(track.persistentId, track.name, `Song ${track.persistentId}`));
    expect(preflightApply(request(changes), { libraryId: "library", tracks }, { validateNormalizationApproval: true })).toEqual([]);
  });
});
