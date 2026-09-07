import { useVirtualizer } from "@tanstack/react-virtual";
import { useEffect, useRef } from "react";
import { CheckIcon, ChevronIcon, MinusIcon, WarningIcon } from "./Icons";
import type { ReviewRow } from "../viewTypes";

interface Props {
  rows: ReviewRow[];
  selected: Set<string>;
  expanded: Set<string>;
  detailMatches: Set<string>;
  onToggleSelected(id: string): void;
  onToggleExpanded(id: string): void;
}

function ChangedValue({ original, proposed }: { original: string; proposed?: string }) {
  if (!proposed || proposed === original) return <span className="cell-value" title={original}>{original || "Untitled"}</span>;
  return (
    <span className="change-value" title={`${original} → ${proposed}`}>
      <s>{original || "Untitled"}</s><span className="arrow">→</span><span>{proposed || "Untitled"}</span>
    </span>
  );
}

function Status({ row }: { row: ReviewRow }) {
  const Icon = row.status === "ready" ? CheckIcon : row.status === "review" ? WarningIcon : MinusIcon;
  return <span className={`status status-${row.status}`}><Icon />{row.statusLabel}</span>;
}

export function ReviewTable({ rows, selected, expanded, detailMatches, onToggleSelected, onToggleExpanded }: Props) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollerRef.current,
    estimateSize: (index) => expanded.has(rows[index]?.id ?? "") ? 116 : 32,
    overscan: 12,
    getItemKey: (index) => rows[index]?.id ?? index,
  });

  useEffect(() => virtualizer.measure(), [expanded, virtualizer]);

  const focusRelative = (currentIndex: number, delta: number) => {
    const next = Math.max(0, Math.min(rows.length - 1, currentIndex + delta));
    virtualizer.scrollToIndex(next, { align: "auto" });
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-row-index="${next}"]`)?.focus());
  };

  return (
    <div className="table-shell">
      <div className="table-header table-grid" role="row">
        <span aria-hidden="true" />
        <span>Track</span>
        <span>Song</span>
        <span>Album</span>
        <span>Artist</span>
        <span>Source</span>
        <span>Status</span>
      </div>
      <div className="table-scroll" ref={scrollerRef} role="table" aria-rowcount={rows.length} aria-label="Music cleanup preview">
        <div className="virtual-space" style={{ height: virtualizer.getTotalSize() }}>
          {virtualizer.getVirtualItems().map((virtualRow) => {
            const row = rows[virtualRow.index];
            const isExpanded = expanded.has(row.id);
            const isSelected = selected.has(row.id);
            return (
              <div
                className={`virtual-row ${isExpanded ? "expanded" : ""} ${isSelected ? "selected" : ""}`}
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
                  aria-selected={isSelected}
                  onDoubleClick={() => onToggleExpanded(row.id)}
                  onKeyDown={(event) => {
                    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                      event.preventDefault();
                      focusRelative(virtualRow.index, event.key === "ArrowDown" ? 1 : -1);
                    } else if (event.key === " " && row.selectionEnabled) {
                      event.preventDefault();
                      onToggleSelected(row.id);
                    } else if (event.key === "Enter") {
                      event.preventDefault();
                      onToggleExpanded(row.id);
                    }
                  }}
                >
                  <span className="selection-cell">
                    <input
                      type="checkbox"
                      aria-label={`Include ${row.originalSong} in export`}
                      checked={isSelected}
                      disabled={!row.selectionEnabled}
                      onChange={() => onToggleSelected(row.id)}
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
