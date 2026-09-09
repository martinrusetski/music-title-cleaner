import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { promisify } from "node:util";
import type { MusicCapability, MusicScan, MusicTrackRecord, ScanProgress } from "./types.js";
import type { SafetyScan, SafetyTrackRecord } from "../shared/history.js";

const execFileAsync = promisify(execFile);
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

type OsaScalar = string | number | boolean | null;

export function parseOsaListOutput(output: string): OsaScalar[] {
  let index = 0;

  const skipWhitespace = (): void => {
    while (/\s/u.test(output[index] ?? "")) index += 1;
  };

  const parseString = (): string => {
    if (output[index] !== '"') throw new Error("Music returned an invalid OSA string.");
    index += 1;
    let value = "";
    while (index < output.length) {
      const character = output[index];
      if (character === '"') {
        index += 1;
        return value;
      }
      if (character === "\\") {
        index += 1;
        if (index >= output.length) throw new Error("Music returned an unterminated OSA string.");
        value += output[index];
        index += 1;
        continue;
      }
      value += character;
      index += 1;
    }
    throw new Error("Music returned an unterminated OSA string.");
  };

  const parseValue = (): OsaScalar => {
    skipWhitespace();
    if (output[index] === '"') return parseString();

    for (const prefix of ["date ", "file ", "alias "]) {
      if (output.startsWith(prefix, index)) {
        index += prefix.length;
        skipWhitespace();
        const value = parseString();
        while (index < output.length && output[index] !== "," && output[index] !== "}") index += 1;
        return value;
      }
    }

    const start = index;
    while (index < output.length && output[index] !== "," && output[index] !== "}") index += 1;
    const token = output.slice(start, index).trim();
    if (token === "missing value") return null;
    if (token === "true") return true;
    if (token === "false") return false;
    if (/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/iu.test(token)) {
      const value = Number(token);
      if (Number.isFinite(value)) return value;
    }
    if (!token) throw new Error("Music returned an empty OSA value.");
    return token;
  };

  skipWhitespace();
  if (output[index] !== "{") throw new Error("Music returned an invalid OSA list.");
  index += 1;
  skipWhitespace();

  const values: OsaScalar[] = [];
  let closed = false;
  if (output[index] === "}") {
    index += 1;
    closed = true;
  } else {
    while (index < output.length) {
      values.push(parseValue());
      skipWhitespace();
      if (output[index] === "}") {
        index += 1;
        closed = true;
        break;
      }
      if (output[index] !== ",") throw new Error("Music returned a malformed OSA list.");
      index += 1;
    }
  }

  if (!closed) throw new Error("Music returned an unterminated OSA list.");

  skipWhitespace();
  if (index !== output.length) throw new Error("Music returned trailing OSA data.");
  return values;
}

async function readColumn(fieldName: string): Promise<OsaScalar[]> {
  const { stdout } = await execFileAsync("/usr/bin/osascript", [
    "-s",
    "s",
    SCRIPT_PATH,
    "column",
    fieldName,
  ], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    timeout: 120_000,
  });
  return parseOsaListOutput(stdout);
}

function nullableText(value: OsaScalar | undefined, fieldName: string): string | null {
  if (value === null) return null;
  if (typeof value === "string" || typeof value === "number") return String(value);
  throw new Error(`Music returned an invalid ${fieldName} value.`);
}

function numericValue(value: OsaScalar | undefined, fieldName: string): number {
  if (value === null) return 0;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  throw new Error(`Music returned an invalid ${fieldName} value.`);
}

function booleanValue(value: OsaScalar | undefined, fieldName: string): boolean {
  if (value === null) return false;
  if (typeof value === "boolean") return value;
  throw new Error(`Music returned an invalid ${fieldName} value.`);
}

