import { promisify } from "node:util";
import { beforeEach, describe, expect, it, vi } from "vitest";

interface Call { file: string; args: string[]; signal?: AbortSignal }
const calls: Call[] = [];

// Music reports one shared track. Column reads hang until their signal aborts, as a slow osascript would.
vi.mock("node:child_process", () => {
  const run = (file: string, args: string[], options: { signal?: AbortSignal } = {}) => {
    calls.push({ file, args, signal: options.signal });
    if (file === "/usr/bin/pgrep") return Promise.resolve({ stdout: "1\n", stderr: "" });
    if (args.includes("capability")) {
      return Promise.resolve({ stdout: JSON.stringify({ libraryId: "LIB", count: 1, collections: [{ kind: "shared", count: 1 }] }), stderr: "" });
    }
    return new Promise((_resolve, reject) => {
      options.signal?.addEventListener("abort", () => reject(Object.assign(new Error("The operation was aborted"), { name: "AbortError" })));
    });
  };
  const execFile = Object.assign(() => { throw new Error("execFile is only used promisified"); }, { [promisify.custom]: run });
  return { execFile, default: { execFile } };
});

const { scanMusicLibrary, refreshMusicLibrary, ScanCanceledError } = await import("../../src/music/appleMusicAdapter");

const osascriptCalls = () => calls.filter((call) => call.file === "/usr/bin/osascript");
const columnReads = () => osascriptCalls().filter((call) => call.args.includes("column"));

describe("scan cancellation", () => {
  beforeEach(() => { calls.length = 0; });

  it("stops a scan mid-read and aborts every running osascript", async () => {
    const controller = new AbortController();
    const stages: string[] = [];
    const scan = scanMusicLibrary((progress) => stages.push(progress.stage), controller.signal);
    await vi.waitFor(() => expect(columnReads()).toHaveLength(4));
    controller.abort();
    await expect(scan).rejects.toBeInstanceOf(ScanCanceledError);
    expect(columnReads().every((call) => call.signal?.aborted)).toBe(true);
    expect(columnReads()).toHaveLength(4);
    expect(stages).toEqual(["connecting", "reading"]);
  });

  it("does not start osascript when the signal is already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(scanMusicLibrary(undefined, controller.signal)).rejects.toBeInstanceOf(ScanCanceledError);
    expect(osascriptCalls()).toHaveLength(0);
  });

  it("stops an Update Library refresh", async () => {
    const controller = new AbortController();
    const previous = { libraryId: "LIB", scannedAt: "2026-12-01T00:00:00Z", tracks: [] };
    const refresh = refreshMusicLibrary(previous, undefined, controller.signal);
    await vi.waitFor(() => expect(columnReads().length).toBeGreaterThan(0));
    controller.abort();
    await expect(refresh).rejects.toBeInstanceOf(ScanCanceledError);
  });
});
