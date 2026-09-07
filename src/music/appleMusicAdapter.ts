import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { promisify } from "node:util";
import type { MusicCapability, MusicScan, MusicTrackRecord, ScanProgress } from "./types.js";

const execFileAsync = promisify(execFile);
// AppleScript's record coercion becomes sharply non-linear on large result
// sets. Small bounded reads keep Music responsive and each request well below
// the timeout, even for very large libraries.
const CHUNK_SIZE = 100;
const PROTOCOL_HEADER = "MTN1";
const ESCAPE_CHARACTER = "\x1d";
const RECORD_SEPARATOR = "\x1e";
const FIELD_SEPARATOR = "\x1f";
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

export function parseMusicChunkOutput(output: string): MusicTrackRecord[] {
  const protocolOutput = output.replace(/\r?\n$/u, "");
  if (protocolOutput.startsWith(`${PROTOCOL_HEADER}${RECORD_SEPARATOR}`)) {
    const rows = protocolOutput.slice(PROTOCOL_HEADER.length + 1);
    if (!rows) return [];

    return rows.split(RECORD_SEPARATOR).map((row) => {
      const fields = row.split(FIELD_SEPARATOR);
      if (fields.length !== 19) {
        throw new Error(`Music returned a malformed track record with ${fields.length} fields.`);
      }

      return {
        persistentId: decodeProtocolText(fields[0]),
        databaseId: decodeProtocolText(fields[1]),
        name: decodeProtocolText(fields[2]),
        album: decodeProtocolText(fields[3]),
        artist: decodeProtocolText(fields[4]),
        albumArtist: decodeProtocolText(fields[5]),
        cloudStatus: decodeProtocolText(fields[6]),
        trackClass: decodeProtocolText(fields[7]),
        mediaKind: decodeProtocolText(fields[8]),
        releaseDate: decodeProtocolText(fields[9]),
        sortName: decodeProtocolText(fields[10]),
        sortAlbum: decodeProtocolText(fields[11]),
        trackNumber: decodeProtocolNumber(fields[12]),
        discNumber: decodeProtocolNumber(fields[13]),
        trackCount: decodeProtocolNumber(fields[14]),
        discCount: decodeProtocolNumber(fields[15]),
        duration: decodeProtocolNumber(fields[16]),
        compilation: decodeProtocolBoolean(fields[17]),
        hasLocation: decodeProtocolBoolean(fields[18]),
      };
    });
  }

  // V1 briefly emitted a bare localized duration such as 123,45. Repair only
  // that exact schema position so an interrupted older scan can still finish;
  // the current AppleScript always quotes the locale-formatted value.
  const repaired = output.trim().replace(
    /(?<!\\)("duration"\s*:\s*-?\d+),(\d+)(?=\s*,\s*"compilation")/gu,
    "$1.$2",
  );
  const records = JSON.parse(repaired) as Array<Omit<MusicTrackRecord, "duration"> & { duration: number | string }>;
  return records.map((record) => {
    const duration = typeof record.duration === "number"
      ? record.duration
      : Number(record.duration.replace(",", "."));
    if (!Number.isFinite(duration)) throw new Error("Music returned an invalid track duration.");
    return { ...record, duration };
  });
}

function decodeProtocolText(field: string | undefined): string | null {
  if (field === "N") return null;
  if (!field?.startsWith("S")) throw new Error("Music returned an invalid text field.");

  let decoded = "";
  const encoded = field.slice(1);
  for (let index = 0; index < encoded.length; index += 1) {
    const character = encoded[index];
    if (character !== ESCAPE_CHARACTER) {
      decoded += character;
      continue;
    }

    const escaped = encoded[index + 1];
    if (escaped === "e") decoded += ESCAPE_CHARACTER;
    else if (escaped === "r") decoded += RECORD_SEPARATOR;
    else if (escaped === "f") decoded += FIELD_SEPARATOR;
    else throw new Error("Music returned an invalid escaped text field.");
    index += 1;
  }
  return decoded;
}

function decodeProtocolNumber(field: string | undefined): number {
  if (!field?.startsWith("D")) throw new Error("Music returned an invalid numeric field.");
  const value = Number(field.slice(1).replace(",", "."));
  if (!Number.isFinite(value)) throw new Error("Music returned an invalid numeric field.");
  return value;
}

function decodeProtocolBoolean(field: string | undefined): boolean {
  if (field === "B1") return true;
  if (field === "B0") return false;
  throw new Error("Music returned an invalid boolean field.");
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
  const enumeratedCount = before.collections.reduce((total, collection) => total + collection.count, 0);
  if (enumeratedCount !== before.count) {
    throw new Error(`Music reports ${before.count} tracks, but only ${enumeratedCount} belong to readable track classes.`);
  }
  const rows: MusicTrackRecord[] = [];
  onProgress?.({ stage: "reading", completed: 0, total: before.count });

  for (const collection of before.collections) {
    for (let start = 1; start <= collection.count; start += CHUNK_SIZE) {
      const end = Math.min(collection.count, start + CHUNK_SIZE - 1);
      const { stdout } = await execFileAsync("/usr/bin/osascript", [
        SCRIPT_PATH,
        "chunk",
        collection.kind,
        String(start),
        String(end),
      ], {
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
        timeout: 120_000,
      });
      const chunk = parseMusicChunkOutput(stdout);
      if (chunk.length !== end - start + 1) {
        throw new Error(`Music returned ${chunk.length} ${collection.kind} tracks for the expected ${end - start + 1}.`);
      }
      rows.push(...chunk);
      onProgress?.({ stage: "reading", completed: rows.length, total: before.count });
    }
  }

  onProgress?.({ stage: "checking", completed: rows.length, total: before.count });
  const after = await readCapability();
  if (
    before.libraryId !== after.libraryId ||
    before.count !== after.count ||
    JSON.stringify(before.collections) !== JSON.stringify(after.collections)
  ) {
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
