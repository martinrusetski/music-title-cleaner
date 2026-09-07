import { describe, expect, it } from "vitest";
import { resizeColumnWidth, rowRangeIds } from "../../src/renderer/tableInteractions";

describe("rowRangeIds", () => {
  const rows = ["a", "b", "c", "d"];

  it("returns an inclusive range in display order", () => {
    expect(rowRangeIds(rows, "b", "d")).toEqual(["b", "c", "d"]);
    expect(rowRangeIds(rows, "d", "b")).toEqual(["b", "c", "d"]);
  });

  it("falls back to the target when the anchor is no longer visible", () => {
    expect(rowRangeIds(rows, "missing", "c")).toEqual(["c"]);
  });
});

describe("resizeColumnWidth", () => {
  it("applies pointer movement without crossing the column minimum", () => {
    expect(resizeColumnWidth(280, 40, 120)).toBe(320);
    expect(resizeColumnWidth(280, -400, 120)).toBe(120);
  });
});
