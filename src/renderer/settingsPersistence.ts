import { DEFAULT_SETTINGS, type PreviewSettings } from "./viewTypes.js";

export const PREVIEW_SETTINGS_KEY = "music-title-normalizer.preview-settings.v1";

export interface SettingsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function loadPreviewSettings(storage: SettingsStorage): PreviewSettings {
  try {
    const saved = JSON.parse(storage.getItem(PREVIEW_SETTINGS_KEY) ?? "null") as unknown;
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) return { ...DEFAULT_SETTINGS };
    const record = saved as Record<string, unknown>;
    return Object.fromEntries(Object.entries(DEFAULT_SETTINGS).map(([key, fallback]) => [
      key,
      typeof record[key] === "boolean" ? record[key] : fallback,
    ])) as unknown as PreviewSettings;
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function savePreviewSettings(storage: SettingsStorage, settings: PreviewSettings): boolean {
  try {
    storage.setItem(PREVIEW_SETTINGS_KEY, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}
