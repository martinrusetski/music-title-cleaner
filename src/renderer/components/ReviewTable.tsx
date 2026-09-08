import { useVirtualizer } from "@tanstack/react-virtual";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { deletedChangeParts } from "../changeDisplay";
import { resizeColumnWidth, rowRangeIds } from "../tableInteractions";
import { CheckIcon, ChevronIcon, MinusIcon, WarningIcon } from "./Icons";
import type { ReviewRow } from "../viewTypes";

interface Props {
  rows: ReviewRow[];
  checked: Set<string>;
  highlighted: Set<string>;
  expanded: Set<string>;
  detailMatches: Set<string>;
  onHighlightedChange(ids: Set<string>): void;
  onSetChecked(ids: ReadonlySet<string>, checked: boolean): void;
  onToggleExpanded(id: string): void;
}

type ColumnKey = "track" | "song" | "album" | "artist" | "source" | "status";
type ColumnWidths = Record<ColumnKey, number>;

const DEFAULT_COLUMN_WIDTHS: ColumnWidths = {
  track: 64,
  song: 320,
  album: 340,
  artist: 180,
  source: 122,
  status: 154,
};

const MIN_COLUMN_WIDTHS: ColumnWidths = {
  track: 52,
  song: 150,
  album: 160,
  artist: 105,
  source: 90,
  status: 120,
};

function ColumnHeader({
  label,
  column,
  width,
  onResize,
}: {
  label: string;
  column: ColumnKey;
  width: number;
  onResize(column: ColumnKey, width: number): void;
}) {
  const pointerStart = useRef<{ x: number; width: number } | null>(null);
  const minimum = MIN_COLUMN_WIDTHS[column];
  return (
    <span className="column-header">
      <span>{label}</span>
      <span
        className="column-resize-handle"
        role="separator"
        aria-label={`Resize ${label} column`}
        aria-orientation="vertical"
        aria-valuemin={minimum}
        aria-valuemax={1000}
        aria-valuenow={width}
        tabIndex={0}
        onDoubleClick={(event) => {
          event.stopPropagation();
          onResize(column, DEFAULT_COLUMN_WIDTHS[column]);
        }}
        onKeyDown={(event: KeyboardEvent<HTMLSpanElement>) => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          event.stopPropagation();
          const renderedWidth = event.currentTarget.parentElement?.getBoundingClientRect().width ?? width;
          onResize(column, resizeColumnWidth(renderedWidth, event.key === "ArrowLeft" ? -12 : 12, minimum));
        }}
        onPointerDown={(event: PointerEvent<HTMLSpanElement>) => {
          event.preventDefault();
          event.stopPropagation();
          event.currentTarget.focus();
          pointerStart.current = {
            x: event.clientX,
            width: event.currentTarget.parentElement?.getBoundingClientRect().width ?? width,
          };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event: PointerEvent<HTMLSpanElement>) => {
          if (!pointerStart.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
          onResize(column, resizeColumnWidth(
            pointerStart.current.width,
            event.clientX - pointerStart.current.x,
            minimum,
          ));
        }}
        onPointerUp={(event: PointerEvent<HTMLSpanElement>) => {
          pointerStart.current = null;
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
          }
        }}
      />
    </span>
  );
}

function ChangedValue({ original, proposed }: { original: string; proposed?: string }) {
  if (!proposed || proposed === original) return <span className="cell-value" title={original}>{original || "Untitled"}</span>;
  const deletion = deletedChangeParts(original, proposed);
  if (deletion) {
    return (
      <span className="change-value" title={`${original} → ${proposed}`}>
        <span>{deletion.before}</span><s>{deletion.deleted}</s><span>{deletion.after}</span>
      </span>
    );
  }
  return (
    <span className="change-value replacement-change" title={`${original} → ${proposed}`}>
      <s>{original || "Untitled"}</s><span className="arrow">→</span><span>{proposed || "Untitled"}</span>
    </span>
  );
}

function Status({ row }: { row: ReviewRow }) {
  const Icon = row.status === "ready" ? CheckIcon : row.status === "review" ? WarningIcon : MinusIcon;
  return <span className={`status status-${row.status}`}><Icon />{row.statusLabel}</span>;
}

