import { useVirtualizer } from "@tanstack/react-virtual";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { deletedChangeParts } from "../changeDisplay";
import { rowRangeIds, sortReviewRows, type SortColumn, type SortDirection } from "../tableInteractions";
import type { ReviewRow } from "../viewTypes";
import { Checkbox, Spinner } from "./controls";

export interface TableRow extends ReviewRow { ignored: boolean }

const ROW_HEIGHT = 20;
const HEADER_HEIGHT = 17;
const CHECK_WIDTH = 30;
type Column = "song" | "album" | "artist" | "status";
const DEFAULT_WIDTHS: Record<Column, number> = { song: 400, album: 380, artist: 295, status: 110 };
const MINIMUM_WIDTHS: Record<Column, number> = { song: 120, album: 120, artist: 80, status: 90 };
const STATUS_LABELS: Record<ReviewRow["status"], string> = { ready: "Ready", review: "Needs Review", "not-eligible": "Not Eligible" };

export function statusLabel(row: ReviewRow): string {
  return STATUS_LABELS[row.status];
}

/** Original text with the removed fragment struck through; a non-contiguous change shows old → new. */
export function ChangedText({ original, proposed }: { original: string; proposed?: string }) {
  if (!proposed || proposed === original) return <>{original || "Untitled"}</>;
  const parts = deletedChangeParts(original, proposed);
  if (parts) return <>{parts.before}<s>{parts.deleted}</s>{parts.after}</>;
  return <><s>{original}</s> → {proposed || "Untitled"}</>;
}

interface Props {
  rows: TableRow[];
  showStatus: boolean;
  checked: ReadonlySet<string>;
  highlighted: ReadonlySet<string>;
  writing: { active: ReadonlySet<string>; written: ReadonlySet<string> } | null;
  emptyMessage: string;
  /** Keeps the key-list selection colour while a menu opened from the list or toolbar is showing. */
  keepActive?: boolean;
  onHighlightedChange(ids: Set<string>): void;
  onSetChecked(ids: ReadonlySet<string>, checked: boolean): void;
  onContextMenu(ids: Set<string>, x: number, y: number, rowId: string): void;
  onOpenInfo(): void;
}

