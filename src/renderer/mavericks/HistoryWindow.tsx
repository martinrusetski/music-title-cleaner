import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { HistoryBatch, HistoryOperation, RestorePreviewItem } from "../../shared/history";
import { historyBatchHasIncompleteAlbumRename, historyBatchNeedsRecovery } from "../../shared/history";
import { AlertSheet, type SheetButton } from "./AlertSheet";
import { Menu, PushButton, WindowChrome } from "./controls";
import { ChangedText } from "./SongTable";

interface TrackEntry { key: string; batchId: string; persistentId: string; title?: HistoryOperation; album?: HistoryOperation; trackTitle: string; trackAlbum: string; operations: HistoryOperation[] }
type OutlineRow = { kind: "batch"; key: string; batch: HistoryBatch; songs: number } | { kind: "track"; key: string; track: TrackEntry };
type Sheet = { title: string; message: string; buttons: SheetButton[] };

const GRID: CSSProperties = { gridTemplateColumns: "290px 270px minmax(130px, 1fr)", minWidth: "max(100%, 690px)" };
const plural = (count: number, word: string) => `${count.toLocaleString()} ${word}${count === 1 ? "" : "s"}`;

function tracksOf(batch: HistoryBatch): TrackEntry[] {
  const tracks = new Map<string, TrackEntry>();
  for (const operation of batch.operations) {
    const entry = tracks.get(operation.persistentId) ?? { key: `${batch.id}:${operation.persistentId}`, batchId: batch.id, persistentId: operation.persistentId, trackTitle: operation.trackTitle, trackAlbum: operation.trackAlbum, operations: [] };
    entry.operations.push(operation);
    if (operation.field === "name") entry.title = operation; else entry.album = operation;
    tracks.set(operation.persistentId, entry);
  }
  return [...tracks.values()];
}

const LOCALE = (() => {
  const requested = new URLSearchParams(window.location.search).get("locale")?.replace("_", "-");
  try { return requested && Intl.DateTimeFormat.supportedLocalesOf(requested).length ? requested : undefined; } catch { return undefined; }
})();

function batchDate(value: string): string {
  const date = new Date(value);
  const time = new Intl.DateTimeFormat(LOCALE, { hour: "2-digit", minute: "2-digit" }).format(date);
  const today = new Date();
  const yesterday = new Date(today); yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return `Today, ${time}`;
  if (date.toDateString() === yesterday.toDateString()) return `Yesterday, ${time}`;
  const day = new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "short", ...(date.getFullYear() !== today.getFullYear() ? { year: "numeric" } : {}) }).format(date);
  return `${day}, ${time}`;
}

function batchNote(batch: HistoryBatch, history: HistoryBatch[]): string {
  if (historyBatchNeedsRecovery(batch) || historyBatchHasIncompleteAlbumRename(batch, history)) return "Needs checking";
  switch (batch.status) {
    case "restored": return "Restored";
    case "partially_restored": return "Partly restored";
    case "partial": return batch.operations.some((operation) => operation.status === "applied") ? "Partly applied" : "Not applied";
    case "failed": return "Not applied";
    case "needs_attention": return "Needs checking";
    default: return "";
  }
}

function trackResult(track: TrackEntry, preview: ReadonlyMap<string, RestorePreviewItem>): { label: string; warning: boolean } {
  const operations = track.operations;
  if (operations.some((operation) => preview.get(operation.id)?.eligibility === "changed-since-cleanup")) return { label: "Edited in Music", warning: true };
  if (operations.some((operation) => operation.status === "unknown" || operation.restoreStatus === "unknown")) return { label: "Unconfirmed", warning: true };
  if (operations.every((operation) => operation.restoreStatus === "restored")) return { label: "Restored", warning: false };
  if (!operations.some((operation) => operation.status === "applied")) return { label: "Not applied", warning: false };
  if (operations.some((operation) => operation.status !== "applied")) return { label: "Partly applied", warning: false };
  return { label: "Applied", warning: false };
}

