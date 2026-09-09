import type { SettingsStorage } from "./settingsPersistence.js";

const STORAGE_PREFIX = "music-title-normalizer.ignored-songs.v1.";

function storageKey(libraryId: string): string {
  return `${STORAGE_PREFIX}${encodeURIComponent(libraryId)}`;
}

export function loadIgnoredTrackIds(storage: SettingsStorage, libraryId: string): Set<string> {
  try {
    const saved = JSON.parse(storage.getItem(storageKey(libraryId)) ?? "null") as unknown;
    if (!Array.isArray(saved)) return new Set();
    return new Set(saved.filter((value): value is string => typeof value === "string" && value.length > 0));
  } catch {
    return new Set();
  }
}

export function saveIgnoredTrackIds(
  storage: SettingsStorage,
  libraryId: string,
  persistentIds: ReadonlySet<string>,
): boolean {
  try {
    storage.setItem(storageKey(libraryId), JSON.stringify([...persistentIds].sort()));
    return true;
  } catch {
    return false;
  }
}

export function excludeIgnoredRows<Row extends { persistentId: string }>(
  rows: readonly Row[],
  ignoredPersistentIds: ReadonlySet<string>,
): Row[] {
  return ignoredPersistentIds.size === 0
    ? [...rows]
    : rows.filter((row) => !ignoredPersistentIds.has(row.persistentId));
}
