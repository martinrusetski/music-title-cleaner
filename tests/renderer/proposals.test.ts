import { describe, expect, it } from "vitest";
import { buildProposalRows, type TrackSnapshot } from "../../src/domain";
import type { MusicScan, MusicTrackRecord } from "../../src/music/types";
import {
  clearVisiblePreviewSelection,
  selectReadyForPreview,
  setPreviewSelection,
} from "../../src/renderer/previewSelection";
import { createProposalRows, toReviewRow } from "../../src/renderer/proposals";
import { DEFAULT_SETTINGS } from "../../src/renderer/viewTypes";

function track(overrides: Partial<TrackSnapshot> = {}): TrackSnapshot {
  return {
    persistentId: "track",
    title: "Song (Live + Deluxe Edition)",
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

function musicRecord(index: number, name: string): MusicTrackRecord {
  return {
    persistentId: `record-${index}`,
    databaseId: `${index}`,
    name,
    album: `Album ${index}`,
    artist: "Artist",
    albumArtist: "Artist",
    cloudStatus: "subscription",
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
    hasLocation: false,
  };
}

describe("default preview policy", () => {
  it("marks exact terminal cleanup labels ready", () => {
    const scan: MusicScan = {
      libraryId: "test-library",
      scannedAt: "2026-09-08T00:00:00.000Z",
      tracks: [
        "Song (2011 Remaster)",
        "Song (25th Anniversary Edition)",
        "Song [Reissue]",
        "Song (Collector's Edition)",
        "Song (Bonus Tracks)",
      ].map((name, index) => musicRecord(index, name)),
    };

    const proposals = createProposalRows(scan, DEFAULT_SETTINGS);

    expect(proposals).toHaveLength(5);
    expect(proposals.every((row) => row.status === "ready")).toBe(true);
    expect(proposals.every((row) => row.actionTypes.includes("remove_qualifier"))).toBe(true);
  });

  it("honors a disabled automatic cleanup category", () => {
    const scan: MusicScan = {
      libraryId: "test-library",
      scannedAt: "2026-09-08T00:00:00.000Z",
      tracks: [musicRecord(1, "Song (2011 Remaster)")],
    };

    expect(createProposalRows(scan, {
      ...DEFAULT_SETTINGS,
      remaster: false,
    })).toHaveLength(0);
  });

  it("honors the Extended Version setting", () => {
    const scan: MusicScan = {
      libraryId: "test-library",
      scannedAt: "2026-09-08T00:00:00.000Z",
      tracks: [musicRecord(1, "Song (Extended Version)")],
    };

    expect(createProposalRows(scan, DEFAULT_SETTINGS)[0]).toMatchObject({
      status: "ready",
      title: { proposed: "Song" },
    });
    expect(createProposalRows(scan, {
      ...DEFAULT_SETTINGS,
      extendedVersion: false,
    })).toHaveLength(0);
  });

  it("requires every category used by a compound label to be enabled", () => {
    const scan: MusicScan = {
      libraryId: "test-library",
      scannedAt: "2026-09-08T00:00:00.000Z",
      tracks: [musicRecord(1, "Song (50th Anniversary Deluxe Edition)")],
    };

    expect(createProposalRows(scan, {
      ...DEFAULT_SETTINGS,
      anniversary: false,
    })).toHaveLength(0);
  });

  it("omits review warnings that do not contain a proposed change", () => {
    const scan: MusicScan = {
      libraryId: "test-library",
      scannedAt: "2026-09-08T00:00:00.000Z",
      tracks: [musicRecord(1, "Song ((Deluxe Edition))")],
    };

    expect(createProposalRows(scan, DEFAULT_SETTINGS)).toHaveLength(0);
  });
});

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
