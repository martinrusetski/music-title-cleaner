import { describe, expect, it } from "vitest";
import { normalizeMusicName } from "../../src/domain";

describe("normalizeMusicName", () => {
  it.each([
    ["Album (Deluxe)", "Album"],
    ["Album (Deluxe Edition)", "Album"],
    ["Album [deluxe version]", "Album"],
    ["Album (Super Deluxe Edition)", "Album"],
    ["Album [Expanded]", "Album"],
    ["Album - Expanded Version", "Album"],
  ])("automatically removes the narrow edition vocabulary from %s", (input, expected) => {
    const result = normalizeMusicName(input);
    expect(result.disposition).toBe("automatic");
    expect(result.proposed).toBe(expected);
  });

  it("removes repeated trailing blocks only while every removed block is understood", () => {
    const result = normalizeMusicName(
      "Álbum  (Demo) (Deluxe Edition) [Expanded Version]",
    );
    expect(result.disposition).toBe("automatic");
    expect(result.proposed).toBe("Álbum  (Demo)");
    expect(result.removedQualifiers.map((item) => item.rule)).toEqual([
      "deluxe",
      "expanded",
    ]);
  });

  it("does not reach through an unknown terminal block", () => {
    expect(normalizeMusicName("Album (Deluxe) (Demo)")).toMatchObject({
      disposition: "unchanged",
      proposed: "Album (Deluxe) (Demo)",
    });
  });

  it.each([
    ["Song (2011 Remaster)", "Song"],
    ["Song - Remastered 2020", "Song"],
    ["Album (25th Anniversary Edition)", "Album"],
    ["Album [Reissue]", "Album"],
    ["Album (Collector's Edition)", "Album"],
    ["Album (Bonus Tracks)", "Album"],
  ])("automatically removes an exact terminal cleanup label from %s", (input, expected) => {
    const result = normalizeMusicName(input);
    expect(result.disposition).toBe("automatic");
    expect(result.proposed).toBe(expected);
  });

  it("preserves an earlier meaningful qualifier before an exact removable suffix", () => {
    expect(normalizeMusicName("Song (Demo) (2011 Remaster)")).toMatchObject({
      disposition: "automatic",
      proposed: "Song (Demo)",
    });
  });

  it.each([
    "Song (Live / 2011 Remaster)",
    "Song (Live + Deluxe Edition)",
    "Song ((Deluxe Edition))",
  ])("sends mixed or nested terminal syntax to review without changing it: %s", (input) => {
    expect(normalizeMusicName(input)).toMatchObject({
      disposition: "review",
      proposed: input,
    });
  });

  it.each([
    "Live / Deluxe / Remastered",
    "Deluxe",
    "Song: Deluxe Edition",
    "Song / Deluxe Edition",
    "Song (Live at Wembley, 1986)",
    "Song (2023 Mix)",
    "Song (Single Version)",
    "Song (Edition)",
    "Song (Version)",
  ])("leaves unsupported or meaningful text untouched: %s", (input) => {
    expect(normalizeMusicName(input)).toMatchObject({
      disposition: "unchanged",
      proposed: input,
    });
  });

  it("flags unbalanced recognized qualifier syntax", () => {
    expect(normalizeMusicName("Song (Deluxe Edition")).toMatchObject({
      disposition: "review",
      proposed: "Song (Deluxe Edition",
    });
  });

  it("prevents an empty result", () => {
    expect(normalizeMusicName("(Deluxe Edition)")).toMatchObject({
      disposition: "review",
      proposed: "(Deluxe Edition)",
    });
  });

  it("preserves the retained text byte-for-byte and is idempotent", () => {
    const original = "  Beye\u0301once\u00a0  (Deluxe Edition)  ";
    const first = normalizeMusicName(original);
    expect(first.proposed).toBe("  Beye\u0301once");
    expect(normalizeMusicName(first.proposed)).toMatchObject({
      disposition: "unchanged",
      proposed: first.proposed,
    });
  });
});
