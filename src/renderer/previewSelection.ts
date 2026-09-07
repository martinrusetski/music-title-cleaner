import {
  selectReadyResults,
  type ProposalRow,
} from "../domain/index.js";

export function setPreviewSelection(
  proposals: ProposalRow[],
  selected: ReadonlySet<string>,
  rowIds: ReadonlySet<string>,
  checked: boolean,
): Set<string> {
  const proposalsById = new Map(proposals.map((row) => [row.id, row]));
  const next = new Set(selected);
  for (const rowId of rowIds) {
    const proposal = proposalsById.get(rowId);
    if (!proposal || proposal.status === "not_eligible" || proposal.status === "unchanged") {
      continue;
    }
    if (checked) next.add(rowId);
    else next.delete(rowId);
  }
  return next;
}

export function selectReadyForPreview(
  proposals: ProposalRow[],
  selected: ReadonlySet<string>,
  visibleIds: ReadonlySet<string>,
): Set<string> {
  return setPreviewSelection(
    proposals,
    selected,
    selectReadyResults(proposals, visibleIds),
    true,
  );
}

export function clearVisiblePreviewSelection(
  proposals: ProposalRow[],
  selected: ReadonlySet<string>,
  visibleIds: ReadonlySet<string>,
): Set<string> {
  return setPreviewSelection(proposals, selected, visibleIds, false);
}
