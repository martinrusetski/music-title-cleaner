import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { promisify } from "node:util";
import type { MusicCapability, MusicScan, MusicTrackRecord, ScanProgress } from "./types.js";
import type { SafetyScan, SafetyTrackRecord } from "../shared/history.js";
import { musicWriterFailureMessage } from "./appleMusicWriter.js";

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

export class ScanCanceledError extends Error {
  constructor() {
    super("The scan was stopped.");
    this.name = "ScanCanceledError";
  }
}

const UNREADABLE = "Music sent back data the app couldn’t read. Scan again.";
const NO_ID = "Music returned a song without an ID. Scan again.";

/** A read failure: the message is for the user, the technical detail goes in `cause` for the log. */
function unreadable(detail: string): Error {
  return new Error(UNREADABLE, { cause: detail });
}

function missingId(detail: string): Error {
  return new Error(NO_ID, { cause: detail });
}

function throwIfCanceled(signal?: AbortSignal): void {
  if (signal?.aborted) throw new ScanCanceledError();
}

/** Runs one read through osascript; aborting the signal kills the process and rejects with ScanCanceledError. */
async function runOsascript(args: readonly string[], signal?: AbortSignal): Promise<string> {
  throwIfCanceled(signal);
  try {
    const { stdout } = await execFileAsync("/usr/bin/osascript", [...args], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      timeout: 120_000,
      signal,
    });
    return stdout;
  } catch (error) {
    throwIfCanceled(signal);
    throw new Error(musicWriterFailureMessage(error), { cause: error });
  }
}

async function runReadCommand<T>(args: readonly string[], signal?: AbortSignal): Promise<T> {
  const stdout = await runOsascript([SCRIPT_PATH, ...args], signal);
  return JSON.parse(stdout.trim()) as T;
}

type OsaScalar = string | number | boolean | null;

export function parseOsaListOutput(output: string): OsaScalar[] {
  let index = 0;

  const skipWhitespace = (): void => {
    while (/\s/u.test(output[index] ?? "")) index += 1;
  };

  const parseString = (): string => {
    if (output[index] !== '"') throw unreadable("Music returned an invalid OSA string.");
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
        if (index >= output.length) throw unreadable("Music returned an unterminated OSA string.");
        value += output[index];
        index += 1;
        continue;
      }
      value += character;
      index += 1;
    }
    throw unreadable("Music returned an unterminated OSA string.");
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
    if (!token) throw unreadable("Music returned an empty OSA value.");
    return token;
  };

  skipWhitespace();
  if (output[index] !== "{") throw unreadable("Music returned an invalid OSA list.");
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
      if (output[index] !== ",") throw unreadable("Music returned a malformed OSA list.");
      index += 1;
    }
  }

  if (!closed) throw unreadable("Music returned an unterminated OSA list.");

  skipWhitespace();
  if (index !== output.length) throw unreadable("Music returned trailing OSA data.");
  return values;
}

async function readColumn(fieldName: string, signal?: AbortSignal): Promise<OsaScalar[]> {
  return parseOsaListOutput(await runOsascript(["-s", "s", SCRIPT_PATH, "column", fieldName], signal));
}

async function mapWithConcurrency<Input, Output>(
  inputs: readonly Input[],
  limit: number,
  task: (input: Input) => Promise<Output>,
): Promise<Output[]> {
  const results = new Array<Output>(inputs.length);
  let nextIndex = 0;
  await Promise.all(Array.from({ length: Math.min(limit, inputs.length) }, async () => {
    while (nextIndex < inputs.length) {
      const index = nextIndex;
      nextIndex += 1;
      results[index] = await task(inputs[index]);
    }
  }));
  return results;
}

function nullableText(value: OsaScalar | undefined, fieldName: string): string | null {
  if (value === null) return null;
  if (typeof value === "string" || typeof value === "number") return String(value);
  throw unreadable(`Music returned an invalid ${fieldName} value.`);
}

function numericValue(value: OsaScalar | undefined, fieldName: string): number {
  if (value === null) return 0;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  throw unreadable(`Music returned an invalid ${fieldName} value.`);
}

