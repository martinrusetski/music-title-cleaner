import type {
  ApplyRequest,
  ApplyTrackInput,
  PreflightIssue,
  SafetyScan,
  SafetyTrackRecord,
} from "../shared/history.js";
import { normalizeMusicName } from "../domain/normalization.js";
import { DEFAULT_NORMALIZER_SETTINGS } from "../domain/proposals.js";

function key(value: string): string {
  return value.normalize("NFKC").trim().replace(/\s+/gu, " ").toLocaleLowerCase("en-US");
}

function albumArtist(track: Pick<SafetyTrackRecord, "artist" | "albumArtist">): string {
  return track.albumArtist.trim() || track.artist.trim();
}

function albumKey(track: Pick<SafetyTrackRecord, "artist" | "albumArtist" | "album">): string {
  return `${key(albumArtist(track))}\u0000${key(track.album)}`;
}

function addIssue(
  issues: PreflightIssue[],
  code: PreflightIssue["code"],
  message: string,
  persistentIds: string[],
): void {
  const ids = [...new Set(persistentIds)].sort();
  if (!issues.some((issue) => issue.code === code && issue.message === message && issue.persistentIds.join("\0") === ids.join("\0"))) {
    issues.push({ code, message, persistentIds: ids });
  }
}

function requestIsValid(request: ApplyRequest): boolean {
  if (!request.libraryId.trim() || request.tracks.length === 0) return false;
  const ids = new Set<string>();
  for (const track of request.tracks) {
    if (!track.persistentId.trim() || ids.has(track.persistentId) || !track.currentTitle.trim()) return false;
    ids.add(track.persistentId);
    const changes = [track.title, track.album].filter(Boolean);
    if (changes.length === 0) return false;
    if (changes.some((change) => !change?.original.trim() || !change.intended.trim() || change.original === change.intended)) return false;
  }
  return true;
}

function requestedById(request: ApplyRequest): Map<string, ApplyTrackInput> {
  return new Map(request.tracks.map((track) => [track.persistentId, track]));
}

/**
 * Revalidates the renderer's proposal against a fresh, compact Music scan.
 * This is the final same-name and album-integrity gate before journaling.
 */