function columnsMatch(left: readonly OsaScalar[], right: readonly OsaScalar[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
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

interface MusicIdentity {
  libraryId: string;
  count: number;
}

async function readMusicIdentity(): Promise<MusicIdentity> {
  return runReadCommand<MusicIdentity>(["identity"]);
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
  const fieldNames = [
    "persistentId",
    "name",
    "album",
    "artist",
    "albumArtist",
    "cloudStatus",
    "trackClass",
    "mediaKind",
    "releaseDate",
    "sortName",
    "sortAlbum",
    "trackNumber",
    "discNumber",
    "trackCount",
    "discCount",
    "duration",
    "compilation",
  ] as const;
  const fileCount = before.collections.find((entry) => entry.kind === "file")?.count ?? 0;
  const columnCount = fieldNames.length + (fileCount > 0 ? 2 : 0);
  const columns = new Map<(typeof fieldNames)[number], OsaScalar[]>();
  let completedColumns = 0;
  onProgress?.({ stage: "reading", completed: 0, total: before.count });

  for (const fieldName of fieldNames) {
    const column = await readColumn(fieldName);
    if (column.length !== before.count) {
      throw new Error(`Music returned ${column.length} ${fieldName} values for the expected ${before.count}.`);
    }
    columns.set(fieldName, column);
    completedColumns += 1;
    onProgress?.({
      stage: "reading",
      completed: Math.floor((completedColumns / columnCount) * before.count),
      total: before.count,
    });
  }

  const fileLocations = new Map<string, boolean>();
  if (fileCount > 0) {
    const fileIds = await readColumn("filePersistentId");
    completedColumns += 1;
    onProgress?.({ stage: "reading", completed: Math.floor((completedColumns / columnCount) * before.count), total: before.count });
    const locations = await readColumn("fileLocation");
    completedColumns += 1;
    onProgress?.({ stage: "reading", completed: Math.floor((completedColumns / columnCount) * before.count), total: before.count });
    if (fileIds.length !== fileCount || locations.length !== fileCount) {
      throw new Error("Music returned incomplete local-file evidence.");
    }
    for (let index = 0; index < fileCount; index += 1) {
      const persistentId = nullableText(fileIds[index], "file persistent ID");
      if (persistentId) fileLocations.set(persistentId, locations[index] !== null);
    }
  }

  const getColumn = (fieldName: (typeof fieldNames)[number]): OsaScalar[] => {
    const column = columns.get(fieldName);
    if (!column) throw new Error(`Music did not return the ${fieldName} column.`);
    return column;
  };
  const rows: MusicTrackRecord[] = Array.from({ length: before.count }, (_, index) => {
    const persistentId = nullableText(getColumn("persistentId")[index], "persistent ID");
    return {
      persistentId,
      databaseId: null,
      name: nullableText(getColumn("name")[index], "name"),
      album: nullableText(getColumn("album")[index], "album"),
      artist: nullableText(getColumn("artist")[index], "artist"),
      albumArtist: nullableText(getColumn("albumArtist")[index], "album artist"),
      cloudStatus: nullableText(getColumn("cloudStatus")[index], "cloud status"),
      trackClass: nullableText(getColumn("trackClass")[index], "track class"),
      mediaKind: nullableText(getColumn("mediaKind")[index], "media kind"),
      releaseDate: nullableText(getColumn("releaseDate")[index], "release date"),
      sortName: nullableText(getColumn("sortName")[index], "sort name"),
      sortAlbum: nullableText(getColumn("sortAlbum")[index], "sort album"),
      trackNumber: numericValue(getColumn("trackNumber")[index], "track number"),
      discNumber: numericValue(getColumn("discNumber")[index], "disc number"),
      trackCount: numericValue(getColumn("trackCount")[index], "track count"),
      discCount: numericValue(getColumn("discCount")[index], "disc count"),
      duration: numericValue(getColumn("duration")[index], "duration"),
      compilation: booleanValue(getColumn("compilation")[index], "compilation"),
      hasLocation: persistentId ? (fileLocations.get(persistentId) ?? false) : false,
    };
  });

  onProgress?.({ stage: "checking", completed: rows.length, total: before.count });
  const [after, afterPersistentIds] = await Promise.all([
    readCapability(),
    readColumn("persistentId"),
  ]);
  if (
    before.libraryId !== after.libraryId ||
    before.count !== after.count ||
    JSON.stringify(before.collections) !== JSON.stringify(after.collections) ||
    !columnsMatch(getColumn("persistentId"), afterPersistentIds)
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

/** A compact fresh read used only by the writer's final identity and collision gate. */
export async function scanMusicSafetyState(): Promise<SafetyScan> {
  const before = await readMusicIdentity();
  const fieldNames = ["persistentId", "name", "album", "artist", "albumArtist"] as const;
  const columns = new Map<(typeof fieldNames)[number], OsaScalar[]>();
  const entries = await Promise.all(fieldNames.map(async (fieldName) => [fieldName, await readColumn(fieldName)] as const));
  for (const [fieldName, column] of entries) {
    if (column.length !== before.count) {
      throw new Error(`Music returned ${column.length} ${fieldName} values for the expected ${before.count}.`);
    }
    columns.set(fieldName, column);
  }
  const [after, afterPersistentIds] = await Promise.all([readMusicIdentity(), readColumn("persistentId")]);
  if (before.libraryId !== after.libraryId || before.count !== after.count || !columnsMatch(getColumnBefore(columns, "persistentId"), afterPersistentIds)) {
    throw new Error("The Music library changed during the final safety check.");
  }
  const getColumn = (fieldName: (typeof fieldNames)[number]) => columns.get(fieldName)!;
  const tracks: SafetyTrackRecord[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < before.count; index += 1) {
    const persistentId = nullableText(getColumn("persistentId")[index], "persistent ID");
    if (!persistentId) throw new Error("A track had no persistent ID during the final safety check.");
    if (seen.has(persistentId)) throw new Error("Music returned a duplicate persistent ID during the final safety check.");
    seen.add(persistentId);
    tracks.push({
      persistentId,
      libraryIndex: index + 1,
      name: nullableText(getColumn("name")[index], "name") ?? "",
      album: nullableText(getColumn("album")[index], "album") ?? "",
      artist: nullableText(getColumn("artist")[index], "artist") ?? "",
      albumArtist: nullableText(getColumn("albumArtist")[index], "album artist") ?? "",
    });
  }
  return { libraryId: before.libraryId, tracks };
}

function getColumnBefore<Key extends string>(columns: Map<Key, OsaScalar[]>, key: Key): OsaScalar[] {
  const value = columns.get(key);
  if (!value) throw new Error(`Music did not return the ${key} column.`);
  return value;
}
