import { classifyEligibility } from "./eligibility.js";
import { normalizeMusicName } from "./normalization.js";
import type {
  BuildProposalOptions,
  FieldProposal,
  NormalizerSettings,
  ProposalConflict,
  ProposalRow,
  TrackSnapshot,
} from "./types.js";

export const DEFAULT_NORMALIZER_SETTINGS: NormalizerSettings = {
  fields: { title: true, album: true },
  automaticRules: new Set([
    "deluxe",
    "super_deluxe",
    "expanded",
    "remaster",
    "anniversary",
    "reissue",
    "collectors_edition",
    "bonus_track",
    "extended_version",
  ]),
};

function fieldProposal(
  field: FieldProposal["field"],
  value: string,
  enabled: boolean,
  automaticRules: NormalizerSettings["automaticRules"],
): FieldProposal {
  if (!enabled) {
    return {
      field,
      original: value,
      proposed: value,
      status: "unchanged",
      actionType: "none",
      reason: `${field === "title" ? "Song" : "Album"} cleanup is disabled.`,
      removedQualifiers: [],
    };
  }

  const normalization = normalizeMusicName(value, automaticRules);
  return {
    field,
    original: value,
    proposed: normalization.proposed,
    status:
      normalization.disposition === "automatic"
        ? "ready"
        : normalization.disposition === "review"
          ? "review"
          : "unchanged",
    actionType:
      normalization.disposition === "automatic"
        ? "remove_qualifier"
        : normalization.disposition === "review"
          ? "review_qualifier"
          : "none",
    reason: normalization.reason,
    removedQualifiers: normalization.removedQualifiers,
  };
}

function normalizedComparisonKey(value: string): string {
  return value.normalize("NFKC").trim().replace(/\s+/gu, " ").toLocaleLowerCase("en-US");
}

function addConflict(
  row: ProposalRow,
  field: "title" | "album",
  other: ProposalRow,
  reason: string,
): void {
  const conflict: ProposalConflict = {
    kind: field,
    rowId: other.id,
    persistentId: other.persistentId,
    originalTitle: other.title.original,
    originalAlbum: other.album.original,
    artist: other.artist,
    reason,
  };

  if (!row.conflicts.some((item) => item.kind === field && item.rowId === other.id)) {
    row.conflicts.push(conflict);
  }
}

function blockField(row: ProposalRow, field: "title" | "album", reason: string): void {
  const proposal = row[field];
  if (proposal.status !== "ready") return;
  proposal.status = "blocked";
  proposal.reason = reason;
}

function desiredAlbum(row: ProposalRow): string {
  return row.album.status === "ready" || row.album.status === "blocked"
    ? row.album.proposed
    : row.album.original;
}

function tentativeTitle(row: ProposalRow): string {
  return row.title.status === "ready" || row.title.status === "blocked"
    ? row.title.proposed
    : row.title.original;
}

function blockDisagreeingSortFields(row: ProposalRow, track: TrackSnapshot): void {
  if (
    row.title.status === "ready" &&
    track.customSortTitle?.trim() &&
    normalizedComparisonKey(track.customSortTitle) !== normalizedComparisonKey(row.title.original) &&
    normalizedComparisonKey(track.customSortTitle) !== normalizedComparisonKey(row.title.proposed)
  ) {
    blockField(row, "title", "The custom song sort value disagrees with the proposed name.");
  }
  if (
    row.album.status === "ready" &&
    track.customSortAlbum?.trim() &&
    normalizedComparisonKey(track.customSortAlbum) !== normalizedComparisonKey(row.album.original) &&
    normalizedComparisonKey(track.customSortAlbum) !== normalizedComparisonKey(row.album.proposed)
  ) {
    blockField(row, "album", "The custom album sort value disagrees with the proposed name.");
  }
}

function albumDestinationKey(row: ProposalRow, album: string): string {
  return [
    normalizedComparisonKey(row.albumArtist),
    normalizedComparisonKey(album),
  ].join("\u0000");
}

function blockIncompleteAlbumGroups(rows: ProposalRow[]): void {
  const groups = new Map<string, ProposalRow[]>();
  for (const row of rows) {
    const members = groups.get(row.albumGroupId) ?? [];
    members.push(row);
    groups.set(row.albumGroupId, members);
  }

  for (const members of groups.values()) {
    if (!members.some((row) => row.album.status === "ready")) continue;

    const reason = members.some((row) => row.albumGroupConfidence === "ambiguous")
      ? "Album grouping is ambiguous, so the album-wide rename needs review."
      : members.some((row) => row.eligibility.state !== "eligible")
        ? "At least one album member is skipped or unavailable. The album-wide rename is blocked."
        : members.some((row) => row.album.status !== "ready") ||
            new Set(members.map((row) => normalizedComparisonKey(row.album.proposed))).size > 1
          ? "Album members do not share one complete rename. The album-wide rename is blocked."
        : null;

    if (reason) {
      for (const row of members) blockField(row, "album", reason);
    }
  }
}

function detectAlbumCollisions(rows: ProposalRow[]): void {
  const destinations = new Map<string, ProposalRow[]>();
  for (const row of rows) {
    const key = albumDestinationKey(row, desiredAlbum(row));
    const members = destinations.get(key) ?? [];
    members.push(row);
    destinations.set(key, members);
  }

  for (const members of destinations.values()) {
    const groupIds = new Set(members.map((row) => row.albumGroupId));
    if (groupIds.size < 2) continue;

    const changing = members.filter((row) => row.album.status === "ready");
    for (const row of changing) {
      const conflicts = members.filter((other) => other.albumGroupId !== row.albumGroupId);
      const reason = "The album rename would merge separate album groups with the same album artist.";
      blockField(row, "album", reason);
      for (const other of conflicts) addConflict(row, "album", other, reason);
    }
  }
}

