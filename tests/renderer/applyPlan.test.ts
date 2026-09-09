import { describe, expect, it } from "vitest";
import { DEFAULT_NORMALIZER_SETTINGS, buildProposalRows, type TrackSnapshot } from "../../src/domain";
import { buildApplyPlan } from "../../src/renderer/applyPlan";

function track(id: string, title: string, overrides: Partial<TrackSnapshot> = {}): TrackSnapshot {
  return {
    persistentId: id,
    databaseId: id,
    title,
    album: "Album",
    artist: "Artist",
    albumArtist: "Artist",
    sourceSummary: "Apple Music",
    cloudStatus: "matched",
    trackClass: "file track",
    locationEvidence: "no_local_file_exposed",
    albumGroup: { id: "group", confidence: "confident" },
    ...overrides,
  };
}

describe("buildApplyPlan", () => {
  it("includes a checked review proposal as a manual approval", () => {
    const rows = buildProposalRows([
      track("ready", "Ready (Deluxe)"),
      track("review", "Review (Live + Deluxe Edition)"),
    ], { validatedCandidateClasses: new Set(["matched"]) });
    const plan = buildApplyPlan("library", rows, new Set(rows.map((row) => row.id)), DEFAULT_NORMALIZER_SETTINGS.automaticRules);
    expect(plan).toMatchObject({ readyTrackCount: 2, titleChangeCount: 2, manuallyApprovedCount: 1 });
    expect(plan.request.tracks[0]).toMatchObject({ persistentId: "ready", title: { intended: "Ready" } });
    expect(plan.request.tracks[1]).toMatchObject({ persistentId: "review", title: { intended: "Review", approval: "manual" } });
  });

  it("does not apply a partial album rename while preserving an independent title change", () => {
    const rows = buildProposalRows([
      track("one", "One (Deluxe)", { album: "Album (Deluxe)" }),
      track("two", "Two", { album: "Album (Deluxe)" }),
    ], { validatedCandidateClasses: new Set(["matched"]) });
    const plan = buildApplyPlan("library", rows, new Set(["track:one"]), DEFAULT_NORMALIZER_SETTINGS.automaticRules);
    expect(plan).toMatchObject({ readyTrackCount: 1, titleChangeCount: 1, albumChangeCount: 0, deferredAlbumCount: 1 });
    expect(plan.request.tracks[0].album).toBeUndefined();
  });

  it("includes a checked track regardless of its cloud status", () => {
    const rows = buildProposalRows([
      track("subscription", "Song (Deluxe)", { cloudStatus: "subscription", trackClass: "subscription" }),
    ], { validatedCandidateClasses: new Set(["subscription"]) });
    const plan = buildApplyPlan("library", rows, new Set(["track:subscription"]), DEFAULT_NORMALIZER_SETTINGS.automaticRules);
    expect(plan).toMatchObject({ readyTrackCount: 1 });
    expect(plan.request.tracks).toEqual([
      expect.objectContaining({ persistentId: "subscription", title: { original: "Song (Deluxe)", intended: "Song", approval: "automatic" } }),
    ]);
  });

  it("includes a complete checked album rename across cloud statuses", () => {
    const rows = buildProposalRows([
      track("matched", "One", { album: "Album (Deluxe)" }),
      track("subscription", "Two", { album: "Album (Deluxe)", cloudStatus: "subscription", trackClass: "subscription" }),
    ], { validatedCandidateClasses: new Set(["matched", "subscription"]) });
    const plan = buildApplyPlan("library", rows, new Set(rows.map((row) => row.id)), DEFAULT_NORMALIZER_SETTINGS.automaticRules);
    expect(plan).toMatchObject({ readyTrackCount: 2, albumChangeCount: 2, deferredAlbumCount: 0 });
  });

  it("treats a checked collision proposal as reviewed for the final safety check", () => {
    const rows = buildProposalRows([
      track("changed", "Song (Deluxe)"),
      track("existing", "Song"),
    ], { validatedCandidateClasses: new Set(["matched"]), includeUnchanged: true });
    const plan = buildApplyPlan("library", rows, new Set(["track:changed"]), DEFAULT_NORMALIZER_SETTINGS.automaticRules);
    expect(plan).toMatchObject({ readyTrackCount: 1, manuallyApprovedCount: 1 });
    expect(plan.request.tracks[0]).toMatchObject({ persistentId: "changed", title: { intended: "Song", approval: "manual" } });
  });
});

// Exercise the settings-to-writer boundary, where the preview used to disagree with Apply.
it("preserves disabled qualifiers through the final safety check", async () => {
  const { preflightApply } = await import("../../src/writer/preflight");
  const rules = new Set<import("../../src/domain").AutomaticRule>(["remaster"]);
  const original = "Song (Deluxe) (Remaster)";
  const rows = buildProposalRows([track("one", original)], {
    validatedCandidateClasses: new Set(["matched"]),
    settings: { automaticRules: rules },
  });
  const plan = buildApplyPlan("library", rows, new Set(["track:one"]), rules);
  expect(plan.request.tracks[0].title?.intended).toBe("Song (Deluxe)");
  const current = { libraryId: "library", tracks: [{ persistentId: "one", name: original, album: "Album", artist: "Artist", albumArtist: "Artist" }] };
  expect(preflightApply(plan.request, current, { validateNormalizationApproval: true })).toEqual([]);
  plan.request.tracks[0].title!.intended = "Song";
  expect(preflightApply(plan.request, current, { validateNormalizationApproval: true })).toEqual(
    expect.arrayContaining([expect.objectContaining({ code: "invalid-request" })]),
  );
});
