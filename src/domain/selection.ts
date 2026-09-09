import type { ProposalRow } from "./types.js";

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
