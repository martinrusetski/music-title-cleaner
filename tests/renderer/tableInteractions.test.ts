import { describe, expect, it } from "vitest";
import {
  contextSelectionIds,
  resizeColumnWidth,
  rowRangeIds,
  sortReviewRows,
} from "../../src/renderer/tableInteractions";
import type { ReviewRow } from "../../src/renderer/viewTypes";

function reviewRow(overrides: Partial<ReviewRow>): ReviewRow {
  return {
    id: "row",
    persistentId: "persistent-row",
    discNumber: 1,
    trackNumber: 1,
    originalSong: "Song",
    originalAlbum: "Album",
    artist: "Artist",
    source: "Apple Music",
    cloudStatus: "matched",
    localEvidence: "local",
    status: "ready",
    statusLabel: "Ready",
    reason: "Ready",
    actionType: "song",
    selectionEnabled: true,
    ...overrides,
  };
}

describe("rowRangeIds", () => {
  const rows = ["a", "b", "c", "d"];

  it("returns an inclusive range in display order", () => {
    expect(rowRangeIds(rows, "b", "d")).toEqual(["b", "c", "d"]);
    expect(rowRangeIds(rows, "d", "b")).toEqual(["b", "c", "d"]);
  });

  it("falls back to the target when the anchor is no longer visible", () => {
    expect(rowRangeIds(rows, "missing", "c")).toEqual(["c"]);
  });
});

describe("resizeColumnWidth", () => {
  it("applies pointer movement without crossing the column minimum", () => {
    expect(resizeColumnWidth(280, 40, 120)).toBe(320);
    expect(resizeColumnWidth(280, -400, 120)).toBe(120);
  });
});

describe("sortReviewRows", () => {
  const rows = [
    reviewRow({ id: "c", originalSong: "Zebra", originalAlbum: "Alpha", discNumber: 2, trackNumber: 1, status: "review", statusLabel: "Review needed" }),
    reviewRow({ id: "a", originalSong: "alpha", originalAlbum: "Beta", discNumber: 1, trackNumber: 12, status: "not-eligible", statusLabel: "Not eligible" }),
    reviewRow({ id: "b", originalSong: "Beta", originalAlbum: "Alpha", discNumber: 1, trackNumber: 2, status: "ready", statusLabel: "Ready" }),
  ];

  it("sorts text without mutating the source order", () => {
    expect(sortReviewRows(rows, "song", "ascending").map((row) => row.id)).toEqual(["a", "b", "c"]);
    expect(sortReviewRows(rows, "album", "descending").map((row) => row.id)).toEqual(["a", "c", "b"]);
    expect(rows.map((row) => row.id)).toEqual(["c", "a", "b"]);
  });

  it("sorts track numbers by disc and track", () => {
    expect(sortReviewRows(rows, "track", "ascending").map((row) => row.id)).toEqual(["b", "a", "c"]);
  });

  it("sorts by the visible status label and groups review subtypes", () => {
    const statuses = [
      reviewRow({ id: "review-1", status: "review", statusLabel: "Review needed" }),
      reviewRow({ id: "album-1", status: "review", statusLabel: "Album conflict" }),
      reviewRow({ id: "review-2", status: "review", statusLabel: "Review needed" }),
      reviewRow({ id: "album-2", status: "review", statusLabel: "Album conflict" }),
    ];

    expect(sortReviewRows(statuses, "status", "ascending").map((row) => row.id)).toEqual([
      "album-1",
      "album-2",
      "review-1",
      "review-2",
    ]);
    expect(sortReviewRows(statuses, "status", "descending").map((row) => row.id)).toEqual([
      "review-1",
      "review-2",
      "album-1",
      "album-2",
    ]);
  });
});

describe("contextSelectionIds", () => {
  it("keeps an existing multi-row range when right-clicking inside it", () => {
    expect([...contextSelectionIds("b", new Set(["a", "b", "c"]))]).toEqual(["a", "b", "c"]);
  });

  it("targets only the clicked row outside the current range", () => {
    expect([...contextSelectionIds("d", new Set(["a", "b", "c"]))]).toEqual(["d"]);
  });
});
