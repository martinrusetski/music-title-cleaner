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
    expect(result.removedQualifiers.flatMap((item) => item.rules)).toEqual([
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
    ["Song (Extended Version)", "Song"],
    ["Album\u00a0(2026 Deluxe Edition)", "Album"],
    ["Album (50th Anniversary Deluxe Edition)", "Album"],
    ["Song (2023 Remastered Version)", "Song"],
    ["Album (40th Anniversary Edition)", "Album"],
    ["Album (Remastered Deluxe Box Set)", "Album"],
    ["Song [2011 Remastered Version]", "Song"],
    ["Album (20th Anniversary Remaster)", "Album"],
    ["Song (2007 Digital Remaster)", "Song"],
    ["Album (40th Anniversary / Super Deluxe)", "Album"],
    ["Song (2016 Remastered Version)", "Song"],
    ["Song (1998 Digital Remaster)", "Song"],
    ["Album (30th Anniversary Reissue)", "Album"],
    ["Album (30th Anniversary Re:Masters)", "Album"],
    ["Album (Deluxe Expanded Edition)", "Album"],
    ["Song (2017 Remaster Audio; Remastered)", "Song"],
    ["Album (Anniversary Super Deluxe)", "Album"],
    ["Album (Remastered and Expanded)", "Album"],
    ["Song (1989 Digital Remaster)", "Song"],
  ])("automatically removes the complete qualifier bundle from %s", (input, expected) => {
    expect(normalizeMusicName(input)).toMatchObject({
      disposition: "automatic",
      proposed: expected,
    });
  });

  it.each([
    ["Song (Extended Dance Mix, 2018 Remastered Version)", "Song (Extended Dance Mix)"],
    ["Song (Dub / Acapella, 2018 Remastered Version)", "Song (Dub / Acapella)"],
    ["Song (Vinyl Album Edit, 2018 Remastered Version)", "Song (Vinyl Album Edit)"],
    ["Song (Non-Album Track Remastered)", "Song (Non-Album Track)"],
    ["Song (Alternate Single Mix; 2010 Remaster)", "Song (Alternate Single Mix)"],
    ["Song (Elton John Vs. PNAU / Remastered)", "Song (Elton John Vs. PNAU)"],
    ["Song (Live at Long Beach Arena, 1984 Remastered)", "Song (Live at Long Beach Arena)"],
    ["Song (Live/1975 - 2025 Remaster)", "Song (Live/1975)"],
    ["Song (Demo Version - 2022 Remaster)", "Song (Demo Version)"],
    ["Song (2002 Remastered / Edit)", "Song (Edit)"],
  ])("removes only the mastering fragment from %s", (input, expected) => {
    expect(normalizeMusicName(input)).toMatchObject({
      disposition: "automatic",
      proposed: expected,
    });
  });

  it("proposes removing a complete unrecognized mixed block but keeps it in review", () => {
    expect(normalizeMusicName("Song (XX Anniversary RemiXX)")).toMatchObject({
      disposition: "review",
      proposed: "Song",
      reason: "A supported cleanup label shares a qualifier with other text.",
    });
  });

  it.each([
    "Song (Extended Mix)",
    "Song (Extended Dance Mix)",
    "Song (Live at Long Beach Arena, 1984)",
  ])("does not broaden the new rules into meaningful text: %s", (input) => {
    expect(normalizeMusicName(input)).toMatchObject({
      disposition: "unchanged",
      proposed: input,
    });
  });

  it("offers a tentative whole-block deletion for an unsupported mixed separator", () => {
    expect(normalizeMusicName("Song (Live + Deluxe Edition)")).toMatchObject({
      disposition: "review",
      proposed: "Song",
    });
  });

  it("leaves nested terminal syntax unchanged for review", () => {
    const input = "Song ((Deluxe Edition))";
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
