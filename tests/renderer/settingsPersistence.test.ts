import { describe, expect, it } from "vitest";
import { loadPreviewSettings, savePreviewSettings } from "../../src/renderer/settingsPersistence";
import { DEFAULT_SETTINGS } from "../../src/renderer/viewTypes";

class MemoryStorage {
  private readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}

describe("preview settings persistence", () => {
  it("restores applied settings after a fresh initialization", () => {
    const storage = new MemoryStorage();
    const changed = { ...DEFAULT_SETTINGS, songNames: false, remaster: false };

    savePreviewSettings(storage, changed);

    expect(loadPreviewSettings(storage)).toEqual(changed);
  });

  it("merges an older saved record with current defaults", () => {
    const storage = new MemoryStorage();
    storage.setItem("music-title-normalizer.preview-settings.v1", JSON.stringify({ deluxe: false }));

    expect(loadPreviewSettings(storage)).toEqual({ ...DEFAULT_SETTINGS, deluxe: false });
  });

  it("ignores malformed and wrongly typed values", () => {
    const malformed = new MemoryStorage();
    malformed.setItem("music-title-normalizer.preview-settings.v1", "{broken");
    expect(loadPreviewSettings(malformed)).toEqual(DEFAULT_SETTINGS);

    const wrongTypes = new MemoryStorage();
    wrongTypes.setItem("music-title-normalizer.preview-settings.v1", JSON.stringify({ albumNames: "no", remaster: false }));
    expect(loadPreviewSettings(wrongTypes)).toEqual({ ...DEFAULT_SETTINGS, remaster: false });
  });
});
