import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { SongInfoAction, SongInfoRow, SongInfoView } from "../../shared/api";
import { Checkbox, PushButton } from "./controls";
import { ChangedText } from "./SongTable";

const REASON_HEADINGS: Record<SongInfoRow["status"], string> = { ready: "Ready:", review: "Needs review:", "not-eligible": "Not eligible:" };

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

/** Song Info utility panel (frame 02), drawn in its own window. The main window sends what it shows and carries out its buttons. */
export function SongInfoWindow() {
  const [view, setView] = useState<SongInfoView | null>(null);
  const titleRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const footerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.title = "Song Info";
    let cancelled = false;
    const unsubscribe = window.musicNormalizer.onSongInfoView(setView);
    // An update that arrives first is newer than the stored view.
    void window.musicNormalizer.getSongInfo().then((stored) => { if (!cancelled && stored) setView((current) => current ?? stored); });
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") void window.musicNormalizer.windowControl("close"); };
    window.addEventListener("keydown", onKey);
    return () => { cancelled = true; unsubscribe(); window.removeEventListener("keydown", onKey); };
  }, []);

  // Fit the window to the content; the main process caps it at the bottom of the screen and the middle scrolls.
  const hasView = Boolean(view);
  useLayoutEffect(() => {
    const parts = [titleRef.current, contentRef.current, footerRef.current];
    if (parts.some((part) => !part)) return;
    const fit = () => void window.musicNormalizer.resizeSongInfo(parts.reduce((sum, part) => sum + part!.offsetHeight, 2)).catch(() => undefined);
    const observer = new ResizeObserver(fit);
    for (const part of parts) observer.observe(part!);
    return () => observer.disconnect();
  }, [hasView]);

  if (!view) return null;
  const act = (action: SongInfoAction) => void window.musicNormalizer.songInfoAction(action);
  const { row, count, eligibleCount, checkedCount, allIgnored, disabled } = view;
  const checkState: boolean | "mixed" = checkedCount === 0 ? false : checkedCount === eligibleCount ? true : "mixed";

  return (
    <div className="info-panel" role="dialog" aria-label="Song Info">
      <div ref={titleRef} className="utility-title">
        <button type="button" className="utility-close" aria-label="Close Song Info" onClick={() => void window.musicNormalizer.windowControl("close")} />
        <span>Song Info</span>
      </div>
      <div className="info-scroll scroll">
        <div ref={contentRef}>
          <div className="info-song">
            {row ? <>
              <h2>{row.proposedSong ?? row.originalSong}</h2>
              <p>{[row.artist || "Unknown Artist", row.proposedAlbum ?? row.originalAlbum].filter(Boolean).join(" · ")}</p>
            </> : count > 1 ? <>
              <h2>{count.toLocaleString()} Songs</h2>
              <p>{checkedCount.toLocaleString()} of {eligibleCount.toLocaleString()} eligible songs checked</p>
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
      </div>
      <div ref={footerRef} className="info-footer">
        <Checkbox small checked={checkState} disabled={disabled || eligibleCount === 0} label={count > 1 ? "Apply these changes" : "Apply this change"}
          onChange={() => act(checkState === true ? "uncheck" : "check")} />
        <span className="spacer" />
        {allIgnored
          ? <PushButton size="small" disabled={disabled} onClick={() => act("unignore")}>Stop Ignoring</PushButton>
          : <PushButton size="small" disabled={disabled || count === 0} onClick={() => act("ignore")}>{count > 1 ? "Ignore Songs" : "Ignore Song"}</PushButton>}
      </div>
    </div>
  );
}
