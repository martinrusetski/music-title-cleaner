import { performance } from "node:perf_hooks";
import { buildProposalRows, type TrackSnapshot } from "../src/domain/index.js";
import { setPreviewSelection } from "../src/renderer/previewSelection.js";
import { rowRangeIds } from "../src/renderer/tableInteractions.js";

const sizes = process.argv.slice(2).map(Number).filter((value) => Number.isInteger(value) && value > 0);
const fixtureSizes = sizes.length ? sizes : [10_000, 50_000, 100_000];
const validated = new Set(["subscription"] as const);

function fixture(count: number): TrackSnapshot[] {
  return Array.from({ length: count }, (_, index) => {
    const albumIndex = Math.floor(index / 10);
    const trackNumber = index % 10 + 1;
    const suffix = albumIndex % 11 === 0 ? " (Deluxe Edition)" : albumIndex % 17 === 0 ? " (2011 Remaster)" : "";
    return {
      persistentId: `fixture-${index}`,
      title: `Track ${trackNumber} - Zażółć gęślą jaźń 🎵 ${"長".repeat(index % 40)}`,
      album: `Album ${albumIndex}${suffix}`,
      artist: `Artist ${albumIndex % 500}`,
      albumArtist: `Artist ${albumIndex % 500}`,
      sourceSummary: "Apple Music",
      cloudStatus: "subscription",
      trackClass: "subscription",
      locationEvidence: "no_local_file_exposed",
      albumGroup: { id: `album-${albumIndex}`, confidence: "confident" },
      trackNumber,
      discNumber: 1,
    };
  });
}

for (const size of fixtureSizes) {
  const input = fixture(size);
  const before = process.memoryUsage().heapUsed;
  const proposalStart = performance.now();
  const rows = buildProposalRows(input, { validatedCandidateClasses: validated });
  const proposalMs = performance.now() - proposalStart;
  const searchStart = performance.now();
  const matches = rows.filter((row) => `${row.title.original} ${row.album.original} ${row.artist} ${row.reasons.join(" ")}`.toLocaleLowerCase("en-US").includes("deluxe"));
  const searchMs = performance.now() - searchStart;
  const selectionStart = performance.now();
  const rowIds = rows.map((row) => row.id);
  const range = rowIds.length ? rowRangeIds(rowIds, rowIds[0], rowIds.at(-1)!) : [];
  const checked = setPreviewSelection(rows, new Set(), new Set(range), true);
  const selectionMs = performance.now() - selectionStart;
  const heapDeltaMb = (process.memoryUsage().heapUsed - before) / 1024 / 1024;
  process.stdout.write(`${JSON.stringify({ tracks: size, proposalRows: rows.length, searchMatches: matches.length, checkedRows: checked.size, proposalMs: Number(proposalMs.toFixed(1)), searchMs: Number(searchMs.toFixed(1)), selectionMs: Number(selectionMs.toFixed(1)), heapDeltaMb: Number(heapDeltaMb.toFixed(1)) })}\n`);
}