function detectTitleCollisions(rows: ProposalRow[]): void {
  const albumDestinations = new Map<string, ProposalRow[]>();
  for (const row of rows) {
    // Automatic album merges are blocked first, so the destination group keeps
    // the scan's confident identity even when its display name changes.
    const key = row.albumGroupId;
    const members = albumDestinations.get(key) ?? [];
    members.push(row);
    albumDestinations.set(key, members);
  }

  for (const albumMembers of albumDestinations.values()) {
    const titleGroups = new Map<string, ProposalRow[]>();
    for (const row of albumMembers) {
      const key = normalizedComparisonKey(tentativeTitle(row));
      const members = titleGroups.get(key) ?? [];
      members.push(row);
      titleGroups.set(key, members);
    }

    for (const titleMembers of titleGroups.values()) {
      if (titleMembers.length < 2) continue;
      const originalTitles = new Set(
        titleMembers.map((row) => normalizedComparisonKey(row.title.original)),
      );
      if (originalTitles.size < 2) continue;

      const changing = titleMembers.filter((row) => row.title.status === "ready");
      for (const row of changing) {
        const reason = "The proposed title would become ambiguous inside its destination album.";
        blockField(row, "title", reason);
        for (const other of titleMembers) {
          if (other.id !== row.id) addConflict(row, "title", other, reason);
        }
      }
    }
  }
}

export function refreshProposalRowState(row: ProposalRow): void {
  const fields = [row.title, row.album];
  const ready = fields.filter((field) => field.status === "ready");
  const review = fields.filter(
    (field) => field.status === "review" || field.status === "blocked",
  );

  if (row.eligibility.state === "not_eligible") {
    row.status = "not_eligible";
    row.selectable = false;
  } else if (ready.length > 0 && row.eligibility.state === "eligible") {
    row.status = "ready";
    row.selectable = true;
  } else if (review.length > 0 || row.eligibility.state === "review_needed") {
    row.status = "review_needed";
    row.selectable = false;
  } else {
    row.status = "unchanged";
    row.selectable = false;
  }

  row.actionTypes = Array.from(
    new Set(fields.map((field) => field.actionType).filter((action) => action !== "none")),
  );
  row.reasons = Array.from(
    new Set([
      row.eligibility.reason,
      ...fields.filter((field) => field.status !== "unchanged").map((field) => field.reason),
    ]),
  );
}

function defaultSort(left: ProposalRow, right: ProposalRow): number {
  const rank = { ready: 0, review_needed: 1, not_eligible: 2, unchanged: 3 };
  return (
    rank[left.status] - rank[right.status] ||
    left.artist.localeCompare(right.artist, undefined, { sensitivity: "base" }) ||
    left.album.original.localeCompare(right.album.original, undefined, {
      sensitivity: "base",
    }) ||
    (left.discNumber ?? 0) - (right.discNumber ?? 0) ||
    (left.trackNumber ?? 0) - (right.trackNumber ?? 0) ||
    left.persistentId.localeCompare(right.persistentId)
  );
}

export function buildProposalRows(
  tracks: readonly TrackSnapshot[],
  options: BuildProposalOptions = {},
): ProposalRow[] {
  const settings: NormalizerSettings = {
    fields: {
      ...DEFAULT_NORMALIZER_SETTINGS.fields,
      ...options.settings?.fields,
    },
    automaticRules:
      options.settings?.automaticRules ?? DEFAULT_NORMALIZER_SETTINGS.automaticRules,
  };

  const rows = tracks.map((track): ProposalRow => {
    const eligibility = classifyEligibility(
      track,
      options.validatedCandidateClasses,
    );
    const title = fieldProposal(
      "title",
      track.title,
      settings.fields.title,
      settings.automaticRules,
    );
    const album = fieldProposal(
      "album",
      track.album,
      settings.fields.album,
      settings.automaticRules,
    );

    if (eligibility.state !== "eligible") {
      for (const field of [title, album]) {
        if (field.status === "ready") {
          field.status = eligibility.state === "not_eligible" ? "blocked" : "review";
          field.reason = eligibility.reason;
        }
      }
    }

    const row: ProposalRow = {
      id: `track:${track.persistentId}`,
      persistentId: track.persistentId,
      databaseId: track.databaseId,
      artist: track.artist,
      albumArtist: track.albumArtist || track.artist,
      sourceSummary: track.sourceSummary,
      cloudStatus: track.cloudStatus,
      locationEvidence: track.locationEvidence,
      localFileLabel: eligibility.localFileLabel,
      eligibility,
      albumGroupId: track.albumGroup.id,
      albumGroupConfidence: track.albumGroup.confidence,
      discNumber: track.discNumber,
      trackNumber: track.trackNumber,
      durationSeconds: track.durationSeconds,
      title,
      album,
      status: "unchanged",
      selectable: false,
      actionTypes: [],
      reasons: [],
      conflicts: [],
    };
    blockDisagreeingSortFields(row, track);
    refreshProposalRowState(row);
    return row;
  });

  blockIncompleteAlbumGroups(rows);
  detectAlbumCollisions(rows);
  detectTitleCollisions(rows);
  rows.forEach(refreshProposalRowState);

  return rows
    .filter(
      (row) =>
        options.includeUnchanged === true ||
        row.title.proposed !== row.title.original ||
        row.album.proposed !== row.album.original,
    )
    .sort(defaultSort);
}
