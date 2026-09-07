import { performance } from "node:perf_hooks";
import { scanMusicLibrary } from "../src/music/appleMusicAdapter.js";

const startedAt = performance.now();
const scan = await scanMusicLibrary();
const elapsedMs = performance.now() - startedAt;

process.stdout.write(`${JSON.stringify({
  tracks: scan.tracks.length,
  elapsedSeconds: Number((elapsedMs / 1_000).toFixed(2)),
  tracksPerSecond: Math.round(scan.tracks.length / (elapsedMs / 1_000)),
})}\n`);

if (elapsedMs > 120_000) {
  process.stderr.write("Music import exceeded the two-minute usability budget.\n");
  process.exitCode = 1;
}
