import { describe, expect, it } from "vitest";
import { deletedChangeParts } from "../../src/renderer/changeDisplay";

describe("deletedChangeParts", () => {
  it("isolates a removed edition suffix", () => {
    expect(deletedChangeParts("Album (Deluxe Edition)", "Album")).toEqual({
      before: "Album",
      deleted: " (Deluxe Edition)",
      after: "",
    });
  });

  it("keeps stacked removed qualifiers together", () => {
    expect(
      deletedChangeParts(
        "Álbum  (Demo) (Deluxe Edition) [Expanded Version]",
        "Álbum  (Demo)",
      ),
    ).toEqual({
      before: "Álbum  (Demo)",
      deleted: " (Deluxe Edition) [Expanded Version]",
      after: "",
    });
  });

  it("isolates a removed mastering fragment inside a qualifier", () => {
    expect(deletedChangeParts(
      "Song (Extended Dance Mix, 2018 Remastered Version)",
      "Song (Extended Dance Mix)",
    )).toEqual({
      before: "Song (Extended Dance Mix",
      deleted: ", 2018 Remastered Version",
      after: ")",
    });
  });

  it("isolates a leading mastering fragment while retaining the edit", () => {
    expect(deletedChangeParts(
      "Song (2002 Remastered / Edit)",
      "Song (Edit)",
    )).toEqual({
      before: "Song (",
      deleted: "2002 Remastered / ",
      after: "Edit)",
    });
  });

  it("rejects changes that are not deletion-only", () => {
    expect(deletedChangeParts("Original", "Replacement")).toBeNull();
  });
});
