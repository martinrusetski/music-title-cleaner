import type { AutomaticRule, ProposalRow } from "../domain";
import type { ApplyRequest, MetadataChangeInput } from "../shared/history";

export interface ApplyPlan {
  request: ApplyRequest;
  readyTrackCount: number;
  titleChangeCount: number;
  albumChangeCount: number;
  deferredAlbumCount: number;
  manuallyApprovedCount: number;
}

function fieldChange(row: ProposalRow, field: "title" | "album"): MetadataChangeInput | undefined {
  const proposal = row[field];
  if (proposal.proposed === proposal.original || row.eligibility.state === "not_eligible") return undefined;
  if (proposal.status === "ready") {
    return { original: proposal.original, intended: proposal.proposed, approval: "automatic" };
  }
  return { original: proposal.original, intended: proposal.proposed, approval: "manual" };
}

export function buildApplyPlan(
  libraryId: string,
  proposals: readonly ProposalRow[],
  selectedIds: ReadonlySet<string>,
  automaticRules: ReadonlySet<AutomaticRule>,
): ApplyPlan {
  const selected = proposals.filter((row) => selectedIds.has(row.id));
  const candidates = selected.filter((row) => fieldChange(row, "title") || fieldChange(row, "album"));
  const completeAlbumGroups = new Set(
    proposals
      .filter((row) => fieldChange(row, "album"))
      .map((row) => row.albumGroupId)
      .filter((groupId) => {
        const members = proposals.filter((row) => row.albumGroupId === groupId);
        const changes = members.map((row) => fieldChange(row, "album"));
        const destinations = new Set(changes.flatMap((change) => change ? [change.intended] : []));
        return changes.every(Boolean) && destinations.size === 1 && members.every((row) => selectedIds.has(row.id));
      }),
  );
  let deferredAlbumCount = 0;
  const tracks = candidates.flatMap((row) => {
    const title = fieldChange(row, "title");
    const proposedAlbum = fieldChange(row, "album");
    const album = proposedAlbum && completeAlbumGroups.has(row.albumGroupId) ? proposedAlbum : undefined;
    if (proposedAlbum && !album) deferredAlbumCount += 1;
    if (!title && !album) return [];
    return [{
      persistentId: row.persistentId,
      databaseId: row.databaseId,
      artist: row.artist,
      albumArtist: row.albumArtist,
      albumGroupId: row.albumGroupId,
      currentTitle: row.title.original,
      currentAlbum: row.album.original,
      title,
      album,
    }];
  });
  return {
    request: { libraryId, automaticRules: [...automaticRules], tracks },
    readyTrackCount: tracks.length,
    titleChangeCount: tracks.filter((track) => track.title).length,
    albumChangeCount: tracks.filter((track) => track.album).length,
    deferredAlbumCount,
    manuallyApprovedCount: tracks.filter((track) => track.title?.approval === "manual" || track.album?.approval === "manual").length,
  };
}
