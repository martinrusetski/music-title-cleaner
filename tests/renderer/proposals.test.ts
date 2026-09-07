import { describe, expect, it } from "vitest";
import { buildProposalRows, type TrackSnapshot } from "../../src/domain";
import {
  clearVisiblePreviewSelection,
  selectReadyForPreview,
  togglePreviewSelection,
} from "../../src/renderer/previewSelection";
import { toReviewRow } from "../../src/renderer/proposals";

function track(overrides: Partial<TrackSnapshot> = {}): TrackSnapshot {
  return {
    persistentId: "track",
    title: "Song (2011 Remaster)",
    album: "Album",
    artist: "Artist",
    albumArtist: "Artist",
    sourceSummary: "Apple Music",
    cloudStatus: "subscription",
    trackClass: "subscription",
    locationEvidence: "no_local_file_exposed",
    albumGroup: { id: "album", confidence: "confident" },
    ...overrides,
  };
}

const validatedCandidateClasses = new Set(["subscription"] as const);

describe("toReviewRow", () => {
  it("allows review-needed rows to be included manually in a preview export", () => {
    const [proposal] = buildProposalRows([track()], { validatedCandidateClasses });
    const row = toReviewRow(proposal);

    expect(proposal).toMatchObject({ status: "review_needed", selectable: false });
    expect(row).toMatchObject({ status: "review", selectionEnabled: true });
  });

  it("keeps not-eligible rows disabled", () => {
    const [proposal] = buildProposalRows(
      [track({ cloudStatus: "removed" })],
      { validatedCandidateClasses },
    );
    const row = toReviewRow(proposal);

    expect(proposal.status).toBe("not_eligible");
    expect(row.selectionEnabled).toBe(false);
  });
});

describe("preview selection", () => {
  it("toggles review-needed rows independently while keeping them unsafe to apply", () => {
    const [review] = buildProposalRows([track()], { validatedCandidateClasses });

    const selected = togglePreviewSelection([review], new Set(), review.id);

    expect([...selected]).toEqual([review.id]);
    expect(review.selectable).toBe(false);
    expect(togglePreviewSelection([review], selected, review.id).size).toBe(0);
  });

  it("preserves manual review selections when selecting ready results", () => {
    const [review] = buildProposalRows([track()], { validatedCandidateClasses });
    const [ready] = buildProposalRows(
      [track({ persistentId: "ready", title: "Song (Deluxe)" })],
      { validatedCandidateClasses },
    );

    const selected = selectReadyForPreview(
      [review, ready],
      new Set([review.id]),
      new Set([ready.id]),
    );

    expect([...selected].sort()).toEqual([ready.id, review.id].sort());
  });

  it("clears visible review selections", () => {
    const [review] = buildProposalRows([track()], { validatedCandidateClasses });

    expect(clearVisiblePreviewSelection(
      [review],
      new Set([review.id]),
      new Set([review.id]),
    ).size).toBe(0);
  });
});
