import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import type { MusicScan, ScanProgress } from "../music/types";
import { serializePreviewCsv, toReviewRow, type ProposalRow } from "./proposals";
import { clearVisiblePreviewSelection, selectReadyForPreview, setPreviewSelection } from "./previewSelection";
import { ExportIcon, RefreshIcon, SearchIcon, SettingsIcon } from "./components/Icons";
import { ReviewTable } from "./components/ReviewTable";
import { SettingsSheet } from "./components/SettingsSheet";
import { DEFAULT_SETTINGS, type PreviewSettings, type ReviewRow } from "./viewTypes";

type AppState = "idle" | "needs-music" | "scanning" | "ready" | "failed";
type Filter = "all" | "ready" | "review" | "not-eligible";

const STAGE_LABELS: Record<ScanProgress["stage"], string> = {
  connecting: "Connecting to Music",
  reading: "Reading songs",
  checking: "Checking albums",
  preparing: "Preparing changes",
};

function FilterButton({ label, count, active, onClick }: { label: string; count: number; active: boolean; onClick(): void }) {
  return <button className={active ? "active" : ""} aria-pressed={active} onClick={onClick}>{label}<span>{count}</span></button>;
}

function EmptyState({ state, error, onScan, onOpenMusic }: { state: AppState; error: string; onScan(): void; onOpenMusic(): void }) {
  const failed = state === "failed";
  const needsMusic = state === "needs-music";
  return (
    <main className="empty-state">
      <div className="app-mark" aria-hidden="true"><span>♪</span></div>
      <h1>{failed ? "This scan is incomplete" : needsMusic ? "Open Music to continue" : "Clean up edition labels"}</h1>
      <p>{failed ? "Your library was not changed. The complete library must be read before a preview can be prepared." : needsMusic ? "Music Title Normalizer needs Music open so it can read your library. It will not start Music without your action." : "Find removable edition labels in song and album names. Scanning is local and nothing changes without your approval."}</p>
      {error && <div className="error-message" role="alert">{error}</div>}
      <div className="empty-actions">
        {needsMusic && <button className="button" onClick={onOpenMusic}>Open Music</button>}
        <button className="button primary" onClick={onScan}>{failed ? "Scan Again" : "Scan Library"}</button>
      </div>
    </main>
  );
}

