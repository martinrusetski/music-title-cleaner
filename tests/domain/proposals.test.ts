import { describe, expect, it } from "vitest";
import {
  buildProposalRows,
  evaluateSelection,
  selectReadyResults,
  toggleRowSelection,
  type TrackSnapshot,
} from "../../src/domain";

function track(
  persistentId: string,
  title: string,
  album: string,
  albumGroupId: string,
  overrides: Partial<TrackSnapshot> = {},
): TrackSnapshot {
  return {
    persistentId,
    title,
    album,
    artist: "Artist",
    albumArtist: "Artist",
    sourceSummary: "Apple Music",
    cloudStatus: "subscription",
    trackClass: "subscription",
    locationEvidence: "no_local_file_exposed",
    albumGroup: { id: albumGroupId, confidence: "confident" },
    ...overrides,
  };
}

const validated = new Set(["subscription"] as const);

describe("buildProposalRows", () => {
  it("flags a custom sort value that disagrees with the proposed name", () => {
    const rows = buildProposalRows(
      [track("a", "Song (Deluxe)", "Album", "g", { customSortTitle: "Song Deluxe" })],
      { validatedCandidateClasses: validated },
    );
    expect(rows[0]).toMatchObject({ status: "review_needed", selectable: false });
    expect(rows[0]?.title).toMatchObject({ status: "blocked" });
    expect(rows[0]?.reasons.join(" ")).toContain("custom song sort");
  });

  it("does not treat Music's mirrored sort values as custom overrides", () => {
    const [titleRow] = buildProposalRows(
      [track("title", "Song (Deluxe)", "Album", "title-group", { customSortTitle: "Song (Deluxe)" })],
      { validatedCandidateClasses: validated },
    );
    const [albumRow] = buildProposalRows(
      [track("album", "Song", "Album (Expanded)", "album-group", { customSortAlbum: "Album (Expanded)" })],
      { validatedCandidateClasses: validated },
    );

    expect(titleRow.title.status).toBe("ready");
    expect(titleRow.selectable).toBe(true);
    expect(albumRow.album.status).toBe("ready");
    expect(albumRow.selectable).toBe(true);
  });

  it("uses stable row identities and deterministic ordering", () => {
    const rows = buildProposalRows(
      [
        track("b", "Second (Deluxe)", "Album", "g", { trackNumber: 2 }),
        track("a", "First (Deluxe)", "Album", "g", { trackNumber: 1 }),
      ],
      { validatedCandidateClasses: validated },
    );
    expect(rows.map((row) => row.id)).toEqual(["track:a", "track:b"]);
    expect(rows.every((row) => row.selectable)).toBe(true);
  });

  it("blocks a new title collision with an unchanged track in the same album", () => {
    const rows = buildProposalRows(
      [
        track("a", "Song (Deluxe)", "Album", "g"),
        track("b", "Song", "Album", "g"),
      ],
      { validatedCandidateClasses: validated, includeUnchanged: true },
    );
    const changed = rows.find((row) => row.persistentId === "a");
    expect(changed?.title.status).toBe("blocked");
    expect(changed?.conflicts.map((item) => item.persistentId)).toContain("b");
  });

  it("does not compare titles across unrelated album groups", () => {
    const rows = buildProposalRows(
      [
        track("a", "Song (Deluxe)", "First", "g1"),
        track("b", "Song", "Second", "g2"),
        track("c", "Song", "First", "g3", {
          artist: "Other Artist",
          albumArtist: "Other Artist",
        }),
      ],
      { validatedCandidateClasses: validated },
    );
    expect(rows[0]?.title.status).toBe("ready");
  });

  it("keeps separate same-name original album groups outside title collision scope", () => {
    const rows = buildProposalRows(
      [
        track("a", "Song (Deluxe)", "Album", "pressing-1"),
        track("b", "Song", "Album", "pressing-2"),
      ],
      { validatedCandidateClasses: validated },
    );
    expect(rows.find((row) => row.id === "track:a")?.title.status).toBe("ready");
  });

  it("blocks an album rename that would merge separate original groups", () => {
    const rows = buildProposalRows(
      [
        track("deluxe", "One", "Record (Deluxe Edition)", "deluxe-group"),
        track("standard", "Two", "Record", "standard-group"),
      ],
      { validatedCandidateClasses: validated, includeUnchanged: true },
    );
    const deluxe = rows.find((row) => row.persistentId === "deluxe");
    expect(deluxe?.album.status).toBe("blocked");
    expect(deluxe?.conflicts).toEqual(
      expect.arrayContaining([expect.objectContaining({ kind: "album", persistentId: "standard" })]),
    );
  });

  it("blocks only the album field when a member is unavailable", () => {
    const rows = buildProposalRows(
      [
        track("ready", "Song (Deluxe)", "Record (Deluxe)", "g"),
        track("missing", "Other", "Record (Deluxe)", "g", {
          cloudStatus: "removed",
        }),
      ],
      { validatedCandidateClasses: validated },
    );
    const ready = rows.find((row) => row.persistentId === "ready");
    expect(ready?.album.status).toBe("blocked");
    expect(ready?.title.status).toBe("ready");
    expect(ready?.status).toBe("ready");
    expect(ready?.selectable).toBe(true);
  });

  it("blocks album cleanup when grouping evidence is ambiguous", () => {
    const [row] = buildProposalRows(
      [
        track("a", "Song", "Record (Expanded)", "g", {
          albumGroup: { id: "g", confidence: "ambiguous" },
        }),
      ],
      { validatedCandidateClasses: validated },
    );
    expect(row.album.status).toBe("blocked");
    expect(row.status).toBe("review_needed");
  });

  it("blocks an inconsistent partial album rename inside one group", () => {
    const rows = buildProposalRows(
      [
        track("a", "A", "Record (Deluxe)", "g"),
        track("b", "B", "Record", "g"),
      ],
      { validatedCandidateClasses: validated, includeUnchanged: true },
    );
    expect(rows.find((row) => row.id === "track:a")?.album.status).toBe("blocked");
  });
});

