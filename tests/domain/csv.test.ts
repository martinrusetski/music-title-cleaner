import { describe, expect, it } from "vitest";
import {
  buildProposalRows,
  encodePreviewCsvUtf8,
  serializePreviewCsv,
  type TrackSnapshot,
} from "../../src/domain";

describe("preview CSV", () => {
  it("quotes CSV values, preserves Unicode, and exposes no media path column", () => {
    const input: TrackSnapshot = {
      persistentId: "ABC-123",
      title: 'Zażółć, "Song" (Deluxe)',
      album: "Płyta",
      artist: "Beyoncé",
      albumArtist: "Beyoncé",
      sourceSummary: "Local file",
      cloudStatus: null,
      trackClass: "local_only",
      locationEvidence: "local_file_exposed",
      albumGroup: { id: "album-1", confidence: "confident" },
    };
    const rows = buildProposalRows([input], {
      validatedCandidateClasses: new Set(["local_only"]),
    });
    const csv = serializePreviewCsv(rows);
    const decoded = new TextDecoder("utf-8", { fatal: true }).decode(
      encodePreviewCsvUtf8(rows),
    );

    expect(decoded).toBe(csv);
    expect(csv).toContain('"Zażółć, ""Song"" (Deluxe)"');
    expect(csv).toContain("Beyoncé");
    expect(csv).not.toMatch(/media[_ ]?path/iu);
    expect(csv.endsWith("\r\n")).toBe(true);
  });
});
