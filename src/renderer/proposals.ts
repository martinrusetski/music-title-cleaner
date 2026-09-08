import {
  buildProposalRows,
  serializePreviewCsv,
  type AutomaticRule,
  type CloudStatus,
  type ProposalRow,
  type TrackClass,
  type TrackSnapshot,
} from "../domain";
import type { MusicScan, MusicTrackRecord } from "../music/types";
import type { PreviewSettings, ReviewRow } from "./viewTypes";

const KNOWN_CLOUD_STATUSES = new Set<CloudStatus>([
  "subscription",
  "matched",
  "uploaded",
  "purchased",
  "prerelease",
  "unknown",
  "ineligible",
  "removed",
  "error",
  "duplicate",
  "no longer available",
  "not uploaded",
]);

// V1 only exports a preview; these classes are safe to select for that read-only action.
// A future writer must replace this with cohorts that passed controlled setter validation.
const PREVIEWABLE_CLASSES = new Set<TrackClass>([
  "subscription",
  "matched",
  "uploaded",
  "purchased",
  "local_only",
]);

function cloudStatus(record: MusicTrackRecord): CloudStatus | null {
  const normalized = record.cloudStatus?.trim().toLocaleLowerCase("en-US") ?? null;
  return normalized && KNOWN_CLOUD_STATUSES.has(normalized as CloudStatus)
    ? normalized as CloudStatus
    : null;
}

function trackClass(record: MusicTrackRecord, status: CloudStatus | null): TrackClass {
  if (status === "subscription" || status === "matched" || status === "uploaded" || status === "purchased") return status;
  if (!status && record.hasLocation && record.trackClass?.toLocaleLowerCase("en-US").includes("file")) return "local_only";
  return "unknown";
}

function sourceSummary(record: MusicTrackRecord, status: CloudStatus | null): string {
  if (status === "subscription") return "Apple Music";
  if (status) return status.replace(/(^|\s)\S/gu, (letter) => letter.toUpperCase());
  return record.hasLocation ? "Local" : "Unknown";
}

function comparisonKey(value: string | null | undefined): string {
  return (value ?? "").normalize("NFKC").trim().replace(/\s+/gu, " ").toLocaleLowerCase("en-US");
}

function albumKey(record: MusicTrackRecord): string {
  return [
    comparisonKey(record.albumArtist || record.artist),
    comparisonKey(record.album),
    record.compilation ? "compilation" : "album",
  ].join("\u0000");
}

function confidentAlbumGroups(records: readonly MusicTrackRecord[]): Set<string> {
  const groups = new Map<string, MusicTrackRecord[]>();
  for (const record of records) {
    const key = albumKey(record);
    groups.set(key, [...(groups.get(key) ?? []), record]);
  }

  const confident = new Set<string>();
  for (const [key, members] of groups) {
    if (!members[0]?.album || !(members[0].albumArtist || members[0].artist)) continue;
    const byDisc = new Map<number, Set<number>>();
    const expectedByDisc = new Map<number, number>();
    for (const member of members) {
      const disc = member.discNumber || 1;
      const tracks = byDisc.get(disc) ?? new Set<number>();
      if (member.trackNumber > 0) tracks.add(member.trackNumber);
      byDisc.set(disc, tracks);
      expectedByDisc.set(disc, Math.max(expectedByDisc.get(disc) ?? 0, member.trackCount));
    }
    const complete = [...expectedByDisc].every(([disc, expected]) => expected > 0 && byDisc.get(disc)?.size === expected);
    if (complete) confident.add(key);
  }
  return confident;
}

function toTrackSnapshots(scan: MusicScan): TrackSnapshot[] {
  const confident = confidentAlbumGroups(scan.tracks);
  return scan.tracks.flatMap((record) => {
    if (!record.persistentId) return [];
    const status = cloudStatus(record);
    const groupId = albumKey(record);
    return [{
      persistentId: record.persistentId,
      databaseId: record.databaseId ?? undefined,
      title: record.name ?? "",
      album: record.album ?? "",
      artist: record.artist ?? "",
      albumArtist: record.albumArtist ?? undefined,
      sourceSummary: sourceSummary(record, status),
      albumGroup: { id: groupId, confidence: confident.has(groupId) ? "confident" : "ambiguous" },
      discNumber: record.discNumber || undefined,
      trackNumber: record.trackNumber || undefined,
      durationSeconds: record.duration || undefined,
      releaseDate: record.releaseDate ?? undefined,
      customSortTitle: record.sortName ?? undefined,
      customSortAlbum: record.sortAlbum ?? undefined,
      cloudStatus: status,
      trackClass: trackClass(record, status),
      locationEvidence: record.hasLocation ? "local_file_exposed" : "no_local_file_exposed",
      metadataReadable: Boolean(record.name),
    } satisfies TrackSnapshot];
  });
}

function domainSettings(settings: PreviewSettings) {
  const rules = new Set<AutomaticRule>();
  if (settings.deluxe) rules.add("deluxe");
  if (settings.superDeluxe) rules.add("super_deluxe");
  if (settings.expanded) rules.add("expanded");
  if (settings.remaster) rules.add("remaster");
  if (settings.anniversary) rules.add("anniversary");
  if (settings.reissue) rules.add("reissue");
  if (settings.collectorsEdition) rules.add("collectors_edition");
  if (settings.bonusTrack) rules.add("bonus_track");
  if (settings.extendedVersion) rules.add("extended_version");
  return {
    fields: { title: settings.songNames, album: settings.albumNames },
    automaticRules: rules,
  };
}

export function createProposalRows(scan: MusicScan, settings: PreviewSettings): ProposalRow[] {
  return buildProposalRows(toTrackSnapshots(scan), {
    settings: domainSettings(settings),
    validatedCandidateClasses: PREVIEWABLE_CLASSES,
  });
}

export function toReviewRow(row: ProposalRow): ReviewRow {
  const conflictNames = row.conflicts.map((conflict) => `${conflict.originalTitle} - ${conflict.originalAlbum}`);
  return {
    id: row.id,
    persistentId: row.persistentId,
    discNumber: row.discNumber ?? 0,
    trackNumber: row.trackNumber ?? 0,
    originalSong: row.title.original,
    proposedSong: row.title.proposed !== row.title.original ? row.title.proposed : undefined,
    originalAlbum: row.album.original,
    proposedAlbum: row.album.proposed !== row.album.original ? row.album.proposed : undefined,
    artist: row.artist,
    source: row.sourceSummary,
    cloudStatus: row.cloudStatus ?? "Unresolved",
    localEvidence: row.localFileLabel,
    status: row.status === "review_needed" ? "review" : row.status === "not_eligible" ? "not-eligible" : "ready",
    statusLabel: row.status === "review_needed" ? (row.conflicts.some((conflict) => conflict.kind === "album") ? "Album conflict" : "Review needed") : row.status === "not_eligible" ? "Not eligible" : "Ready",
    reason: row.reasons.join(" "),
    actionType: row.actionTypes.join("+") || "none",
    selectionEnabled: row.status === "ready" || row.status === "review_needed",
    conflictingRecords: conflictNames.length ? conflictNames : undefined,
  };
}

export { serializePreviewCsv };
export type { ProposalRow };
