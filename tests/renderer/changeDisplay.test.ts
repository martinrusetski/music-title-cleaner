import { describe, expect, it } from "vitest";
import { deletedSuffixParts } from "../../src/renderer/changeDisplay";

describe("deletedSuffixParts", () => {
  it("isolates a removed edition suffix", () => {
    expect(deletedSuffixParts("Album (Deluxe Edition)", "Album")).toEqual({
      retained: "Album",
      deleted: " (Deluxe Edition)",
    });
  });

  it("keeps stacked removed qualifiers together", () => {
    expect(
      deletedSuffixParts(
        "Álbum  (Demo) (Deluxe Edition) [Expanded Version]",
        "Álbum  (Demo)",
      ),
    ).toEqual({
      retained: "Álbum  (Demo)",
      deleted: " (Deluxe Edition) [Expanded Version]",
    });
  });

  it("rejects changes that are not deletion-only", () => {
    expect(deletedSuffixParts("Original", "Replacement")).toBeNull();
  });
});
