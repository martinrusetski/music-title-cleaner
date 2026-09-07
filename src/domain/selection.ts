import type {
  ProposalConflict,
  ProposalRow,
  SelectionEvaluation,
} from "./types.js";

export function selectReadyResults(
  rows: readonly ProposalRow[],
  visibleRowIds?: ReadonlySet<string>,
): ReadonlySet<string> {
  const selected = new Set<string>();
  for (const row of rows) {
    if (row.selectable && (!visibleRowIds || visibleRowIds.has(row.id))) {
      selected.add(row.id);
    }
  }
  return selected;
}

export function clearSelection(): ReadonlySet<string> {
  return new Set();
}

export function toggleRowSelection(
  rows: readonly ProposalRow[],
  selectedRowIds: ReadonlySet<string>,
  rowId: string,
): ReadonlySet<string> {
  const row = rows.find((candidate) => candidate.id === rowId);
  if (!row?.selectable) return new Set(selectedRowIds);

  const next = new Set(selectedRowIds);
  const shouldSelect = !next.has(rowId);
  const linkedIds = new Set([rowId]);

  if (row.album.status === "ready") {
    for (const candidate of rows) {
      if (
        candidate.albumGroupId === row.albumGroupId &&
        candidate.album.status === "ready" &&
        candidate.selectable
      ) {
        linkedIds.add(candidate.id);
      }
    }
  }

  for (const id of linkedIds) {
    if (shouldSelect) next.add(id);
    else next.delete(id);
  }
  return next;
}

function comparisonKey(value: string): string {
  return value.normalize("NFKC").trim().replace(/\s+/gu, " ").toLocaleLowerCase("en-US");
}

/** Rechecks title ambiguity against the effective values for a partial selection. */
export function evaluateSelection(
  rows: readonly ProposalRow[],
  selectedRowIds: ReadonlySet<string>,
  visibleRowIds?: ReadonlySet<string>,
): SelectionEvaluation {
  const selected = new Set(
    [...selectedRowIds].filter((id) => rows.some((row) => row.id === id && row.selectable)),
  );
  const albumGroups = new Map<string, ProposalRow[]>();
  for (const row of rows) {
    const members = albumGroups.get(row.albumGroupId) ?? [];
    members.push(row);
    albumGroups.set(row.albumGroupId, members);
  }

  for (const members of albumGroups.values()) {
    if (!members.some((row) => selected.has(row.id) && row.album.status === "ready")) {
      continue;
    }
    for (const row of members) {
      if (row.album.status === "ready" && row.selectable) selected.add(row.id);
    }
  }

  const destinationGroups = new Map<string, ProposalRow[]>();
  for (const row of rows) {
    // Album merges cannot be selected, so the scan's group identity remains
    // the collision boundary under every valid partial selection.
    const key = row.albumGroupId;
    const members = destinationGroups.get(key) ?? [];
    members.push(row);
    destinationGroups.set(key, members);
  }

  const conflicts: ProposalConflict[] = [];
  for (const members of destinationGroups.values()) {
    const titles = new Map<string, ProposalRow[]>();
    for (const row of members) {
      const title =
        selected.has(row.id) && row.title.status === "ready"
          ? row.title.proposed
          : row.title.original;
      const key = comparisonKey(title);
      const peers = titles.get(key) ?? [];
      peers.push(row);
      titles.set(key, peers);
    }

    for (const peers of titles.values()) {
      if (peers.length < 2) continue;
      const originals = new Set(peers.map((row) => comparisonKey(row.title.original)));
      if (originals.size < 2) continue;

      for (const row of peers.filter((candidate) => selected.has(candidate.id))) {
        for (const other of peers) {
          if (other.id === row.id) continue;
          conflicts.push({
            kind: "title",
            rowId: other.id,
            persistentId: other.persistentId,
            originalTitle: other.title.original,
            originalAlbum: other.album.original,
            artist: other.artist,
            reason: "This partial selection would create an ambiguous title in the destination album.",
          });
        }
      }
    }
  }

  const hiddenSelectedCount = visibleRowIds
    ? [...selected].filter((id) => !visibleRowIds.has(id)).length
    : 0;

  return {
    selectedRowIds: selected,
    hiddenSelectedCount,
    conflicts,
    valid: conflicts.length === 0,
  };
}
