import { describe, expect, it } from "vitest";
import { readAppearance } from "../../src/renderer/mavericks/theme";

describe("appearance preference", () => {
  it("follows the system by default", () => {
    expect(readAppearance({ getItem: () => null })).toBe("system");
  });
  it("keeps an explicit appearance, including saves from the old two-style interface", () => {
    expect(readAppearance({ getItem: () => '{"appearance":"dark"}' })).toBe("dark");
    expect(readAppearance({ getItem: () => '{"style":"original","appearance":"light"}' })).toBe("light");
  });
  it("recovers from malformed, unknown and inaccessible values", () => {
    for (const value of ["{broken", "null", '{"appearance":"sepia"}']) expect(readAppearance({ getItem: () => value })).toBe("system");
    expect(readAppearance({ getItem: () => { throw new Error("Unavailable"); } })).toBe("system");
  });
});
