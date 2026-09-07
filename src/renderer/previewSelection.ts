import {
  evaluateSelection,
  selectReadyResults,
  toggleRowSelection,
  type ProposalRow,
} from "../domain";

export function togglePreviewSelection(
  proposals: ProposalRow[],
  selected: ReadonlySet<string>,
  rowId: string,
): Set<string> {
  const proposal = proposals.find((row) => row.id === rowId);
  if (!proposal || proposal.status === "not_eligible" || proposal.status === "unchanged") {
    return new Set(selected);
  }
  if (proposal.selectable) {
    return new Set(toggleRowSelection(proposals, selected, rowId));
  }

  const next = new Set(selected);
  if (next.has(rowId)) next.delete(rowId);
  else next.add(rowId);
  return next;
}

export function selectReadyForPreview(
  proposals: ProposalRow[],
  selected: ReadonlySet<string>,
  visibleIds: ReadonlySet<string>,
): Set<string> {
  const proposalsById = new Map(proposals.map((row) => [row.id, row]));
  const reviewSelections = [...selected].filter(
    (id) => proposalsById.get(id)?.status === "review_needed",
  );
  const readySelections = [...selected].filter((id) => proposalsById.get(id)?.selectable);
  const nextReady = new Set([
    ...readySelections,
    ...selectReadyResults(proposals, visibleIds),
  ]);
  const evaluated = evaluateSelection(proposals, nextReady, visibleIds);
  return new Set([...reviewSelections, ...evaluated.selectedRowIds]);
}

export function clearVisiblePreviewSelection(
  proposals: ProposalRow[],
  selected: ReadonlySet<string>,
  visibleIds: ReadonlySet<string>,
): Set<string> {
  const proposalsById = new Map(proposals.map((row) => [row.id, row]));
  let next = new Set(selected);
  for (const rowId of visibleIds) {
    if (!next.has(rowId)) continue;
    const proposal = proposalsById.get(rowId);
    if (proposal?.selectable) next = new Set(toggleRowSelection(proposals, next, rowId));
    else next.delete(rowId);
  }
  return next;
}
