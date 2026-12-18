import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  musicWriterBatchArguments,
  musicWriterFailureMessage,
} from "../../src/music/appleMusicWriter";

describe("Music batch identity", () => {
  it("passes the fresh Music item ID before the fallback database ID", () => {
    expect(musicWriterBatchArguments([{
      libraryId: "library",
      persistentId: "persistent",
      itemId: "333558",
      databaseId: "4242",
      field: "name",
      expected: "Song (Deluxe)",
      intended: "Song",
    }])).toEqual([
      "batch",
      "library",
      "persistent",
      "333558",
      "4242",
      "name",
      "Song (Deluxe)",
      "Song",
    ]);
  });

  it("does not address batch tracks through Music's positional index", () => {
    const script = readFileSync(
      new URL("../../resources/music-write.applescript", import.meta.url),
      "utf8",
    );
    expect(script).toContain("whose id is numericItemIdentity");
    expect(script).not.toContain("set targetTrack to track numericIndex of library playlist 1");
  });
});

describe("musicWriterFailureMessage", () => {
  it("does not copy command arguments into a saved Music error", () => {
    const failure = {
      message: "Command failed: /usr/bin/osascript music-write.applescript batch library-id private song title",
      stderr: "music-write.applescript:1203:1208: execution error: Music got an error: AppleEvent timed out. (-1712)\n",
    };
    const message = musicWriterFailureMessage(failure);
    expect(message).toBe("Music took too long to respond.");
    expect(message).not.toContain("private song title");
    expect(message).not.toContain("library-id");
  });

  it("reports a subprocess time limit without exposing its command", () => {
    const message = musicWriterFailureMessage({
      killed: true,
      signal: "SIGTERM",
      message: "Command failed: private metadata",
    });
    expect(message).toBe("Music took too long to respond.");
    expect(message).not.toContain("private metadata");
  });

  it("explains a missing Automation permission", () => {
    const message = musicWriterFailureMessage({
      stderr: "music-write.applescript: execution error: Not authorized to send Apple events to Music. (-1743)\n",
    });
    expect(message).toContain("System Settings › Privacy & Security › Automation");
  });
});
