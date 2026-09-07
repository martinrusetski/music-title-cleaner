import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { promisify } from "node:util";
import type { MusicCapability, MusicScan, MusicTrackRecord, ScanProgress } from "./types.js";

const execFileAsync = promisify(execFile);
const CHUNK_SIZE = 250;
const packagedResources = (process as NodeJS.Process & { defaultApp?: boolean; resourcesPath?: string }).resourcesPath;
const SCRIPT_PATH = process.versions.electron && !process.defaultApp && packagedResources
  ? path.join(packagedResources, "music-read.applescript")
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../resources/music-read.applescript");

export class MusicNotRunningError extends Error {
  constructor() {
    super("Music needs to be open before scanning.");
    this.name = "MusicNotRunningError";
  }
}

async function runReadCommand<T>(args: readonly string[]): Promise<T> {
  const { stdout } = await execFileAsync("/usr/bin/osascript", [SCRIPT_PATH, ...args], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    timeout: 120_000,
  });
  return JSON.parse(stdout.trim()) as T;
}

export async function isMusicRunning(): Promise<boolean> {
  try {
    await execFileAsync("/usr/bin/pgrep", ["-x", "Music"], { timeout: 2_000 });
    return true;
  } catch {
    return false;
  }
}

export async function openMusic(): Promise<void> {
  await execFileAsync("/usr/bin/open", ["-a", "Music"], { timeout: 10_000 });
}

export async function readCapability(): Promise<MusicCapability> {
  if (!(await isMusicRunning())) throw new MusicNotRunningError();
  return runReadCommand<MusicCapability>(["capability"]);
}

export async function scanMusicLibrary(
  onProgress?: (progress: ScanProgress) => void,
): Promise<MusicScan> {
  onProgress?.({ stage: "connecting", completed: 0, total: 0 });
  const before = await readCapability();
  const rows: MusicTrackRecord[] = [];

  for (let start = 1; start <= before.count; start += CHUNK_SIZE) {
    const end = Math.min(before.count, start + CHUNK_SIZE - 1);
    const chunk = await runReadCommand<MusicTrackRecord[]>([
      "chunk",
      String(start),
      String(end),
    ]);
    if (chunk.length !== end - start + 1) {
      throw new Error(`Music returned ${chunk.length} tracks for the expected ${end - start + 1}.`);
    }
    rows.push(...chunk);
    onProgress?.({ stage: "reading", completed: rows.length, total: before.count });
  }

  onProgress?.({ stage: "checking", completed: rows.length, total: before.count });
  const after = await readCapability();
  if (before.libraryId !== after.libraryId || before.count !== after.count) {
    throw new Error("This scan is incomplete because the Music library changed while it was being read.");
  }

  const seen = new Set<string>();
  const uniqueRows: MusicTrackRecord[] = [];
  for (const row of rows) {
    const identity = row.persistentId || row.databaseId;
    if (!identity) throw new Error("This scan is incomplete because a track had no stable identity.");
    if (!seen.has(identity)) {
      seen.add(identity);
      uniqueRows.push(row);
    }
  }

  return {
    libraryId: before.libraryId,
    scannedAt: new Date().toISOString(),
    tracks: uniqueRows,
  };
}
