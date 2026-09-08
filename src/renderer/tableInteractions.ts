export type SortColumn = "track" | "song" | "album" | "artist" | "source" | "status";
export type SortDirection = "ascending" | "descending";

interface SortableReviewRow {
  discNumber: number;
  trackNumber: number;
  originalSong: string;
  originalAlbum: string;
  artist: string;
  source: string;
  statusLabel: string;
}

export function rowRangeIds(
  orderedIds: readonly string[],
  anchorId: string,
  targetId: string,
): string[] {
  const targetIndex = orderedIds.indexOf(targetId);
  if (targetIndex < 0) return [];
  const anchorIndex = orderedIds.indexOf(anchorId);
  if (anchorIndex < 0) return [targetId];
  const start = Math.min(anchorIndex, targetIndex);
  const end = Math.max(anchorIndex, targetIndex);
  return orderedIds.slice(start, end + 1);
}

export function resizeColumnWidth(
  initialWidth: number,
  pointerDelta: number,
  minimumWidth: number,
): number {
  return Math.max(minimumWidth, Math.round(initialWidth + pointerDelta));
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
function compareRows(left: SortableReviewRow, right: SortableReviewRow, column: SortColumn): number {
  switch (column) {
    case "track":
      return left.discNumber - right.discNumber || left.trackNumber - right.trackNumber;
    case "song":
      return collator.compare(left.originalSong, right.originalSong);
    case "album":
      return collator.compare(left.originalAlbum, right.originalAlbum);
    case "artist":
      return collator.compare(left.artist, right.artist);
    case "source":
      return collator.compare(left.source, right.source);
    case "status":
      return collator.compare(left.statusLabel, right.statusLabel);
  }
}

export function sortReviewRows<Row extends SortableReviewRow>(
  rows: readonly Row[],
  column: SortColumn,
  direction: SortDirection,
): Row[] {
  const multiplier = direction === "ascending" ? 1 : -1;
  return rows
    .map((row, index) => ({ row, index }))
    .sort((left, right) => multiplier * compareRows(left.row, right.row, column) || left.index - right.index)
    .map(({ row }) => row);
}

export function contextSelectionIds(
  rowId: string,
  highlighted: ReadonlySet<string>,
): Set<string> {
  return highlighted.has(rowId) && highlighted.size > 1
    ? new Set(highlighted)
    : new Set([rowId]);
}
