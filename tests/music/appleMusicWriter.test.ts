import { describe, expect, it } from "vitest";
import { musicWriterFailureMessage } from "../../src/music/appleMusicWriter";

describe("musicWriterFailureMessage", () => {
  it("does not copy command arguments into a saved Music error", () => {
    const failure = {
      message: "Command failed: /usr/bin/osascript music-write.applescript batch library-id private song title",
      stderr: "music-write.applescript:1203:1208: execution error: Music got an error: AppleEvent timed out. (-1712)\n",
    };
    const message = musicWriterFailureMessage(failure);
    expect(message).toBe("Music automation failed (AppleScript error -1712).");
    expect(message).not.toContain("private song title");
    expect(message).not.toContain("library-id");
  });

  it("reports a subprocess time limit without exposing its command", () => {
    const message = musicWriterFailureMessage({
      killed: true,
      signal: "SIGTERM",
      message: "Command failed: private metadata",
    });
    expect(message).toBe("Music automation exceeded its time limit.");
    expect(message).not.toContain("private metadata");
  });
});
