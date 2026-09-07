import { describe, expect, it } from "vitest";
import { buildProposalRows, type TrackSnapshot } from "../../src/domain";
import {
  clearVisiblePreviewSelection,
  selectReadyForPreview,
  setPreviewSelection,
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

  it("checks only visible ready rows even when an album change has hidden members", () => {
    const ready = buildProposalRows(
      [
        track({ persistentId: "ready-a", title: "A", album: "Album (Deluxe)" }),
        track({ persistentId: "ready-b", title: "B", album: "Album (Deluxe)" }),
      ],
      { validatedCandidateClasses },
    );

    const selected = selectReadyForPreview(
      ready,
      new Set(),
      new Set([ready[0].id]),
    );

    expect([...selected]).toEqual([ready[0].id]);
  });

  it("clears visible review selections", () => {
    const [review] = buildProposalRows([track()], { validatedCandidateClasses });

    expect(clearVisiblePreviewSelection(
      [review],
      new Set([review.id]),
      new Set([review.id]),
    ).size).toBe(0);
  });

  it("checks and unchecks mixed rows individually", () => {
    const ready = buildProposalRows(
      [
        track({ persistentId: "ready-a", title: "A", album: "Album (Deluxe)" }),
        track({ persistentId: "ready-b", title: "B", album: "Album (Deluxe)" }),
      ],
      { validatedCandidateClasses },
    );
    const [review] = buildProposalRows(
      [track({ persistentId: "review" })],
      { validatedCandidateClasses },
    );
    const [ineligible] = buildProposalRows(
      [track({ persistentId: "ineligible", cloudStatus: "removed" })],
      { validatedCandidateClasses },
    );
    const proposals = [...ready, review, ineligible];

    const checked = setPreviewSelection(
      proposals,
      new Set(),
      new Set([ready[0].id, review.id, ineligible.id]),
      true,
    );
    expect([...checked].sort()).toEqual(
      [ready[0].id, review.id].sort(),
    );

    const unchecked = setPreviewSelection(
      proposals,
      checked,
      new Set([ready[0].id]),
      false,
    );
    expect([...unchecked]).toEqual([review.id]);
  });
});