export function SongTable({ rows, showStatus, checked, highlighted, writing, emptyMessage, keepActive = false, onHighlightedChange, onSetChecked, onContextMenu, onOpenInfo }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<string | null>(null);
  const dragRef = useRef<{ anchor: string; base: Set<string> } | null>(null);
  const [widths, setWidths] = useState(DEFAULT_WIDTHS);
  const [sort, setSort] = useState<{ column: SortColumn; direction: SortDirection } | null>(null);
  const [viewportHeight, setViewportHeight] = useState(0);

  const displayed = useMemo(() => sort ? sortReviewRows(rows, sort.column, sort.direction) : rows, [rows, sort]);
  const orderedIds = useMemo(() => displayed.map((row) => row.id), [displayed]);
  const indexById = useMemo(() => new Map(orderedIds.map((id, index) => [id, index])), [orderedIds]);

  // Artist narrows when Status is shown so Song and Album keep their positions; the last column fills the window.
  const artistWidth = showStatus ? Math.max(MINIMUM_WIDTHS.artist, widths.artist - widths.status) : widths.artist;
  const columns: Column[] = showStatus ? ["song", "album", "artist", "status"] : ["song", "album", "artist"];
  const template = [`${CHECK_WIDTH}px`, `${widths.song}px`, `${widths.album}px`,
    showStatus ? `${artistWidth}px` : `minmax(${artistWidth}px, 1fr)`,
    ...(showStatus ? [`minmax(${widths.status}px, 1fr)`] : [])].join(" ");
  const minimumWidth = CHECK_WIDTH + widths.song + widths.album + artistWidth + (showStatus ? widths.status : 0);
  const gridStyle: CSSProperties = { gridTemplateColumns: template, minWidth: `max(100%, ${minimumWidth}px)` };

  const virtualizer = useVirtualizer({
    count: displayed.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 20,
    scrollMargin: HEADER_HEIGHT,
    getItemKey: (index) => displayed[index]?.id ?? index,
  });

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setViewportHeight(element.clientHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const end = () => { dragRef.current = null; };
    window.addEventListener("pointerup", end);
    return () => window.removeEventListener("pointerup", end);
  }, []);

  const select = (ids: Iterable<string>) => onHighlightedChange(new Set(ids));
  const focusIndex = (index: number) => {
    virtualizer.scrollToIndex(index, { align: "auto" });
  };
  const move = (delta: number, extend: boolean) => {
    if (!displayed.length) return;
    const lead = [...highlighted].map((id) => indexById.get(id) ?? -1).filter((index) => index >= 0);
    const current = lead.length ? (delta > 0 ? Math.max(...lead) : Math.min(...lead)) : delta > 0 ? -1 : displayed.length;
    const next = Math.max(0, Math.min(displayed.length - 1, current + delta));
    const id = orderedIds[next];
    if (extend && anchorRef.current) select(rowRangeIds(orderedIds, anchorRef.current, id));
    else { anchorRef.current = id; select([id]); }
    focusIndex(next);
  };

  const pointerDown = (event: ReactPointerEvent, row: TableRow) => {
    if (event.button !== 0) return;
    scrollRef.current?.focus({ preventScroll: true });
    const additive = event.metaKey;
    if (event.shiftKey && anchorRef.current) {
      const range = rowRangeIds(orderedIds, anchorRef.current, row.id);
      select(additive ? new Set([...highlighted, ...range]) : range);
      return;
    }
    if (additive) {
      const next = new Set(highlighted);
      if (next.has(row.id)) next.delete(row.id); else next.add(row.id);
      anchorRef.current = row.id;
      select(next);
      return;
    }
    anchorRef.current = row.id;
    dragRef.current = { anchor: row.id, base: new Set() };
    if (!(highlighted.has(row.id) && highlighted.size === 1)) select([row.id]);
  };

  const toggleCheck = (row: TableRow) => {
    const targets = highlighted.has(row.id) && highlighted.size > 1 ? highlighted : new Set([row.id]);
    onSetChecked(targets, !checked.has(row.id));
  };

  const resizeStart = (event: ReactPointerEvent<HTMLSpanElement>, column: Column) => {
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const startWidth = column === "artist" ? artistWidth : widths[column];
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    const onMove = (moveEvent: PointerEvent) => {
      const width = Math.max(MINIMUM_WIDTHS[column], Math.round(startWidth + moveEvent.clientX - startX));
      setWidths((current) => ({ ...current, [column]: column === "artist" && showStatus ? width + current.status : width }));
    };
    const onUp = () => { target.removeEventListener("pointermove", onMove); target.removeEventListener("pointerup", onUp); };
    target.addEventListener("pointermove", onMove);
    target.addEventListener("pointerup", onUp);
  };

  const headerLabel: Record<Column, string> = { song: "Song", album: "Album", artist: "Artist", status: "Status" };
  const totalHeight = Math.max(displayed.length * ROW_HEIGHT, viewportHeight - HEADER_HEIGHT);

  return (
    <div className={`table${keepActive ? " keep-active" : ""}`}>
      <div
        ref={scrollRef}
        className="table-scroll"
        role="grid"
        tabIndex={0}
        aria-label="Songs"
        aria-multiselectable="true"
        aria-rowcount={displayed.length + 1}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); move(event.key === "ArrowDown" ? 1 : -1, event.shiftKey); }
          else if (event.key === "Home" || event.key === "End") { event.preventDefault(); if (displayed.length) { const index = event.key === "Home" ? 0 : displayed.length - 1; anchorRef.current = orderedIds[index]; select([orderedIds[index]]); focusIndex(index); } }
          else if (event.metaKey && event.key.toLowerCase() === "a") { event.preventDefault(); anchorRef.current = orderedIds[0] ?? null; select(orderedIds); }
          else if (event.key === " ") {
            event.preventDefault();
            const targets = displayed.filter((row) => highlighted.has(row.id) && row.selectionEnabled && !row.ignored);
            if (targets.length) onSetChecked(new Set(targets.map((row) => row.id)), !targets.every((row) => checked.has(row.id)));
          } else if (event.key === "Escape" && highlighted.size) { event.preventDefault(); select([]); }
          else if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
            event.preventDefault();
            const first = displayed.find((row) => highlighted.has(row.id));
            const element = first ? scrollRef.current?.querySelector<HTMLElement>(`[data-row-id="${CSS.escape(first.id)}"]`) : null;
            const bounds = element?.getBoundingClientRect();
            if (first && bounds) onContextMenu(new Set(highlighted), bounds.left + 40, bounds.bottom, first.id);
          }
        }}
        onPointerMove={(event) => {
          const drag = dragRef.current;
          if (!drag || !(event.buttons & 1)) return;
          const bounds = event.currentTarget.getBoundingClientRect();
          if (event.clientY < bounds.top + HEADER_HEIGHT + 10) event.currentTarget.scrollTop -= 12;
          else if (event.clientY > bounds.bottom - 10) event.currentTarget.scrollTop += 12;
          const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-row-id]");
          if (target?.dataset.rowId) select(rowRangeIds(orderedIds, drag.anchor, target.dataset.rowId));
        }}
      >
        <div className="column-headers" role="row" style={gridStyle}>
          <span className="column-header static" role="columnheader" aria-label="Checked" />
          {columns.map((column) => (
            <button
              key={column}
              type="button"
              tabIndex={-1}
              className="column-header"
              role="columnheader"
              aria-sort={sort?.column === column ? sort.direction : "none"}
              onClick={() => {
                setSort((current) => current?.column === column ? { column, direction: current.direction === "ascending" ? "descending" : "ascending" } : { column, direction: "ascending" });
                scrollRef.current?.scrollTo({ top: 0 });
              }}
            >
              {headerLabel[column]}
              <span className="column-resize" aria-hidden="true" onClick={(event) => event.stopPropagation()} onPointerDown={(event) => resizeStart(event, column)}
                onDoubleClick={(event) => { event.stopPropagation(); setWidths((current) => ({ ...current, [column]: DEFAULT_WIDTHS[column] })); }} />
            </button>
          ))}
        </div>
        <div className="rows" role="rowgroup" style={{ height: totalHeight, minWidth: `max(100%, ${minimumWidth}px)` }}>
          {virtualizer.getVirtualItems().map((item) => {
            const row = displayed[item.index];
            const isChecked = checked.has(row.id);
            const isActive = writing?.active.has(row.persistentId) ?? false;
            const isWritten = writing?.written.has(row.persistentId) ?? false;
            const disabled = !row.selectionEnabled || row.ignored || Boolean(writing);
            return (
              <div
                key={row.id}
                className={`row${isWritten ? " written" : ""}`}
                role="row"
                data-row-id={row.id}
                aria-rowindex={item.index + 2}
                aria-selected={highlighted.has(row.id)}
                style={{ ...gridStyle, transform: `translateY(${item.start - HEADER_HEIGHT}px)` }}
                onPointerDown={(event) => pointerDown(event, row)}
                onDoubleClick={onOpenInfo}
                onContextMenu={(event) => {
                  event.preventDefault();
                  const ids = highlighted.has(row.id) ? new Set(highlighted) : new Set([row.id]);
                  if (!highlighted.has(row.id)) { anchorRef.current = row.id; select(ids); }
                  onContextMenu(ids, event.clientX, event.clientY, row.id);
                }}
              >
                <span className="check-cell" role="gridcell">
                  {isActive
                    ? <span style={{ display: "inline-block", padding: "2px 3px" }}><Spinner label="Writing" /></span>
                    : <Checkbox checked={isChecked} disabled={disabled} tabIndex={-1} ariaLabel={`Apply change to ${row.originalSong}`} onChange={() => toggleCheck(row)} />}
                </span>
                <span role="gridcell" title={row.proposedSong ? `${row.originalSong} → ${row.proposedSong}` : row.originalSong}><ChangedText original={row.originalSong} proposed={row.proposedSong} /></span>
                <span role="gridcell" title={row.proposedAlbum ? `${row.originalAlbum} → ${row.proposedAlbum}` : row.originalAlbum}><ChangedText original={row.originalAlbum} proposed={row.proposedAlbum} /></span>
                <span role="gridcell" title={row.artist}>{row.artist || "Unknown Artist"}</span>
                {showStatus && <span role="gridcell">{statusLabel(row)}</span>}
              </div>
            );
          })}
        </div>
        {displayed.length === 0 && <div className="empty-message">{emptyMessage}</div>}
      </div>
    </div>
  );
}