export function preflightApply(
  request: ApplyRequest,
  current: SafetyScan,
  options: {
    validateNormalizationApproval?: boolean;
    allowedAlbumDestinationIdsByGroup?: ReadonlyMap<string, ReadonlySet<string>>;
  } = {},
): PreflightIssue[] {
  const issues: PreflightIssue[] = [];
  if (!requestIsValid(request)) {
    addIssue(issues, "invalid-request", "The selected changes are incomplete or invalid.", []);
    return issues;
  }
  if (request.libraryId !== current.libraryId) {
    addIssue(issues, "library-changed", "Music is showing a different library than the reviewed scan.", []);
    return issues;
  }

  const requestMap = requestedById(request);
  const currentMap = new Map(current.tracks.map((track) => [track.persistentId, track]));
  for (const requested of request.tracks) {
    const actual = currentMap.get(requested.persistentId);
    if (!actual) {
      addIssue(issues, "track-missing", "A selected song can no longer be found in Music.", [requested.persistentId]);
      continue;
    }
    if (requested.title && actual.name !== requested.title.original) {
      addIssue(issues, "value-changed", `"${requested.title.original}" changed in Music after the scan.`, [requested.persistentId]);
    }
    if (requested.album && actual.album !== requested.album.original) {
      addIssue(issues, "value-changed", `The album for "${actual.name}" changed in Music after the scan.`, [requested.persistentId]);
    }
    if (options.validateNormalizationApproval) {
      for (const change of [requested.title, requested.album].filter(Boolean)) {
        const normalized = normalizeMusicName(change!.original, DEFAULT_NORMALIZER_SETTINGS.automaticRules);
        const validDisposition = change!.approval === "manual"
          ? normalized.disposition === "review" || normalized.disposition === "automatic"
          : normalized.disposition === "automatic";
        if (!validDisposition || normalized.proposed !== change!.intended) {
          addIssue(issues, "invalid-request", "A requested value does not match an approved cleanup proposal.", [requested.persistentId]);
        }
      }
    }
  }

  const sourceAlbums = new Map<string, SafetyTrackRecord[]>();
  for (const track of current.tracks) {
    const source = albumKey(track);
    sourceAlbums.set(source, [...(sourceAlbums.get(source) ?? []), track]);
  }

  for (const requested of request.tracks.filter((track) => track.album)) {
    const actual = currentMap.get(requested.persistentId);
    if (!actual) continue;
    const sourceKey = albumKey(actual);
    const sourceMembers = sourceAlbums.get(sourceKey) ?? [];
    const intended = requested.album!.intended;
    const missingMembers = sourceMembers.filter((member) => {
      const memberRequest = requestMap.get(member.persistentId);
      return !memberRequest?.album || key(memberRequest.album.intended) !== key(intended);
    });
    if (missingMembers.length > 0) {
      addIssue(
        issues,
        "incomplete-album",
        `Changing the album "${actual.album}" requires every song in that album to be included.`,
        [requested.persistentId, ...missingMembers.map((member) => member.persistentId)],
      );
    }

    const destinationKey = `${key(albumArtist(actual))}\u0000${key(intended)}`;
    const allowedDestinationIds = options.allowedAlbumDestinationIdsByGroup?.get(requested.albumGroupId);
    const outsideDestination = current.tracks.filter(
      (track) => albumKey(track) === destinationKey && albumKey(track) !== sourceKey && !allowedDestinationIds?.has(track.persistentId),
    );
    if (outsideDestination.length > 0) {
      addIssue(
        issues,
        "album-collision",
        `The album name "${intended}" already belongs to another album by the same album artist.`,
        [requested.persistentId, ...outsideDestination.map((track) => track.persistentId)],
      );
    }
  }

  const effective = current.tracks.map((track) => {
    const change = requestMap.get(track.persistentId);
    return {
      ...track,
      name: change?.title?.intended ?? track.name,
      album: change?.album?.intended ?? track.album,
    };
  });
  const destinations = new Map<string, SafetyTrackRecord[]>();
  for (const track of effective) {
    const destination = `${albumKey(track)}\u0000${key(track.name)}`;
    destinations.set(destination, [...(destinations.get(destination) ?? []), track]);
  }
  const originalMap = new Map(current.tracks.map((track) => [track.persistentId, track]));
  for (const peers of destinations.values()) {
    if (peers.length < 2) continue;
    for (let leftIndex = 0; leftIndex < peers.length; leftIndex += 1) {
      for (let rightIndex = leftIndex + 1; rightIndex < peers.length; rightIndex += 1) {
        const left = peers[leftIndex];
        const right = peers[rightIndex];
        const leftOriginal = originalMap.get(left.persistentId)!;
        const rightOriginal = originalMap.get(right.persistentId)!;
        const alreadySame = albumKey(leftOriginal) === albumKey(rightOriginal) && key(leftOriginal.name) === key(rightOriginal.name);
        if (alreadySame) continue;
        if (!requestMap.has(left.persistentId) && !requestMap.has(right.persistentId)) continue;
        addIssue(
          issues,
          "title-collision",
          `The changes would leave two songs named "${left.name}" in the same album.`,
          [left.persistentId, right.persistentId],
        );
      }
    }
  }

  return issues;
}

export function applyRequestFromRestore(
  batch: { libraryId: string },
  operations: Array<{
    persistentId: string;
    databaseId?: string;
    artist: string;
    albumArtist: string;
    albumGroupId: string;
    trackTitle: string;
    trackAlbum: string;
    field: "name" | "album";
    originalValue: string;
    intendedValue: string;
  }>,
): ApplyRequest {
  const tracks = new Map<string, ApplyTrackInput>();
  for (const operation of operations) {
    const track = tracks.get(operation.persistentId) ?? {
      persistentId: operation.persistentId,
      databaseId: operation.databaseId,
      artist: operation.artist,
      albumArtist: operation.albumArtist,
      albumGroupId: operation.albumGroupId,
      currentTitle: operation.field === "name" ? operation.intendedValue : operation.trackTitle,
      currentAlbum: operation.field === "album" ? operation.intendedValue : operation.trackAlbum,
    };
    if (operation.field === "name") track.currentTitle = operation.intendedValue;
    if (operation.field === "album") track.currentAlbum = operation.intendedValue;
    const change = { original: operation.intendedValue, intended: operation.originalValue };
    if (operation.field === "name") track.title = change;
    else track.album = change;
    tracks.set(operation.persistentId, track);
  }
  return { libraryId: batch.libraryId, tracks: [...tracks.values()] };
}