export function HistoryWindow() {
  const [batches, setBatches] = useState<HistoryBatch[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [preview, setPreview] = useState<Map<string, RestorePreviewItem>>(new Map());
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; batch: HistoryBatch } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<string | null>(null);

  const reload = useCallback(async () => {
    const next = [...await window.musicNormalizer.listHistory()].sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    setBatches(next);
    setLoaded((wasLoaded) => {
      if (!wasLoaded && next[0]) setExpanded(new Set([next[0].id]));
      return true;
    });
  }, []);

  useEffect(() => {
    document.title = "History";
    void reload();
    const unsubscribe = window.musicNormalizer.onSnapshotUpdated(() => void reload());
    const onFocus = () => void reload();
    window.addEventListener("focus", onFocus);
    return () => { unsubscribe(); window.removeEventListener("focus", onFocus); };
  }, [reload]);

  const tracksByBatch = useMemo(() => new Map(batches.map((batch) => [batch.id, tracksOf(batch)])), [batches]);
  const rows = useMemo<OutlineRow[]>(() => batches.flatMap((batch) => {
    const tracks = tracksByBatch.get(batch.id) ?? [];
    const head: OutlineRow = { kind: "batch", key: batch.id, batch, songs: tracks.length };
    return expanded.has(batch.id) ? [head, ...tracks.map((track) => ({ kind: "track" as const, key: track.key, track }))] : [head];
  }), [batches, expanded, tracksByBatch]);
  const keys = useMemo(() => rows.map((row) => row.key), [rows]);
  const rowBatchId = (row: OutlineRow) => row.kind === "batch" ? row.batch.id : row.track.batchId;

  // Selection stays within one batch, because Restore works on one batch at a time.
  const selectedRows = rows.filter((row) => selected.has(row.key));
  const targetBatch = selectedRows.length ? batches.find((batch) => batch.id === rowBatchId(selectedRows[0])) ?? null : null;
  const targetOperations = (() => {
    if (!targetBatch) return [];
    if (selectedRows.some((row) => row.kind === "batch")) return targetBatch.operations;
    return selectedRows.flatMap((row) => row.kind === "track" ? row.track.operations : []);
  })();
  const recovering = targetBatch ? historyBatchNeedsRecovery(targetBatch) || historyBatchHasIncompleteAlbumRename(targetBatch, batches) : false;
  const restorable = targetOperations.some((operation) => operation.status === "applied" && operation.restoreStatus !== "restored");

  const choose = (key: string, event: { shiftKey: boolean; metaKey: boolean }) => {
    const row = rows.find((candidate) => candidate.key === key);
    if (!row) return;
    const batchId = rowBatchId(row);
    const sameBatch = selectedRows.every((candidate) => rowBatchId(candidate) === batchId);
    if (event.shiftKey && anchorRef.current && sameBatch) {
      const [start, end] = [keys.indexOf(anchorRef.current), keys.indexOf(key)].sort((a, b) => a - b);
      setSelected(new Set(rows.slice(start, end + 1).filter((candidate) => rowBatchId(candidate) === batchId).map((candidate) => candidate.key)));
      return;
    }
    anchorRef.current = key;
    if (event.metaKey && sameBatch) {
      setSelected((current) => { const next = new Set(current); if (next.has(key)) next.delete(key); else next.add(key); return next; });
    } else setSelected(new Set([key]));
  };

  const toggleBatch = (id: string, open?: boolean) => setExpanded((current) => {
    const next = new Set(current);
    if (open ?? !next.has(id)) next.add(id); else next.delete(id);
    return next;
  });

  const runRestore = async () => {
    if (!targetBatch || busy) return;
    const operationIds = selectedRows.some((row) => row.kind === "batch") ? undefined : targetOperations.map((operation) => operation.id);
    setBusy(true); setNote("Checking songs in Music…");
    const result = await window.musicNormalizer.previewRestore(targetBatch.id, operationIds);
    setBusy(false); setNote("");
    if (!result.ok) { setSheet({ title: "Songs could not be checked.", message: result.message, buttons: [{ label: "OK", isDefault: true, onClick: () => setSheet(null) }] }); return; }
    await reload();
    setPreview((current) => { const next = new Map(current); for (const item of result.items) next.set(item.operationId, item); return next; });
    const operationsById = new Map(targetBatch.operations.map((operation) => [operation.id, operation]));
    const readyOperations = result.items.filter((item) => item.eligibility === "ready").map((item) => item.operationId);
    const readySongs = new Set(readyOperations.map((id) => operationsById.get(id)?.persistentId)).size;
    const edited = new Set(result.items.filter((item) => item.eligibility === "changed-since-cleanup").map((item) => operationsById.get(item.operationId)?.persistentId)).size;
    const other = new Set(result.items.filter((item) => item.eligibility === "missing" || item.eligibility === "unresolved").map((item) => operationsById.get(item.operationId)?.persistentId)).size;
    const leftAlone = [
      edited ? `${plural(edited, "song")} ${edited === 1 ? "was" : "were"} edited in Music after this change and will be left alone.` : "",
      other ? `${plural(other, "song")} could not be found or checked.` : "",
    ].filter(Boolean).join(" ");
    if (!readyOperations.length) {
      setSheet({ title: "There is nothing to restore.", message: leftAlone || "These songs already have their original names.", buttons: [{ label: "OK", isDefault: true, onClick: () => setSheet(null) }] });
      return;
    }
    setSheet({
      title: `Restore ${plural(readySongs, "song")}?`,
      message: `Their previous song and album names will be put back in Music. ${leftAlone}`.trim(),
      buttons: [
        { label: "Cancel", isDefault: true, onClick: () => setSheet(null) },
        { label: "Restore", onClick: () => { setSheet(null); void restore(targetBatch.id, readyOperations, readySongs); } },
      ],
    });
  };

  const restore = async (batchId: string, operationIds: string[], songs: number) => {
    setBusy(true); setNote("Restoring songs in Music…");
    const result = await window.musicNormalizer.restore(batchId, operationIds);
    setBusy(false);
    await reload();
    if (!result.ok) {
      setNote("");
      setSheet({ title: "Nothing was restored.", message: result.issues?.map((issue) => issue.message).join(" ") || result.message, buttons: [{ label: "OK", isDefault: true, onClick: () => setSheet(null) }] });
      return;
    }
    setNote(result.snapshotWarning ?? `${plural(songs, "song")} restored.`);
  };

  const forget = (batch: HistoryBatch) => setSheet({
    title: "Forget this batch?",
    message: "It will be removed from History, and its changes can no longer be restored from this app.",
    buttons: [
      { label: "Cancel", isDefault: true, onClick: () => setSheet(null) },
      { label: "Forget", onClick: async () => {
        setSheet(null);
        const result = await window.musicNormalizer.forgetHistory(batch.id);
        if (!result.ok) setNote(result.message);
        setSelected(new Set());
        await reload();
      } },
    ],
  });

  return (
    <div className="window history-window">
      <WindowChrome title="History" titleOnly />
      <div className="table">
        <div
          ref={listRef}
          className="table-scroll"
          role="treegrid"
          aria-label="History"
          tabIndex={0}
          onKeyDown={(event) => {
            const index = keys.findIndex((key) => selected.has(key));
            const row = rows[index];
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              const next = rows[Math.max(0, Math.min(rows.length - 1, index < 0 ? 0 : index + (event.key === "ArrowDown" ? 1 : -1)))];
              if (next) choose(next.key, { shiftKey: event.shiftKey, metaKey: false });
            } else if ((event.key === "ArrowRight" || event.key === "ArrowLeft") && row) {
              event.preventDefault();
              const batchId = rowBatchId(row);
              if (event.key === "ArrowLeft" && row.kind === "track") { setSelected(new Set([batchId])); anchorRef.current = batchId; }
              else toggleBatch(batchId, event.key === "ArrowRight");
            }
          }}
        >
          <div className="column-headers" role="row" style={GRID}>
            <span className="column-header static" role="columnheader">Song</span>
            <span className="column-header static" role="columnheader">Album</span>
            <span className="column-header static" role="columnheader">Result</span>
          </div>
          <div className="rows" style={{ height: Math.max(rows.length * 20, (listRef.current?.clientHeight ?? 360) - 17), minWidth: "max(100%, 690px)" }}>
            {rows.map((row, index) => (
              <div
                key={row.key}
                className="row"
                role="row"
                aria-level={row.kind === "batch" ? 1 : 2}
                aria-expanded={row.kind === "batch" ? expanded.has(row.batch.id) : undefined}
                aria-selected={selected.has(row.key)}
                style={{ ...GRID, transform: `translateY(${index * 20}px)` }}
                onPointerDown={(event) => { if (event.button === 0 && !(event.target as HTMLElement).closest("button")) { listRef.current?.focus(); choose(row.key, event); } }}
                onDoubleClick={() => { if (row.kind === "batch") toggleBatch(row.batch.id); }}
                onContextMenu={(event) => {
                  event.preventDefault();
                  if (row.kind !== "batch") return;
                  setSelected(new Set([row.key]));
                  setMenu({ x: event.clientX, y: event.clientY, batch: row.batch });
                }}
              >
                {row.kind === "batch" ? <>
                  <span role="gridcell" style={{ paddingLeft: 6 }}>
                    <button type="button" className="disclosure-button disclosure" aria-expanded={expanded.has(row.batch.id)} aria-label={expanded.has(row.batch.id) ? "Collapse" : "Expand"}
                      onClick={(event) => { event.stopPropagation(); toggleBatch(row.batch.id); }} />
                    {batchDate(row.batch.createdAt)}
                  </span>
                  <span role="gridcell" />
                  <span role="gridcell" className="muted">{plural(row.songs, "song")}{batchNote(row.batch, batches) ? ` · ${batchNote(row.batch, batches)}` : ""}</span>
                </> : (() => {
                  const result = trackResult(row.track, preview);
                  const title = row.track.title;
                  const album = row.track.album;
                  return <>
                    <span role="gridcell" style={{ paddingLeft: 22 }} title={row.track.trackTitle}>
                      {title ? <ChangedText original={title.originalValue} proposed={title.intendedValue} /> : row.track.trackTitle}
                    </span>
                    <span role="gridcell" title={row.track.trackAlbum}>
                      {album ? <ChangedText original={album.originalValue} proposed={album.intendedValue} /> : row.track.trackAlbum}
                    </span>
                    <span role="gridcell" className={result.warning ? "muted" : undefined}>
                      {result.warning && <span className="warning-icon" aria-hidden="true" />}{result.label}
                    </span>
                  </>;
                })()}
              </div>
            ))}
          </div>
          {loaded && batches.length === 0 && <div className="empty-message">Changes you apply will appear here.</div>}
        </div>
      </div>
      <footer className="history-footer">
        <span className="note" role="status">{note || (recovering ? "This batch was interrupted. Restore… checks each song in Music first." : "")}</span>
        <PushButton disabled={busy || !targetBatch || (!restorable && !recovering)} onClick={() => void runRestore()}>Restore…</PushButton>
      </footer>
      {menu && <Menu x={menu.x} y={menu.y} label="Batch" onClose={() => setMenu(null)} returnFocus={() => listRef.current}
        entries={[
          { label: "Restore…", disabled: busy || (!restorable && !recovering), onSelect: () => void runRestore() },
          "separator",
          { label: "Forget Batch…", disabled: busy || historyBatchNeedsRecovery(menu.batch) || historyBatchHasIncompleteAlbumRename(menu.batch, batches), onSelect: () => forget(menu.batch) },
        ]} />}
      {sheet && <AlertSheet top={22} title={sheet.title} buttons={sheet.buttons} onCancel={() => setSheet(null)}><p>{sheet.message}</p></AlertSheet>}
    </div>
  );
}
