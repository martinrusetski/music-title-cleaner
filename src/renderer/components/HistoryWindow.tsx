import { ColumnHeader } from "./ColumnHeader";
import type { SortDirection } from "../tableInteractions";
import { Button, WindowChrome } from "../aqua/controls";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import type {
  HistoryBatch,
  HistoryOperation,
  RestorePreviewItem,
} from "../../shared/history";
import { historyBatchHasIncompleteAlbumRename, historyBatchNeedsRecovery } from "../../shared/history";
import { useInterface } from "../aqua/appearance";
import { HistoryIcon } from "./Icons";

type HistoryFilter = "all" | "completed" | "attention" | "restored";
const HISTORY_COLUMNS = ["song", "album", "change", "result", "restore"] as const;
type HistoryColumn = typeof HISTORY_COLUMNS[number];
const HISTORY_WIDTHS: Record<HistoryColumn, number> = { song: 170, album: 170, change: 250, result: 104, restore: 145 };
const HISTORY_MINIMUMS: Record<HistoryColumn, number> = { song: 130, album: 130, change: 180, result: 90, restore: 120 };


interface TrackHistoryRow {
  persistentId: string;
  title: string;
  album: string;
  operations: HistoryOperation[];
}

function groupOperations(batch: HistoryBatch): TrackHistoryRow[] {
  const groups = new Map<string, TrackHistoryRow>();
  for (const operation of batch.operations) {
    const row = groups.get(operation.persistentId) ?? {
      persistentId: operation.persistentId,
      title: operation.trackTitle,
      album: operation.trackAlbum,
      operations: [],
    };
    row.operations.push(operation);
    groups.set(operation.persistentId, row);
  }
  return [...groups.values()];
}

function batchStatusLabel(batch: HistoryBatch): string {
  if (batch.status === "partial" && !batch.operations.some((operation) => operation.status === "applied")) return "Not applied";
  switch (batch.status) {
    case "completed": return "Completed";
    case "failed": return "Not applied";
    case "restored": return "Restored";
    case "partially_restored": return "Partially restored";
    case "partial": return "Partial";
    case "needs_attention": return "Needs attention";
    case "restoring": return "Restoring";
    case "running": return "Applying";
    case "prepared": return "Prepared";
  }
}

function resultLabel(operations: HistoryOperation[]): string {
  if (operations.some((operation) => operation.status === "unknown")) return "Unknown";
  if (!operations.some((operation) => operation.status === "applied")) return "Not applied";
  if (operations.some((operation) => operation.status === "failed" || operation.status === "skipped")) return "Partial";
  if (operations.every((operation) => operation.restoreStatus === "restored")) return "Restored";
  return "Applied";
}

function restoreLabel(items: RestorePreviewItem[]): string {
  if (items.length === 0) return "Preview required";
  if (items.every((item) => item.eligibility === "ready")) return "Ready";
  if (items.every((item) => item.eligibility === "already-restored")) return "Already restored";
  if (items.some((item) => item.eligibility === "changed-since-cleanup")) return "Changed since cleanup";
  if (items.some((item) => item.eligibility === "missing")) return "Missing";
  return "Needs attention";
}

function changeText(operation: HistoryOperation): string {
  const field = operation.field === "name" ? "Title" : "Album";
  return `${operation.approval === "manual" ? "Manually approved " : ""}${field}: ${operation.originalValue} → ${operation.intendedValue}`;
}

function matchesFilter(batch: HistoryBatch, filter: HistoryFilter): boolean {
  if (filter === "all") return true;
  if (filter === "completed") return batch.status === "completed";
  if (filter === "restored") return batch.status === "restored" || batch.status === "partially_restored";
  return ["failed", "partial", "needs_attention", "prepared", "running", "restoring"].includes(batch.status);
}

