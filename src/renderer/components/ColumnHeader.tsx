import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import { resizeColumnWidth, type SortDirection } from "../tableInteractions";
import { SortIcon } from "./Icons";

export function ColumnHeader<K extends string>({
  label,
  column,
  width,
  minimum,
  defaultWidth,
  sort,
  onSort,
  onResize,
}: {
  label: string;
  column: K;
  width: number;
  minimum: number;
  defaultWidth: number;
  sort: { column: K; direction: SortDirection } | null;
  onSort(column: K): void;
  onResize(column: K, width: number): void;
}) {
  const pointerStart = useRef<{ x: number; width: number; previous: number } | null>(null);
  return (
    <span
      className="column-header"
      role="columnheader"
      aria-sort={sort?.column === column ? sort.direction : "none"}
    >
      <button
        className={`column-sort ${sort?.column === column ? "active" : ""}`}
        onClick={() => onSort(column)}
        aria-label={`Sort by ${label}`}
        aria-pressed={sort?.column === column}
      >
        <span>{label}</span>
        <SortIcon className={sort?.column === column ? sort.direction : "unsorted"} />
      </button>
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
          onResize(column, defaultWidth);
        }}
        onKeyDown={(event: KeyboardEvent<HTMLSpanElement>) => {
          if (event.key === "Escape" && pointerStart.current) {
            event.preventDefault();
            onResize(column, pointerStart.current.previous);
            pointerStart.current = null;
            return;
          }
          if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
          event.preventDefault();
          event.stopPropagation();
          const renderedWidth = event.currentTarget.parentElement?.getBoundingClientRect().width ?? width;
          onResize(column, event.key === "Home" ? minimum : event.key === "End" ? 1000 : Math.min(1000, resizeColumnWidth(renderedWidth, (event.key === "ArrowLeft" ? -1 : 1) * (event.shiftKey ? 10 : 1), minimum)));
        }}
        onPointerDown={(event: PointerEvent<HTMLSpanElement>) => {
          event.preventDefault();
          event.stopPropagation();
          event.currentTarget.focus();
          pointerStart.current = {
            x: event.clientX,
            width: event.currentTarget.parentElement?.getBoundingClientRect().width ?? width,
            previous: width,
          };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event: PointerEvent<HTMLSpanElement>) => {
          if (!pointerStart.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
          onResize(column, Math.min(1000, resizeColumnWidth(
            pointerStart.current.width,
            event.clientX - pointerStart.current.x,
            minimum,
          )));
        }}
        onPointerUp={(event: PointerEvent<HTMLSpanElement>) => {
          pointerStart.current = null;
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
          }
        }}
        onPointerCancel={() => { if (pointerStart.current) onResize(column, pointerStart.current.previous); pointerStart.current = null; }}
        onLostPointerCapture={() => { pointerStart.current = null; }}
      />
    </span>
  );
}
