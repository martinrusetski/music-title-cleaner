import { describe, expect, it } from "vitest";
import { readInterfacePreferences } from "../../src/renderer/aqua/appearance";

describe("interface preferences", () => {
  it("defaults to Classic Aqua and follows the system without replacing cleanup preferences", () => {
    expect(readInterfacePreferences({ getItem: () => null })).toEqual({ style: "classic", appearance: "system" });
  });
  it("preserves the original UI and explicit dark appearance across initialization", () => {
    expect(readInterfacePreferences({ getItem: () => '{"style":"original","appearance":"dark"}' })).toEqual({ style: "original", appearance: "dark" });
  });
  it("recovers safely from malformed, unknown, and inaccessible preferences", () => {
    for (const value of ["{broken", "null", '{"style":false,"appearance":"sepia"}']) {
      expect(readInterfacePreferences({ getItem: () => value })).toEqual({ style: "classic", appearance: "system" });
    }
    expect(readInterfacePreferences({ getItem: () => { throw new Error("Unavailable"); } })).toEqual({ style: "classic", appearance: "system" });
  });
});
