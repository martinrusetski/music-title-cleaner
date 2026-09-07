import { performance } from "node:perf_hooks";
import { buildProposalRows, type TrackSnapshot } from "../src/domain/index.js";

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
  const heapDeltaMb = (process.memoryUsage().heapUsed - before) / 1024 / 1024;
  process.stdout.write(`${JSON.stringify({ tracks: size, proposalRows: rows.length, searchMatches: matches.length, proposalMs: Number(proposalMs.toFixed(1)), searchMs: Number(searchMs.toFixed(1)), heapDeltaMb: Number(heapDeltaMb.toFixed(1)) })}\n`);
}
