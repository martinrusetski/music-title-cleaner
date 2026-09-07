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