export function ReviewTable({
  rows,
  checked,
  highlighted,
  expanded,
  detailMatches,
  onHighlightedChange,
  onSetChecked,
  onToggleExpanded,
}: Props) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const anchorIdRef = useRef<string | null>(null);
  const dragRef = useRef<{ anchorId: string; base: Set<string>; add: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [columnWidths, setColumnWidths] = useState(DEFAULT_COLUMN_WIDTHS);
  const orderedIds = useMemo(() => rows.map((row) => row.id), [rows]);
  const minimumTableWidth = 42 + Object.values(columnWidths).reduce((sum, width) => sum + width, 0);
  const gridStyle = {
    gridTemplateColumns: `42px ${columnWidths.track}px minmax(${columnWidths.song}px, 1.05fr) minmax(${columnWidths.album}px, 1.12fr) minmax(${columnWidths.artist}px, 0.48fr) ${columnWidths.source}px ${columnWidths.status}px`,
    minWidth: `${minimumTableWidth}px`,
  } satisfies CSSProperties;
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollerRef.current,
    estimateSize: (index) => expanded.has(rows[index]?.id ?? "") ? 116 : 32,
    overscan: 12,
    getItemKey: (index) => rows[index]?.id ?? index,
  });

  useEffect(() => virtualizer.measure(), [expanded, virtualizer]);
  useEffect(() => {
    const endDrag = () => {
      dragRef.current = null;
      setDragging(false);
    };
    window.addEventListener("pointerup", endDrag);
    window.addEventListener("pointercancel", endDrag);
    return () => {
      window.removeEventListener("pointerup", endDrag);
      window.removeEventListener("pointercancel", endDrag);
    };
  }, []);

  const updateRange = (anchorId: string, targetId: string, base: ReadonlySet<string>, add: boolean) => {
    const next = new Set(base);
    for (const id of rowRangeIds(orderedIds, anchorId, targetId)) {
      if (add) next.add(id);
      else next.delete(id);
    }
    onHighlightedChange(next);
  };

  const focusRelative = (currentIndex: number, delta: number, extend: boolean) => {
    const next = Math.max(0, Math.min(rows.length - 1, currentIndex + delta));
    const nextId = rows[next]?.id;
    if (!nextId) return;
    if (extend) {
      const anchorId = anchorIdRef.current ?? rows[currentIndex]?.id ?? nextId;
      anchorIdRef.current = anchorId;
      onHighlightedChange(new Set(rowRangeIds(orderedIds, anchorId, nextId)));
    } else {
      anchorIdRef.current = nextId;
      onHighlightedChange(new Set([nextId]));
    }
    virtualizer.scrollToIndex(next, { align: "auto" });
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-row-index="${next}"]`)?.focus());
  };

  const applyCheckState = (row: ReviewRow, desired: boolean) => {
    const targets = highlighted.has(row.id) && highlighted.size > 1
      ? highlighted
      : new Set([row.id]);
    onSetChecked(targets, desired);
  };

  return (
    <div className={`table-shell ${dragging ? "drag-selecting" : ""}`}>
      <div className="table-header table-grid" role="row" style={gridStyle}>
        <span aria-hidden="true" />
        {(Object.keys(DEFAULT_COLUMN_WIDTHS) as ColumnKey[]).map((column) => (
          <ColumnHeader
            key={column}
            label={column[0].toUpperCase() + column.slice(1)}
            column={column}
            width={columnWidths[column]}
            onResize={(key, width) => setColumnWidths((current) => ({ ...current, [key]: width }))}
          />
        ))}
      </div>
      <div
        className="table-scroll"
        ref={scrollerRef}
        role="grid"
        aria-multiselectable="true"
        aria-rowcount={rows.length}
        aria-colcount={7}
        aria-label="Music cleanup preview"
        onPointerMove={(event) => {
          if (!dragRef.current) return;
          const bounds = event.currentTarget.getBoundingClientRect();
          if (event.clientY < bounds.top + 28) event.currentTarget.scrollTop -= 18;
          else if (event.clientY > bounds.bottom - 28) event.currentTarget.scrollTop += 18;
          const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-row-id]");
          if (target?.dataset.rowId) {
            updateRange(dragRef.current.anchorId, target.dataset.rowId, dragRef.current.base, dragRef.current.add);
          }
        }}
      >
        <div className="virtual-space" style={{ height: virtualizer.getTotalSize(), minWidth: minimumTableWidth }}>
          {virtualizer.getVirtualItems().map((virtualRow) => {
            const row = rows[virtualRow.index];
            const isExpanded = expanded.has(row.id);
            const isChecked = checked.has(row.id);
            const isHighlighted = highlighted.has(row.id);
            return (
              <div
                className={`virtual-row ${isExpanded ? "expanded" : ""} ${isChecked ? "checked" : ""} ${isHighlighted ? "highlighted" : ""}`}
                data-index={virtualRow.index}
                key={row.id}
                ref={virtualizer.measureElement}
                style={{ transform: `translateY(${virtualRow.start}px)` }}
              >
                <div
                  className="table-row table-grid"
                  role="row"
                  tabIndex={0}
                  data-row-index={virtualRow.index}
                  data-row-id={row.id}
                  aria-rowindex={virtualRow.index + 1}
                  aria-selected={isHighlighted}
                  style={gridStyle}
                  onDoubleClick={() => onToggleExpanded(row.id)}
                  onPointerDown={(event) => {
                    if (event.button !== 0 || (event.target as HTMLElement).closest("button, input, [role='separator']")) return;
                    event.preventDefault();
                    event.currentTarget.focus();
                    const additive = event.metaKey || event.ctrlKey;
                    if (event.shiftKey && anchorIdRef.current) {
                      updateRange(anchorIdRef.current, row.id, additive ? highlighted : new Set(), true);
                      return;
                    }
                    anchorIdRef.current = row.id;
                    const add = !additive || !highlighted.has(row.id);
                    const base = additive ? new Set(highlighted) : new Set<string>();
                    updateRange(row.id, row.id, base, add);
                    dragRef.current = { anchorId: row.id, base, add };
                    setDragging(true);
                  }}
                  onPointerEnter={(event) => {
                    if (!dragRef.current) return;
                    updateRange(dragRef.current.anchorId, row.id, dragRef.current.base, dragRef.current.add);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                      event.preventDefault();
                      focusRelative(virtualRow.index, event.key === "ArrowDown" ? 1 : -1, event.shiftKey);
                    } else if ((event.metaKey || event.ctrlKey) && event.key.toLocaleLowerCase("en-US") === "a") {
                      event.preventDefault();
                      anchorIdRef.current = rows[0]?.id ?? null;
                      onHighlightedChange(new Set(orderedIds));
                    } else if (event.key === " ") {
                      event.preventDefault();
                      const targets = highlighted.has(row.id) && highlighted.size ? highlighted : new Set([row.id]);
                      const eligible = rows.filter((candidate) => targets.has(candidate.id) && candidate.selectionEnabled);
                      if (eligible.length) onSetChecked(targets, !eligible.every((candidate) => checked.has(candidate.id)));
                    } else if (event.key === "Enter") {
                      event.preventDefault();
                      onToggleExpanded(row.id);
                    } else if (event.key === "Escape" && highlighted.size) {
                      event.preventDefault();
                      event.stopPropagation();
                      onHighlightedChange(new Set());
                    }
                  }}
                >
                  <span className="selection-cell">
                    <input
                      type="checkbox"
                      aria-label={`Include ${row.originalSong} in export`}
                      checked={isChecked}
                      disabled={!row.selectionEnabled}
                      onPointerDown={(event) => event.stopPropagation()}
                      onChange={() => applyCheckState(row, !isChecked)}
                    />
                  </span>
                  <span className="track-number">{row.discNumber > 1 ? `${row.discNumber}-${String(row.trackNumber).padStart(2, "0")}` : row.trackNumber || "-"}</span>
                  <ChangedValue original={row.originalSong} proposed={row.proposedSong} />
                  <ChangedValue original={row.originalAlbum} proposed={row.proposedAlbum} />
                  <span className="cell-value" title={row.artist}>{row.artist || "Unknown Artist"}</span>
                  <span className="cell-value" title={row.source}>{row.source}</span>
                  <button className="status-button" onClick={() => onToggleExpanded(row.id)} aria-expanded={isExpanded}>
                    <Status row={row} /><ChevronIcon className={isExpanded ? "rotated" : ""} />
                  </button>
                </div>
                {isExpanded && (
                  <div className="row-details">
                    <div><strong>{row.reason}</strong><span>{row.localEvidence} · Cloud status: {row.cloudStatus || "Unknown"}</span></div>
                    <div><strong>Full values</strong><span>Song: {row.originalSong}{row.proposedSong ? ` → ${row.proposedSong}` : ""}<br />Album: {row.originalAlbum}{row.proposedAlbum ? ` → ${row.proposedAlbum}` : ""}</span></div>
                    {row.conflictingRecords?.length ? <div><strong>Conflicting records</strong><span>{row.conflictingRecords.join("; ")}</span></div> : null}
                    {detailMatches.has(row.id) ? <span className="detail-match">Matched in details</span> : null}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        {rows.length === 0 && <div className="no-results">No tracks match this view.</div>}
      </div>
    </div>
  );
}
