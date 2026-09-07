import { describe, expect, it } from "vitest";
import { parseOsaListOutput } from "../../src/music/appleMusicAdapter";

describe("parseOsaListOutput", () => {
  it("decodes native OSA lists without losing punctuation, Unicode, or control characters", () => {
    const raw = '{"plain", "quote\\\" and backslash\\\\", "line 1\nline 2", "日本語 🎵", missing value, true, false, 123, 45.5, shared track, date "Sunday, 7 September 2026 at 12:34:56"}\n';
    expect(parseOsaListOutput(raw)).toEqual([
      "plain",
      'quote" and backslash\\',
      "line 1\nline 2",
      "日本語 🎵",
      null,
      true,
      false,
      123,
      45.5,
      "shared track",
      "Sunday, 7 September 2026 at 12:34:56",
    ]);
  });

  it("rejects trailing or structurally malformed output", () => {
    expect(() => parseOsaListOutput('{"one"} unexpected')).toThrow(/trailing/u);
    expect(() => parseOsaListOutput('{"unterminated}')).toThrow(/string/u);
    expect(() => parseOsaListOutput("{")).toThrow(/list/u);
  });
});