export default function App() {
  const [state, setState] = useState<AppState>("idle");
  const [scan, setScan] = useState<MusicScan | null>(null);
  const [proposals, setProposals] = useState<ProposalRow[]>([]);
  const [settings, setSettings] = useState<PreviewSettings>(DEFAULT_SETTINGS);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [progress, setProgress] = useState<ScanProgress>({ stage: "connecting", completed: 0, total: 0 });
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [highlighted, setHighlighted] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [showSelectedOnly, setShowSelectedOnly] = useState(false);
  const [notice, setNotice] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const deferredSearch = useDeferredValue(search.trim().toLocaleLowerCase("en-US"));

  useEffect(() => window.musicNormalizer.onScanProgress(setProgress), []);
  useEffect(() => {
    if (!scan) return;
    const worker = new Worker(new URL("./proposalWorker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (event: MessageEvent<{ ok: true; proposals: ProposalRow[] } | { ok: false; message: string }>) => {
      if (event.data.ok) {
        setProposals(event.data.proposals);
        setState("ready");
      } else {
        setError(event.data.message);
        setState("failed");
      }
      worker.terminate();
    };
    worker.onerror = () => {
      setError("The preview could not be prepared.");
      setState("failed");
      worker.terminate();
    };
    worker.postMessage({ scan, settings });
    return () => worker.terminate();
  }, [scan, settings]);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey && event.key.toLocaleLowerCase("en-US") === "f") {
        event.preventDefault();
        searchRef.current?.focus();
      } else if (event.key === "Escape") {
        if (settingsOpen) setSettingsOpen(false);
        else if (highlighted.size) setHighlighted(new Set());
        else if (expanded.size) setExpanded(new Set());
        else if (search) setSearch("");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [expanded.size, highlighted.size, search, settingsOpen]);

  const reviewRows = useMemo(() => proposals.map(toReviewRow), [proposals]);
  const counts = useMemo(() => ({
    all: reviewRows.length,
    ready: reviewRows.filter((row) => row.status === "ready").length,
    review: reviewRows.filter((row) => row.status === "review").length,
    "not-eligible": reviewRows.filter((row) => row.status === "not-eligible").length,
  }), [reviewRows]);

  const searched = useMemo(() => {
    const detailMatches = new Set<string>();
    const rows = reviewRows.filter((row) => {
      if (showSelectedOnly && !selected.has(row.id)) return false;
      if (filter !== "all" && row.status !== filter) return false;
      if (!deferredSearch) return true;
      const visibleText = [row.originalSong, row.proposedSong, row.originalAlbum, row.proposedAlbum, row.artist, row.source, row.statusLabel].join(" ").toLocaleLowerCase("en-US");
      if (visibleText.includes(deferredSearch)) return true;
      const detailText = [row.reason, row.cloudStatus, row.localEvidence, ...(row.conflictingRecords ?? [])].join(" ").toLocaleLowerCase("en-US");
      if (detailText.includes(deferredSearch)) {
        detailMatches.add(row.id);
        return true;
      }
      return false;
    });
    return { rows, detailMatches };
  }, [deferredSearch, filter, reviewRows, selected, showSelectedOnly]);

  useEffect(() => {
    const visibleIds = new Set(searched.rows.map((row) => row.id));
    setHighlighted((current) => {
      const next = new Set([...current].filter((id) => visibleIds.has(id)));
      return next.size === current.size ? current : next;
    });
  }, [searched.rows]);

  const hiddenSelected = [...selected].filter((id) => !searched.rows.some((row) => row.id === id)).length;

  const startScan = async () => {
    setError("");
    setNotice("");
    if (!(await window.musicNormalizer.isMusicRunning())) {
      setState("needs-music");
      return;
    }
    setState("scanning");
    setScan(null);
    setProposals([]);
    setSelected(new Set());
    setHighlighted(new Set());
    setShowSelectedOnly(false);
    setExpanded(new Set());
    setProgress({ stage: "connecting", completed: 0, total: 0 });
    const result = await window.musicNormalizer.scan();
    if (!result.ok) {
      setError(result.message);
      setState(result.code === "music-not-running" ? "needs-music" : "failed");
      return;
    }
    setProgress({ stage: "preparing", completed: result.scan.tracks.length, total: result.scan.tracks.length });
    setScan(result.scan);
  };

  const openMusic = async () => {
    try {
      await window.musicNormalizer.openMusic();
      setNotice("Music is opening. Start the scan when your library is ready.");
    } catch {
      setError("Music could not be opened. Open it manually, then scan again.");
    }
  };

  const toggleExpanded = (id: string) => setExpanded((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const selectReady = () => setSelected((current) => {
    const visibleIds = new Set(searched.rows.map((row) => row.id));
    return selectReadyForPreview(proposals, current, visibleIds);
  });

  const clearVisibleSelection = () => setSelected((current) => {
    const visibleIds = new Set(searched.rows.map((row) => row.id));
    return clearVisiblePreviewSelection(proposals, current, visibleIds);
  });

  const setChecked = (ids: ReadonlySet<string>, checked: boolean) => {
    setSelected((current) => setPreviewSelection(proposals, current, ids, checked));
  };

  const exportPreview = async () => {
    const visibleIds = new Set(searched.rows.map((row) => row.id));
    const selectedRows = selected.size ? proposals.filter((row) => selected.has(row.id)) : proposals.filter((row) => visibleIds.has(row.id));
    const result = await window.musicNormalizer.exportPreview(serializePreviewCsv(selectedRows));
    if (result.ok) setNotice(`Preview exported to ${result.filePath}`);
    else if (!result.canceled) setError(result.message ?? "The preview could not be exported.");
  };

  const updateSettings = (next: PreviewSettings) => {
    if (scan) {
      setState("scanning");
      setProgress({ stage: "preparing", completed: scan.tracks.length, total: scan.tracks.length });
    }
    setSettings(next);
    setSelected(new Set());
    setHighlighted(new Set());
    setShowSelectedOnly(false);
    setExpanded(new Set());
    setSettingsOpen(false);
    setNotice("Preview updated. Selection was cleared for a fresh review.");
  };

  return (
    <div className="app">
      <header className="titlebar">
        <div className="drag-region" />
        <div className="window-title">Music Title Normalizer</div>
        <div className="title-actions">
          <button className="icon-button" aria-label="Settings" title="Settings" onClick={() => setSettingsOpen(true)}><SettingsIcon /></button>
          <button className="button scan-button" disabled={state === "scanning"} onClick={startScan}><RefreshIcon />{scan ? "Scan Again" : "Scan Library"}</button>
        </div>
      </header>

      {state === "scanning" ? (
        <main className="scan-state">
          <div className="spinner" aria-hidden="true" />
          <h1>{STAGE_LABELS[progress.stage]}</h1>
          <p>{progress.total ? `${progress.completed.toLocaleString()} of ${progress.total.toLocaleString()} songs` : "Checking access to your library…"}</p>
          <progress max={progress.total || 1} value={progress.completed} />
          <small>Music Title Normalizer is only reading. Nothing is being changed.</small>
        </main>
      ) : state !== "ready" ? (
        <><EmptyState state={state} error={error} onScan={startScan} onOpenMusic={openMusic} />{notice && <div className="toast" role="status">{notice}</div>}</>
      ) : (
        <main className="review-screen">
          <section className="toolbar" aria-label="Preview filters">
            <div className="segmented">
              <FilterButton label="All" count={counts.all} active={filter === "all"} onClick={() => setFilter("all")} />
              <FilterButton label="Ready" count={counts.ready} active={filter === "ready"} onClick={() => setFilter("ready")} />
              <FilterButton label="Review needed" count={counts.review} active={filter === "review"} onClick={() => setFilter("review")} />
              <FilterButton label="Not eligible" count={counts["not-eligible"]} active={filter === "not-eligible"} onClick={() => setFilter("not-eligible")} />
            </div>
            <div className="selection-actions">
              <button onClick={selectReady}>Check Ready</button>
              <button onClick={clearVisibleSelection}>Uncheck Visible</button>
              <span className="selection-divider" aria-hidden="true" />
              <span className="highlight-count">{highlighted.size.toLocaleString()} selected</span>
              <button disabled={!highlighted.size} onClick={() => setChecked(highlighted, true)}>Check Selected</button>
              <button disabled={!highlighted.size} onClick={() => setChecked(highlighted, false)}>Uncheck Selected</button>
            </div>
            <label className="search"><SearchIcon /><input ref={searchRef} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search library" aria-label="Search changes" /></label>
          </section>

          <ReviewTable
            rows={searched.rows}
            checked={selected}
            highlighted={highlighted}
            expanded={expanded}
            detailMatches={searched.detailMatches}
            onHighlightedChange={setHighlighted}
            onSetChecked={setChecked}
            onToggleExpanded={toggleExpanded}
          />

          <footer className="app-footer">
            <div><strong>{selected.size.toLocaleString()} tracks checked</strong>{hiddenSelected ? <span> · {hiddenSelected.toLocaleString()} hidden</span> : null}<span className="safe-note">Checks control preview export only. Nothing has been changed.</span></div>
            <div className="footer-actions">
              {selected.size > 0 && <button className="button" aria-pressed={showSelectedOnly} onClick={() => { setFilter("all"); setSearch(""); setShowSelectedOnly((current) => !current); }}>{showSelectedOnly ? "Show All" : "Show Checked"}</button>}
              <button className="button primary" disabled={searched.rows.length === 0 && selected.size === 0} onClick={exportPreview}><ExportIcon />Export Preview</button>
            </div>
          </footer>
        </main>
      )}

      {notice && state === "ready" && <div className="toast" role="status">{notice}</div>}
      <SettingsSheet open={settingsOpen} value={settings} onClose={() => setSettingsOpen(false)} onApply={updateSettings} />
    </div>
  );
}