describe("selection helpers", () => {
  it("selects only visible ready rows", () => {
    const rows = buildProposalRows(
      [
        track("a", "A (Deluxe)", "One", "g1"),
        track("b", "B (Deluxe)", "Two", "g2"),
      ],
      { validatedCandidateClasses: validated },
    );
    expect([...selectReadyResults(rows, new Set(["track:b"]))]).toEqual(["track:b"]);
  });

  it("links every selectable member of an album-wide rename", () => {
    const rows = buildProposalRows(
      [
        track("a", "A", "Record (Deluxe)", "g"),
        track("b", "B", "Record (Deluxe)", "g"),
      ],
      { validatedCandidateClasses: validated },
    );
    const selected = toggleRowSelection(rows, new Set(), "track:a");
    expect([...selected].sort()).toEqual(["track:a", "track:b"]);
  });

  it("reports hidden selection and rechecks partial-selection title collisions", () => {
    const rows = buildProposalRows(
      [
        track("a", "Song (Deluxe)", "Album", "g"),
        track("b", "Song", "Album", "g"),
      ],
      { validatedCandidateClasses: validated, includeUnchanged: true },
    );
    // Re-enable this row to isolate the selection-time safeguard from preview blocking.
    const changed = rows.find((row) => row.id === "track:a")!;
    changed.title.status = "ready";
    changed.status = "ready";
    changed.selectable = true;
    const result = evaluateSelection(rows, new Set(["track:a"]), new Set(["track:b"]));
    expect(result.valid).toBe(false);
    expect(result.hiddenSelectedCount).toBe(1);
    expect(result.conflicts[0]).toMatchObject({ persistentId: "b", kind: "title" });
  });
});