function booleanValue(value: OsaScalar | undefined, fieldName: string): boolean {
  if (value === null) return false;
  if (typeof value === "boolean") return value;
  throw unreadable(`Music returned an invalid ${fieldName} value.`);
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

export async function readCapability(signal?: AbortSignal): Promise<MusicCapability> {
  if (!(await isMusicRunning())) throw new MusicNotRunningError();
  return runReadCommand<MusicCapability>(["capability"], signal);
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
  signal?: AbortSignal,
): Promise<MusicScan> {
  onProgress?.({ stage: "connecting", completed: 0, total: 0 });
  const before = await readCapability(signal);
  const enumeratedCount = before.collections.reduce((total, collection) => total + collection.count, 0);
  if (enumeratedCount !== before.count) {
    throw unreadable(`Music reports ${before.count} tracks, but only ${enumeratedCount} belong to readable track classes.`);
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
    "modificationDate",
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

  const readJobs = [
    ...fieldNames.map((fieldName) => ({ fieldName, kind: "track" as const })),
    ...(fileCount > 0 ? [
      { fieldName: "filePersistentId", kind: "file" as const },
      { fieldName: "fileLocation", kind: "file" as const },
    ] : []),
  ];
  const loadedColumns = await mapWithConcurrency(readJobs, 4, async (job) => {
    const column = await readColumn(job.fieldName, signal);
    const expected = job.kind === "track" ? before.count : fileCount;
    if (column.length !== expected) {
      throw unreadable(`Music returned ${column.length} ${job.fieldName} values for the expected ${expected}.`);
    }
    completedColumns += 1;
    onProgress?.({ stage: "reading", completed: Math.floor((completedColumns / columnCount) * before.count), total: before.count });
    return [job.fieldName, column] as const;
  });
  for (const [fieldName, column] of loadedColumns) {
    if (fieldNames.includes(fieldName as (typeof fieldNames)[number])) {
      columns.set(fieldName as (typeof fieldNames)[number], column);
    }
  }

  const fileLocations = new Map<string, boolean>();
  if (fileCount > 0) {
    const fileIds = loadedColumns.find(([name]) => name === "filePersistentId")?.[1] ?? [];
    const locations = loadedColumns.find(([name]) => name === "fileLocation")?.[1] ?? [];
    for (let index = 0; index < fileCount; index += 1) {
      const persistentId = nullableText(fileIds[index], "file persistent ID");
      if (persistentId) fileLocations.set(persistentId, locations[index] !== null);
    }
  }

  const getColumn = (fieldName: (typeof fieldNames)[number]): OsaScalar[] => {
    const column = columns.get(fieldName);
    if (!column) throw unreadable(`Music did not return the ${fieldName} column.`);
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
      modificationDate: nullableText(getColumn("modificationDate")[index], "modification date"),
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
    readCapability(signal),
    readColumn("persistentId", signal),
  ]);
  if (
    before.libraryId !== after.libraryId ||
    before.count !== after.count ||
    JSON.stringify(before.collections) !== JSON.stringify(after.collections) ||
    !columnsMatch(getColumn("persistentId"), afterPersistentIds)
  ) {
    throw new Error("The library changed during the scan. Scan again.");
  }

  const seen = new Set<string>();
  const uniqueRows: MusicTrackRecord[] = [];
  for (const row of rows) {
    const identity = row.persistentId || row.databaseId;
    if (!identity) throw missingId("A track had no stable identity during the scan.");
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

type SelectedRow = Array<string | null>;

async function readSelectedRows(indices: readonly number[], signal?: AbortSignal): Promise<SelectedRow[]> {
  return runReadCommand<SelectedRow[]>(["rows", ...indices.map(String)], signal);
}

function selectedNumber(value: string | null | undefined, fieldName: string): number {
  if (value === null) return 0;
  if (typeof value === "string") {
    const parsed = Number(value.replace(",", "."));
    if (Number.isFinite(parsed)) return parsed;
  }
  throw unreadable(`Music returned an invalid ${fieldName} value for a changed track.`);
}

function selectedBoolean(value: string | null | undefined, fieldName: string): boolean {
  if (value === null || value === "false") return false;
  if (value === "true") return true;
  throw unreadable(`Music returned an invalid ${fieldName} value for a changed track.`);
}

export function changedTrackIndices(
  previous: MusicScan,
  persistentIds: readonly OsaScalar[],
  modificationDates: readonly OsaScalar[],
  fileLocations: ReadonlyMap<string, boolean>,
): number[] {
  const previousById = new Map(previous.tracks.flatMap((track) => track.persistentId ? [[track.persistentId, track] as const] : []));
  const changed: number[] = [];
  for (let index = 0; index < persistentIds.length; index += 1) {
    const persistentId = nullableText(persistentIds[index], "persistent ID");
    if (!persistentId) {
      changed.push(index + 1);
      continue;
    }
    const old = previousById.get(persistentId);
    const modificationDate = nullableText(modificationDates[index], "modification date");
    if (!old || modificationDate === null || old.modificationDate !== modificationDate || old.hasLocation !== (fileLocations.get(persistentId) ?? false)) {
      changed.push(index + 1);
    }
  }
  return changed;
}

export function musicScanNeedsFullRefresh(previous: MusicScan): boolean {
  return previous.tracks.some((track) => track.modificationDate === undefined);
}

export async function refreshMusicLibrary(
  previous: MusicScan,
  onProgress?: (progress: ScanProgress) => void,
  signal?: AbortSignal,
): Promise<MusicScan> {
  if (musicScanNeedsFullRefresh(previous)) {
    return scanMusicLibrary(onProgress, signal);
  }

  onProgress?.({ stage: "connecting", completed: 0, total: 0 });
  const before = await readCapability(signal);
  if (before.libraryId !== previous.libraryId) return scanMusicLibrary(onProgress, signal);
  const enumeratedCount = before.collections.reduce((total, collection) => total + collection.count, 0);
  if (enumeratedCount !== before.count) {
    throw unreadable(`Music reports ${before.count} tracks, but only ${enumeratedCount} belong to readable track classes.`);
  }
  const fileCount = before.collections.find((entry) => entry.kind === "file")?.count ?? 0;
  onProgress?.({ stage: "reading", completed: 0, total: before.count });
  const fingerprintFields = ["persistentId", "modificationDate", ...(fileCount > 0 ? ["filePersistentId", "fileLocation"] : [])];
  const fingerprintEntries = await mapWithConcurrency(fingerprintFields, 4, async (fieldName) => [fieldName, await readColumn(fieldName, signal)] as const);
  const fingerprints = new Map(fingerprintEntries);
  const persistentIds = fingerprints.get("persistentId") ?? [];
  const modificationDates = fingerprints.get("modificationDate") ?? [];
  if (persistentIds.length !== before.count || modificationDates.length !== before.count) {
    throw unreadable("Music returned incomplete track-change information.");
  }

  const fileIds = fingerprints.get("filePersistentId") ?? [];
  const locations = fingerprints.get("fileLocation") ?? [];
  if (fileIds.length !== fileCount || locations.length !== fileCount) throw unreadable("Music returned incomplete local-file evidence.");
  const fileLocations = new Map<string, boolean>();
  for (let index = 0; index < fileCount; index += 1) {
    const persistentId = nullableText(fileIds[index], "file persistent ID");
    if (persistentId) fileLocations.set(persistentId, locations[index] !== null);
  }

  const changedIndices = changedTrackIndices(previous, persistentIds, modificationDates, fileLocations);
  const fullScanThreshold = Math.min(50, Math.max(10, Math.floor(before.count * 0.001)));
  if (changedIndices.length > fullScanThreshold) return scanMusicLibrary(onProgress, signal);

  let changedRows: SelectedRow[] = [];
  if (changedIndices.length > 0) {
    changedRows = await readSelectedRows(changedIndices, signal);
    if (changedRows.length !== changedIndices.length || changedRows.some((row) => !Array.isArray(row) || row.length !== 17)) {
      throw unreadable("Music returned incomplete metadata for changed tracks.");
    }
    const verifiedModificationDates = changedRows.map((row) => row[16]);
    const expectedModificationDates = changedIndices.map((libraryIndex) => modificationDates[libraryIndex - 1]);
    if (!columnsMatch(expectedModificationDates, verifiedModificationDates)) {
      throw new Error("The library changed during the update. Try again.");
    }
  }

  const oldById = new Map(previous.tracks.flatMap((track) => track.persistentId ? [[track.persistentId, track] as const] : []));
  const changedPosition = new Map(changedIndices.map((libraryIndex, position) => [libraryIndex - 1, position]));
  const seen = new Set<string>();
  const tracks: MusicTrackRecord[] = persistentIds.map((rawId, index) => {
    const persistentId = nullableText(rawId, "persistent ID");
    if (!persistentId) throw missingId("A track had no stable identity during refresh.");
    if (seen.has(persistentId)) throw missingId("Music returned a duplicate persistent ID during refresh.");
    seen.add(persistentId);
    const position = changedPosition.get(index);
    if (position === undefined) {
      const old = oldById.get(persistentId);
      if (!old) throw unreadable("A new track was not read during refresh.");
      return old.databaseId === null ? old : { ...old, databaseId: null };
    }
    const row = changedRows[position];
    return {
      persistentId,
      databaseId: null,
      name: row[0],
      album: row[1],
      artist: row[2],
      albumArtist: row[3],
      cloudStatus: row[4],
      trackClass: row[5],
      mediaKind: row[6],
      releaseDate: row[7],
      modificationDate: nullableText(modificationDates[index], "modification date"),
      sortName: row[8],
      sortAlbum: row[9],
      trackNumber: selectedNumber(row[10], "track number"),
      discNumber: selectedNumber(row[11], "disc number"),
      trackCount: selectedNumber(row[12], "track count"),
      discCount: selectedNumber(row[13], "disc count"),
      duration: selectedNumber(row[14], "duration"),
      compilation: selectedBoolean(row[15], "compilation"),
      hasLocation: fileLocations.get(persistentId) ?? false,
    };
  });

  onProgress?.({ stage: "checking", completed: tracks.length, total: before.count });
  const [after, afterPersistentIds] = await Promise.all([readCapability(signal), readColumn("persistentId", signal)]);
  if (
    before.libraryId !== after.libraryId ||
    before.count !== after.count ||
    JSON.stringify(before.collections) !== JSON.stringify(after.collections) ||
    !columnsMatch(persistentIds, afterPersistentIds)
  ) {
    throw new Error("The library changed during the update. Try again.");
  }
  return { libraryId: before.libraryId, scannedAt: new Date().toISOString(), tracks };
}

/** A compact fresh read used only by the writer's final identity and collision gate. */
export async function scanMusicSafetyState(): Promise<SafetyScan> {
  const before = await readMusicIdentity();
  const fieldNames = ["persistentId", "itemId", "name", "album", "artist", "albumArtist"] as const;
  const columns = new Map<(typeof fieldNames)[number], OsaScalar[]>();
  const entries = await Promise.all(fieldNames.map(async (fieldName) => [fieldName, await readColumn(fieldName)] as const));
  for (const [fieldName, column] of entries) {
    if (column.length !== before.count) {
      throw unreadable(`Music returned ${column.length} ${fieldName} values for the expected ${before.count}.`);
    }
    columns.set(fieldName, column);
  }
  const [after, afterPersistentIds] = await Promise.all([readMusicIdentity(), readColumn("persistentId")]);
  if (before.libraryId !== after.libraryId || before.count !== after.count || !columnsMatch(getColumnBefore(columns, "persistentId"), afterPersistentIds)) {
    throw new Error("The library changed in Music. Update the library and try again.");
  }
  const getColumn = (fieldName: (typeof fieldNames)[number]) => columns.get(fieldName)!;
  const tracks: SafetyTrackRecord[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < before.count; index += 1) {
    const persistentId = nullableText(getColumn("persistentId")[index], "persistent ID");
    if (!persistentId) throw missingId("A track had no persistent ID during the final safety check.");
    const itemId = nullableText(getColumn("itemId")[index], "item ID");
    if (!itemId) throw missingId("A track had no Music item ID during the final safety check.");
    if (seen.has(persistentId)) throw missingId("Music returned a duplicate persistent ID during the final safety check.");
    seen.add(persistentId);
    tracks.push({
      persistentId,
      itemId,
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
  if (!value) throw unreadable(`Music did not return the ${key} column.`);
  return value;
}