function formatBatchDate(value: string): string {
  const date = new Date(value);
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

export function HistoryWindow() {
  const { classic } = useInterface();
  const [batches, setBatches] = useState<HistoryBatch[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null);
  const [filter, setFilter] = useState<HistoryFilter>("all");
  const [preview, setPreview] = useState<Map<string, RestorePreviewItem>>(new Map());
  const [selectedOperations, setSelectedOperations] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [columnWidths, setColumnWidths] = useState(HISTORY_WIDTHS);
  const [sort, setSort] = useState<{ column: HistoryColumn; direction: SortDirection } | null>(null);

  const [error, setError] = useState("");

  const reload = async (preferredId?: string) => {
    const next = await window.musicNormalizer.listHistory();
    setBatches(next);
    setSelectedBatchId((current) => preferredId ?? (current && next.some((batch) => batch.id === current) ? current : next[0]?.id ?? null));
  };

  useEffect(() => {
    document.title = "History";
    void reload();
  }, []);
  const visibleBatches = useMemo(() => batches.filter((batch) => matchesFilter(batch, filter)), [batches, filter]);
  useEffect(() => {
    if (selectedBatchId && !visibleBatches.some((batch) => batch.id === selectedBatchId)) {
      setSelectedBatchId(visibleBatches[0]?.id ?? null);
    }
  }, [selectedBatchId, visibleBatches]);
  useEffect(() => {
    setPreview(new Map());
    setSelectedOperations(new Set());
    setError("");
  }, [selectedBatchId]);

  const batch = batches.find((item) => item.id === selectedBatchId) ?? null;
  const rows = useMemo(() => batch ? groupOperations(batch) : [], [batch]);
  const displayedRows = useMemo(() => {
    if (!sort) return rows;
    const value = (row: TrackHistoryRow) => sort.column === "song" ? row.title : sort.column === "album" ? row.album : sort.column === "change" ? row.operations.map(changeText).join(" · ") : sort.column === "result" ? resultLabel(row.operations) : restoreLabel(row.operations.map((operation) => preview.get(operation.id)).filter(Boolean) as RestorePreviewItem[]);
    return [...rows].sort((a, b) => value(a).localeCompare(value(b), undefined, { numeric: true, sensitivity: "base" }) * (sort.direction === "ascending" ? 1 : -1));
  }, [rows, sort, preview]);
  const gridStyle: CSSProperties = {
    gridTemplateColumns: `42px minmax(${columnWidths.song}px, 1fr) minmax(${columnWidths.album}px, 1fr) minmax(${columnWidths.change}px, 1.35fr) ${columnWidths.result}px ${columnWidths.restore}px`,
    minWidth: 42 + Object.values(columnWidths).reduce((sum, width) => sum + width, 0),
  };
  const titleChanges = batch?.operations.filter((operation) => operation.field === "name").length ?? 0;
  const albumChanges = batch?.operations.filter((operation) => operation.field === "album").length ?? 0;
  const appliedTitleChanges = batch?.operations.filter((operation) => operation.field === "name" && operation.status === "applied").length ?? 0;
  const appliedAlbumChanges = batch?.operations.filter((operation) => operation.field === "album" && operation.status === "applied").length ?? 0;
  const appliedTrackCount = batch ? new Set(batch.operations.filter((operation) => operation.status === "applied").map((operation) => operation.persistentId)).size : 0;
  const readyCount = [...preview.values()].filter((item) => item.eligibility === "ready").length;
  const historyRequiredForRecovery = batch ? historyBatchNeedsRecovery(batch) || historyBatchHasIncompleteAlbumRename(batch, batches) : false;

  const runPreview = async () => {
    if (!batch) return;
    setBusy(true);
    setError("");
    const result = await window.musicNormalizer.previewRestore(batch.id);
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    await reload(batch.id);
    const next = new Map(result.items.map((item) => [item.operationId, item]));
    setPreview(next);
    setSelectedOperations(new Set(result.items.filter((item) => item.eligibility === "ready").map((item) => item.operationId)));
  };

  const restoreSelected = async () => {
    if (!batch || selectedOperations.size === 0) return;
    setBusy(true);
    setError("");
    const result = await window.musicNormalizer.restore(batch.id, [...selectedOperations]);
    setBusy(false);
    if (!result.ok) {
      setError(result.issues?.map((issue) => issue.message).join(" ") || result.message);
      return;
    }
    await reload(batch.id);
    setPreview(new Map());
    setSelectedOperations(new Set());
  };

  const forget = async () => {
    if (!batch || !window.confirm("Permanently forget this history record? Its changes can no longer be restored from this app.")) return;
    const result = await window.musicNormalizer.forgetHistory(batch.id);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    await reload();
  };

  const toggleRow = (row: TrackHistoryRow, checked: boolean) => {
    const readyIds = row.operations.filter((operation) => preview.get(operation.id)?.eligibility === "ready").map((operation) => operation.id);
    setSelectedOperations((current) => {
      const next = new Set(current);
      for (const id of readyIds) checked ? next.add(id) : next.delete(id);
      return next;
    });
  };

  return <div className="history-app"><WindowChrome />
    <header className="titlebar"><div className="drag-region" /><div className="window-title">History</div></header>
    <section className={classic ? "toolbar history-toolbar" : "history-filter-area"} aria-label="History filters">
    <div className="history-filters segmented" aria-label="History filters">
      {(["all", "completed", "attention", "restored"] as const).map((value) => <Button material="segment" aria-pressed={filter === value} key={value} className={filter === value ? "active" : ""} onClick={() => setFilter(value)}>{value === "all" ? "All" : value === "completed" ? "Completed" : value === "attention" ? "Needs attention" : "Restored"}</Button>)}
    </div></section>
    {batches.length === 0 ? <main className="history-empty"><h1>No history yet</h1><p>Applied title and album changes will appear here.</p></main> : <main className="history-layout">
      <aside className="history-batches">
        {visibleBatches.map((item) => {
          const tracks = new Set(item.operations.map((operation) => operation.persistentId)).size;
          return <button key={item.id} className={item.id === selectedBatchId ? "selected" : ""} onClick={() => setSelectedBatchId(item.id)}>
            {classic && <HistoryIcon />}
            <span className="history-batch-copy"><strong>{formatBatchDate(item.createdAt)}</strong><small>{tracks} {tracks === 1 ? "song" : "songs"}</small></span>
            <span className={`history-status history-status-${item.status}`}>{batchStatusLabel(item)}</span>
            {classic && <span className="sidebar-badge" aria-label={`${tracks} songs`}>{tracks}</span>}
          </button>;
        })}
      </aside>
      {batch && <section className="history-detail">
        <header className="history-detail-header">
          <div><h1>{appliedTrackCount} of {rows.length} {rows.length === 1 ? "song" : "songs"} changed</h1><p>{appliedTitleChanges} of {titleChanges} title changes applied · {appliedAlbumChanges} of {albumChanges} album changes applied</p><span className={`history-status history-status-${batch.status}`}>{batchStatusLabel(batch)}</span></div>
          <div className="history-actions"><Button className="button" disabled={busy || historyRequiredForRecovery} title={historyRequiredForRecovery ? "Check this interrupted batch before forgetting it." : undefined} onClick={forget}>Forget Record</Button><Button className="button primary" disabled={busy || (appliedTrackCount === 0 && !historyRequiredForRecovery)} onClick={runPreview}>{busy ? "Checking…" : historyRequiredForRecovery ? "Check Recovery" : appliedTrackCount === 0 ? "Nothing to Restore" : "Preview Restore"}</Button></div>
        </header>
        {error && <div className="history-error" role="alert">{error}</div>}
        <div className="history-table-shell" role="grid" aria-label="History changes" aria-rowcount={rows.length + 1} aria-colcount={6}>
          <div className="history-grid history-table-header" role="row" style={gridStyle}><span role="columnheader" aria-label="Checked" />{HISTORY_COLUMNS.map((column) => <ColumnHeader key={column} column={column} label={column[0].toUpperCase() + column.slice(1)} width={columnWidths[column]} minimum={HISTORY_MINIMUMS[column]} defaultWidth={HISTORY_WIDTHS[column]} sort={sort} onSort={(key) => setSort((current) => ({ column: key, direction: current?.column === key && current.direction === "ascending" ? "descending" : "ascending" }))} onResize={(key, width) => setColumnWidths((current) => ({ ...current, [key]: width }))} />)}</div>
          <div className="history-table-body">
            {displayedRows.map((row, rowIndex) => {
              const items = row.operations.map((operation) => preview.get(operation.id)).filter(Boolean) as RestorePreviewItem[];
              const rowReadyIds = row.operations.filter((operation) => preview.get(operation.id)?.eligibility === "ready").map((operation) => operation.id);
              const checked = rowReadyIds.length > 0 && rowReadyIds.every((id) => selectedOperations.has(id));
              return <div className="history-grid history-row" role="row" aria-rowindex={rowIndex + 2} style={gridStyle} key={row.persistentId}>
                <span role="gridcell"><input type="checkbox" aria-label={`Select ${row.title} for restore`} disabled={rowReadyIds.length === 0 || busy} checked={checked} onChange={(event) => toggleRow(row, event.target.checked)} /></span>
                <span role="gridcell" title={row.title}>{row.title}</span>
                <span role="gridcell" title={row.album}>{row.album}</span>
                <span role="gridcell" className="history-change" title={row.operations.map(changeText).join("\n")}>{row.operations.map(changeText).join(" · ")}</span>
                <span role="gridcell" className={`history-result ${resultLabel(row.operations).toLocaleLowerCase().replaceAll(" ", "-")}`}>{resultLabel(row.operations)}</span>
                <span role="gridcell" className={`history-restore ${restoreLabel(items).toLocaleLowerCase().replaceAll(" ", "-")}`}>{restoreLabel(items)}</span>
              </div>;
            })}
          </div>
        </div>
        <footer className="history-footer"><span>{appliedTrackCount === 0 ? "No changes were applied in this batch." : "Only values that still match this app's change can be restored."}</span><div><strong>{appliedTrackCount === 0 ? "Nothing to restore" : preview.size ? `${readyCount} of ${preview.size} ready to restore` : "Run Preview Restore to check current values"}</strong><Button className="button primary" disabled={busy || selectedOperations.size === 0} onClick={restoreSelected}>Restore Selected</Button></div></footer>
      </section>}
    </main>}
  </div>;
}
