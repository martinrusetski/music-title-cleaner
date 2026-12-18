import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { promisify } from "node:util";
import type {
  ConditionalWriteResult,
  MetadataField,
  SafetyTrackRecord,
} from "../shared/history.js";

const execFileAsync = promisify(execFile);
const packagedResources = (process as NodeJS.Process & { defaultApp?: boolean; resourcesPath?: string }).resourcesPath;
const SCRIPT_PATH = process.versions.electron && !process.defaultApp && packagedResources
  ? path.join(packagedResources, "music-write.applescript")
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../resources/music-write.applescript");

export function musicWriterFailureMessage(error: unknown): string {
  if (!error || typeof error !== "object") return "Music didn’t respond.";
  const failure = error as { killed?: boolean; signal?: string; stderr?: string };
  if (failure.killed || failure.signal) return "Music took too long to respond.";
  const appleScriptCode = failure.stderr?.match(/\((-?\d+)\)\s*$/u)?.[1];
  // -1743: macOS has not allowed this app to control Music.
  if (appleScriptCode === "-1743") return "The app isn’t allowed to control Music. Turn it on in System Settings › Privacy & Security › Automation.";
  // -1712: the Apple event timed out.
  if (appleScriptCode === "-1712") return "Music took too long to respond.";
  return "Music didn’t respond.";
}

async function runWriter<T>(args: readonly string[], timeout = 30_000): Promise<T> {
  try {
    const { stdout } = await execFileAsync("/usr/bin/osascript", [SCRIPT_PATH, ...args], {
      encoding: "utf8",
      maxBuffer: 4 * 1024 * 1024,
      timeout,
    });
    return JSON.parse(stdout.trim()) as T;
  } catch (error) {
    throw new Error(musicWriterFailureMessage(error), { cause: error });
  }
}

export interface ConditionalWriteInput {
  libraryId: string;
  persistentId: string;
  databaseId?: string;
  itemId?: string;
  field: MetadataField;
  expected: string;
  intended: string;
}

export interface MusicMutationAdapter {
  readSafetyState(): Promise<import("../shared/history.js").SafetyScan>;
  readTrack(persistentId: string, databaseId: string | undefined, libraryId: string): Promise<SafetyTrackRecord | null>;
  writeIfCurrent(input: ConditionalWriteInput): Promise<ConditionalWriteResult>;
  writeBatchIfCurrent?(inputs: readonly ConditionalWriteInput[]): Promise<ConditionalWriteResult[]>;
}

interface WriterReadResult {
  status: "found" | "missing" | "identity_mismatch";
  persistentId?: string;
  databaseId?: string;
  name?: string;
  album?: string;
  artist?: string;
  albumArtist?: string;
  cloudStatus?: string;
  trackClass?: string;
  releaseDate?: string;
}

export async function readMusicTrack(
  persistentId: string,
  databaseId?: string,
  libraryId = "",
): Promise<SafetyTrackRecord | null> {
  const result = await runWriter<WriterReadResult>(["read", persistentId, databaseId ?? "", libraryId]);
  if (result.status !== "found" || !result.persistentId) return null;
  return {
    persistentId: result.persistentId,
    databaseId: result.databaseId,
    name: result.name ?? "",
    album: result.album ?? "",
    artist: result.artist ?? "",
    albumArtist: result.albumArtist ?? "",
    cloudStatus: result.cloudStatus,
    trackClass: result.trackClass,
    releaseDate: result.releaseDate,
  };
}

export function writeMusicFieldIfCurrent(input: ConditionalWriteInput): Promise<ConditionalWriteResult> {
  return runWriter<ConditionalWriteResult>([
    "write",
    input.persistentId,
    input.databaseId ?? "",
    input.libraryId,
    input.field,
    input.expected,
    input.intended,
    input.itemId ?? "",
  ]);
}

export function musicWriterBatchArguments(inputs: readonly ConditionalWriteInput[]): string[] {
  const libraryId = inputs[0]?.libraryId;
  if (!libraryId) throw new Error("A Music write batch cannot be empty.");
  if (inputs.some((input) => input.libraryId !== libraryId)) throw new Error("A Music write batch cannot span libraries.");
  const args = ["batch", libraryId];
  for (const input of inputs) {
    args.push(
      input.persistentId,
      input.itemId ?? "",
      input.databaseId ?? "",
      input.field,
      input.expected,
      input.intended,
    );
  }
  return args;
}

export function writeMusicBatchIfCurrent(inputs: readonly ConditionalWriteInput[]): Promise<ConditionalWriteResult[]> {
  if (inputs.length === 0) return Promise.resolve([]);
  return runWriter<ConditionalWriteResult[]>(musicWriterBatchArguments(inputs), 60_000);
}
