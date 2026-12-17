import { useEffect, useRef, useState, type ReactNode } from "react";
import { Checkbox, PushButton } from "./controls";
import { ChangedText, type TableRow } from "./SongTable";

const REASON_HEADINGS: Record<TableRow["status"], string> = { ready: "Ready:", review: "Needs review:", "not-eligible": "Not eligible:" };

function Section({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <section className={`info-section${open ? "" : " collapsed"}`}>
      <div className="info-heading">
        <button type="button" className="disclosure-button" aria-expanded={open} aria-label={`${open ? "Hide" : "Show"} ${title.replace(":", "")}`} onClick={() => setOpen(!open)} />
        <span>{title}</span>
      </div>
      {open && <div className="info-content">{children}</div>}
    </section>
  );
}

/** Song Info utility panel (frame 02). It floats over the list and can be dragged by its title bar. */
export function SongInfoPanel({ rows, checked, disabled, onSetChecked, onIgnore, onUnignore, onClose }: {
  rows: TableRow[];
  checked: ReadonlySet<string>;
  disabled: boolean;
  onSetChecked(ids: ReadonlySet<string>, value: boolean): void;
  onIgnore(ids: ReadonlySet<string>): void;
  onUnignore(ids: ReadonlySet<string>): void;
  onClose(): void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ right: 30, top: 120 });

  useEffect(() => {
    const keepInside = () => setPosition((current) => ({
      right: Math.max(0, Math.min(current.right, window.innerWidth - 120)),
      top: Math.max(23, Math.min(current.top, window.innerHeight - 60)),
    }));
    window.addEventListener("resize", keepInside);
    return () => window.removeEventListener("resize", keepInside);
  }, []);

  const row = rows.length === 1 ? rows[0] : null;
  const eligible = rows.filter((candidate) => candidate.selectionEnabled && !candidate.ignored);
  const checkedCount = eligible.filter((candidate) => checked.has(candidate.id)).length;
  const checkState: boolean | "mixed" = checkedCount === 0 ? false : checkedCount === eligible.length ? true : "mixed";
  const ids = new Set(rows.map((candidate) => candidate.id));
  const allIgnored = rows.length > 0 && rows.every((candidate) => candidate.ignored);

  return (
    <div ref={panelRef} className="info-panel" role="dialog" aria-label="Song Info" style={{ right: position.right, top: position.top }}
      onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); onClose(); } }}>
      <div
        className="utility-title"
        onPointerDown={(event) => {
          if ((event.target as HTMLElement).closest("button")) return;
          event.preventDefault();
          const start = { x: event.clientX, y: event.clientY, ...position };
          const target = event.currentTarget;
          target.setPointerCapture(event.pointerId);
          const move = (moveEvent: PointerEvent) => setPosition({
            right: Math.max(0, Math.min(window.innerWidth - 120, start.right - (moveEvent.clientX - start.x))),
            top: Math.max(23, Math.min(window.innerHeight - 60, start.top + moveEvent.clientY - start.y)),
          });
          const up = () => { target.removeEventListener("pointermove", move); target.removeEventListener("pointerup", up); };
          target.addEventListener("pointermove", move);
          target.addEventListener("pointerup", up);
        }}
      >
        <button type="button" className="utility-close" aria-label="Close Song Info" onClick={onClose} />
        <span>Song Info</span>
      </div>
      <div className="info-scroll scroll">
        <div className="info-song">
          {row ? <>
            <h2>{row.proposedSong ?? row.originalSong}</h2>
            <p>{[row.artist || "Unknown Artist", row.proposedAlbum ?? row.originalAlbum].filter(Boolean).join(" · ")}</p>
          </> : rows.length > 1 ? <>
            <h2>{rows.length.toLocaleString()} Songs</h2>
            <p>{checkedCount.toLocaleString()} of {eligible.length.toLocaleString()} eligible songs checked</p>
          </> : <>
            <h2>No Song Selected</h2>
            <p>Select a song in the list to see its change.</p>
          </>}
        </div>
        {row && <>
          <Section title="Change:">
            <p>{row.proposedSong ? <ChangedText original={row.originalSong} proposed={row.proposedSong} /> : <><span className="muted">Song:</span> no change</>}</p>
            <p><span className="muted">Album:</span> {row.proposedAlbum ? <ChangedText original={row.originalAlbum} proposed={row.proposedAlbum} /> : "no change"}</p>
          </Section>
          <Section title={row.ignored ? "Ignored:" : REASON_HEADINGS[row.status]}>
            <p>{row.ignored ? "This song stays out of the list until you stop ignoring it." : row.reason || "The removable label matches a cleanup rule."}</p>
            {row.conflictingRecords?.length ? <p><span className="muted">Conflicts with:</span> {row.conflictingRecords.join("; ")}</p> : null}
          </Section>
          <Section title="Details:">
            <dl style={{ margin: 0 }}>
              <div className="meta-row"><dt>Track</dt><dd>{row.trackNumber ? `${row.trackNumber}${row.trackCount ? ` of ${row.trackCount}` : ""}${row.discNumber > 1 ? `, disc ${row.discNumber}` : ""}` : "Unknown"}</dd></div>
              <div className="meta-row"><dt>Source</dt><dd title={row.source}>{row.source}</dd></div>
              <div className="meta-row"><dt>Cloud</dt><dd title={row.cloudStatus}>{row.cloudStatus ? row.cloudStatus[0].toUpperCase() + row.cloudStatus.slice(1) : "Unknown"}</dd></div>
            </dl>
          </Section>
        </>}
      </div>
      <div className="info-footer">
        <Checkbox small checked={checkState} disabled={disabled || eligible.length === 0} label={rows.length > 1 ? "Apply these changes" : "Apply this change"}
          onChange={() => onSetChecked(new Set(eligible.map((candidate) => candidate.id)), checkState !== true)} />
        <span className="spacer" />
        {allIgnored
          ? <PushButton size="small" disabled={disabled} onClick={() => onUnignore(ids)}>Stop Ignoring</PushButton>
          : <PushButton size="small" disabled={disabled || rows.length === 0} onClick={() => onIgnore(ids)}>{rows.length > 1 ? "Ignore Songs" : "Ignore Song"}</PushButton>}
      </div>
    </div>
  );
}
