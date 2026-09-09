import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import type { MusicScan, ScanProgress } from "../music/types";
import { applyHistoryBatchToScan } from "../music/scanReconciliation";
import type { ApplyResult, WriterProgress } from "../shared/history";
import { domainSettings, serializePreviewCsv, toReviewRow, type ProposalRow } from "./proposals";
import { buildApplyPlan, type ApplyPlan } from "./applyPlan";
import { clearVisiblePreviewSelection, selectReadyForPreview, setPreviewSelection } from "./previewSelection";
import { loadPreviewSettings, savePreviewSettings } from "./settingsPersistence";
import { excludeIgnoredRows, loadIgnoredTrackIds, saveIgnoredTrackIds } from "./ignoredSongsPersistence";
import { ApplyIcon, CheckIcon, CheckSquareIcon, CloseIcon, ExportIcon, HistoryIcon, IgnoreIcon, MoreIcon, RefreshIcon, SearchIcon, SettingsIcon, UncheckSquareIcon } from "./components/Icons";
import { ApplySheet } from "./components/ApplySheet";
import { ReviewTable } from "./components/ReviewTable";
import { SettingsSheet } from "./components/SettingsSheet";
import type { PreviewSettings } from "./viewTypes";

type AppState = "loading-cache" | "idle" | "needs-music" | "scanning" | "ready" | "failed";
type Filter = "all" | "ready" | "review" | "not-eligible";

const STAGE_LABELS: Record<ScanProgress["stage"], string> = {
  connecting: "Connecting to Music",
  reading: "Reading songs",
  checking: "Checking albums",
  preparing: "Preparing changes",
};
const EMPTY_IGNORED_TRACK_IDS = new Set<string>();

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
  const [state, setState] = useState<AppState>("loading-cache");
  const [scan, setScan] = useState<MusicScan | null>(null);
  const [proposals, setProposals] = useState<ProposalRow[]>([]);
  const [settings, setSettings] = useState<PreviewSettings>(() => loadPreviewSettings(window.localStorage));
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
  const [applyPlan, setApplyPlan] = useState<ApplyPlan | null>(null);
  const [applying, setApplying] = useState(false);
  const [writerProgress, setWriterProgress] = useState<WriterProgress | null>(null);
  const [applyResult, setApplyResult] = useState<ApplyResult | null>(null);
  const [needsRescan, setNeedsRescan] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [footerMenuOpen, setFooterMenuOpen] = useState(false);
  const [ignoredState, setIgnoredState] = useState<{ libraryId: string; persistentIds: Set<string> }>({ libraryId: "", persistentIds: new Set() });
  const searchRef = useRef<HTMLInputElement>(null);
  const footerMenuRef = useRef<HTMLDivElement>(null);
  const deferredSearch = useDeferredValue(search.trim().toLocaleLowerCase("en-US"));

  useEffect(() => window.musicNormalizer.onScanProgress(setProgress), []);
  useEffect(() => window.musicNormalizer.onWriterProgress(setWriterProgress), []);
  useEffect(() => window.musicNormalizer.onSnapshotUpdated((batch) => {
    setScan((current) => current ? applyHistoryBatchToScan(current, batch) : current);
    setSelected(new Set());
    setHighlighted(new Set());
  }), []);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const cached = await window.musicNormalizer.loadCachedScan();
      if (cancelled) return;
      if (!cached.ok) {
        setError(cached.message);
        setState("idle");
        return;
      }
      if (!cached.scan) {
        setState("idle");
        return;
      }
      setScan(cached.scan);
      if (!(await window.musicNormalizer.isMusicRunning()) || cancelled) return;
      setRefreshing(true);
      const refreshed = await window.musicNormalizer.refresh();
      if (cancelled) return;
      setRefreshing(false);
      if (refreshed.ok) {
        setScan(refreshed.scan);
        setSelected(new Set());
        setHighlighted(new Set());
      }
      else setNotice(`The saved scan is available, but Music could not update it: ${refreshed.message}`);
    })();
    return () => { cancelled = true; };
  }, []);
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
    if (!scan) return;
    setIgnoredState({
      libraryId: scan.libraryId,
      persistentIds: loadIgnoredTrackIds(window.localStorage, scan.libraryId),
    });
  }, [scan?.libraryId]);
  useEffect(() => {
    if (!footerMenuOpen) return;
    const close = (event: PointerEvent) => {
      if (!footerMenuRef.current?.contains(event.target as Node)) setFooterMenuOpen(false);
    };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [footerMenuOpen]);
  useEffect(() => {
    if (highlighted.size > 0) setFooterMenuOpen(false);
  }, [highlighted.size]);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey && event.key.toLocaleLowerCase("en-US") === "f") {
        event.preventDefault();
        searchRef.current?.focus();
      } else if (event.key === "Escape") {
        if (footerMenuOpen) setFooterMenuOpen(false);
        else if (settingsOpen) setSettingsOpen(false);
        else if (highlighted.size) setHighlighted(new Set());
        else if (expanded.size) setExpanded(new Set());
        else if (search) setSearch("");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [expanded.size, footerMenuOpen, highlighted.size, search, settingsOpen]);

  const ignoredPersistentIds = ignoredState.libraryId === scan?.libraryId ? ignoredState.persistentIds : EMPTY_IGNORED_TRACK_IDS;
  const reviewRows = useMemo(
    () => excludeIgnoredRows(proposals.map(toReviewRow), ignoredPersistentIds),
    [ignoredPersistentIds, proposals],
  );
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
  const visibleCheckedCount = searched.rows.filter((row) => selected.has(row.id)).length;
  const highlightedEligibleCount = reviewRows.filter((row) => highlighted.has(row.id) && row.selectionEnabled).length;

  const startScan = async () => {
    setError("");
    setNotice("");
    if (!(await window.musicNormalizer.isMusicRunning())) {
      if (scan) setNotice("Open Music before updating the saved scan.");
      else setState("needs-music");
      return;
    }
    if (scan) {
      setRefreshing(true);
      setProgress({ stage: "connecting", completed: 0, total: scan.tracks.length });
      const result = await window.musicNormalizer.refresh();
      setRefreshing(false);
      if (!result.ok) {
        setNotice(`The saved scan is still available, but it could not be updated: ${result.message}`);
        return;
      }
      setScan(result.scan);
      setSelected(new Set());
      setHighlighted(new Set());
      setNeedsRescan(false);
      setNotice("Library updated.");
      return;
    }
    setState("scanning");
    setScan(null);
    setProposals([]);
    setSelected(new Set());
    setHighlighted(new Set());
    setShowSelectedOnly(false);
    setExpanded(new Set());
    setApplyPlan(null);
    setApplyResult(null);
    setNeedsRescan(false);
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

  const ignoreRows = (ids: ReadonlySet<string>) => {
    if (!scan) return;
    const rowsToIgnore = reviewRows.filter((row) => ids.has(row.id));
    if (rowsToIgnore.length === 0) return;
    const nextIgnored = new Set(ignoredPersistentIds);
    for (const row of rowsToIgnore) nextIgnored.add(row.persistentId);
    if (!saveIgnoredTrackIds(window.localStorage, scan.libraryId, nextIgnored)) {
      setNotice("These songs could not be added to the ignore list.");
      return;
    }
    setIgnoredState({ libraryId: scan.libraryId, persistentIds: nextIgnored });
    setSelected((current) => new Set([...current].filter((id) => !ids.has(id))));
    setHighlighted((current) => new Set([...current].filter((id) => !ids.has(id))));
    setExpanded((current) => new Set([...current].filter((id) => !ids.has(id))));
    setNotice(`${rowsToIgnore.length.toLocaleString()} song${rowsToIgnore.length === 1 ? "" : "s"} ignored.`);
  };

  const resetIgnored = () => {
    if (!scan || ignoredPersistentIds.size === 0) return;
    if (!saveIgnoredTrackIds(window.localStorage, scan.libraryId, new Set())) {
      setNotice("The ignore list could not be reset.");
      return;
    }
    setIgnoredState({ libraryId: scan.libraryId, persistentIds: new Set() });
    setNotice("Ignored songs are visible again.");
  };

  const exportPreview = async () => {
    const visibleIds = new Set(searched.rows.map((row) => row.id));
    const selectedRows = selected.size ? proposals.filter((row) => selected.has(row.id)) : proposals.filter((row) => visibleIds.has(row.id));
    const result = await window.musicNormalizer.exportPreview(serializePreviewCsv(selectedRows));
    if (result.ok) setNotice(`Preview exported to ${result.filePath}`);
    else if (!result.canceled) setError(result.message ?? "The preview could not be exported.");
  };

  const updateSettings = (next: PreviewSettings) => {
    const saved = savePreviewSettings(window.localStorage, next);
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
    setNotice(saved
      ? "Preview updated. Selection was cleared for a fresh review."
      : "Preview updated, but these settings could not be saved for the next restart.");
  };

  const reviewApply = () => {
    if (!scan) return;
    setApplyResult(null);
    setWriterProgress(null);
    setApplyPlan(buildApplyPlan(scan.libraryId, proposals, selected, domainSettings(settings).automaticRules));
  };

  const applyChanges = async () => {
    if (!applyPlan) return;
    setApplying(true);
    setError("");
    setWriterProgress(null);
    const result = await window.musicNormalizer.apply(applyPlan.request);
    setApplying(false);
    setApplyResult(result);
    if (result.ok) {
      setScan((current) => current ? applyHistoryBatchToScan(current, result.snapshotUpdate) : current);
      setNeedsRescan(Boolean(result.snapshotWarning));
      setSelected(new Set());
      setNotice(result.snapshotWarning ?? (result.batch.status === "completed" ? "Changes were confirmed and saved in History." : "The batch finished with items that need attention. Open History for details."));
    }
  };

  return (
    <div className="app">
      <header className="titlebar">
        <div className="drag-region" />
        <div className="window-title">Music Title Normalizer</div>
        <div className="title-actions">
          <button className="icon-button" aria-label="History" title="History" onClick={() => window.musicNormalizer.openHistory()}><HistoryIcon /></button>
          <button className="icon-button" aria-label="Settings" title="Settings" onClick={() => setSettingsOpen(true)}><SettingsIcon /></button>
          <button className="button scan-button" disabled={state === "scanning" || state === "loading-cache" || refreshing} onClick={startScan}><RefreshIcon />{refreshing ? "Updating…" : scan ? "Update Library" : "Scan Library"}</button>
        </div>
      </header>

      {state === "loading-cache" ? (
        <main className="scan-state">
          <div className="spinner" aria-hidden="true" />
          <h1>Opening saved scan</h1>
          <p>Loading your last library preview…</p>
        </main>
      ) : state === "scanning" ? (
        <main className="scan-state">
          <div className="spinner" aria-hidden="true" />
          <h1>{STAGE_LABELS[progress.stage]}</h1>
          <p>{progress.total ? `${progress.completed.toLocaleString()} of ${progress.total.toLocaleString()} songs` : "Checking access to your library…"}</p>
          <progress max={progress.total || 1} value={progress.completed} />
          <small>This scan only reads Music. It does not change anything.</small>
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
            onIgnore={ignoreRows}
            onToggleExpanded={toggleExpanded}
          />

          <footer className="app-footer">
            <div className="footer-selection">
              <span className="footer-checked-count"><strong>{selected.size.toLocaleString()} track{selected.size === 1 ? "" : "s"} checked</strong>{hiddenSelected ? <span> · {hiddenSelected.toLocaleString()} hidden</span> : null}</span>
              <span className="footer-divider" aria-hidden="true" />
              {highlighted.size > 0 ? (
                <div className="footer-context-actions">
                  <span className="footer-highlight-count">{highlighted.size.toLocaleString()} selected</span>
                  <button className="button footer-icon-button" disabled={highlightedEligibleCount === 0} aria-label="Check selected rows" title="Check selected rows" onClick={() => setChecked(highlighted, true)}><CheckSquareIcon /></button>
                  <button className="button footer-icon-button" disabled={highlightedEligibleCount === 0} aria-label="Uncheck selected rows" title="Uncheck selected rows" onClick={() => setChecked(highlighted, false)}><UncheckSquareIcon /></button>
                  <button className="button footer-ignore-button" onClick={() => ignoreRows(highlighted)}><IgnoreIcon />Ignore</button>
                  <button className="button footer-icon-button" aria-label="Clear row selection" title="Clear row selection" onClick={() => setHighlighted(new Set())}><CloseIcon /></button>
                </div>
              ) : (
                <div className="footer-default-actions">
                  <button className="button footer-check-ready" onClick={selectReady}><CheckIcon />Check Ready</button>
                  <div className="footer-overflow" ref={footerMenuRef}>
                    <button className="button footer-icon-button" aria-label="More selection actions" title="More selection actions" aria-haspopup="menu" aria-expanded={footerMenuOpen} onClick={() => setFooterMenuOpen((open) => !open)}><MoreIcon /></button>
                    {footerMenuOpen && (
                      <div className="row-context-menu footer-overflow-menu" role="menu">
                        <button role="menuitem" disabled={visibleCheckedCount === 0} onClick={() => { clearVisibleSelection(); setFooterMenuOpen(false); }}>Uncheck Visible</button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
            <div className="footer-actions">
              {selected.size > 0 && <button className="button" aria-pressed={showSelectedOnly} onClick={() => { setFilter("all"); setSearch(""); setShowSelectedOnly((current) => !current); }}>{showSelectedOnly ? "Show All" : "Show Checked"}</button>}
              <button className="button" disabled={searched.rows.length === 0 && selected.size === 0} onClick={exportPreview}><ExportIcon />Export Preview</button>
              <button className="button primary" disabled={selected.size === 0 || needsRescan || refreshing} onClick={reviewApply}><ApplyIcon />{refreshing ? "Updating Library" : needsRescan ? "Scan Again to Apply" : "Review & Apply"}</button>
            </div>
          </footer>
        </main>
      )}

      {notice && state === "ready" && <div className="toast" role="status">{notice}</div>}
      <SettingsSheet open={settingsOpen} value={settings} ignoredCount={ignoredPersistentIds.size} onClose={() => setSettingsOpen(false)} onApply={updateSettings} onResetIgnored={resetIgnored} />
      <ApplySheet plan={applyPlan} applying={applying} progress={writerProgress} result={applyResult} onClose={() => { if (!applying) setApplyPlan(null); }} onApply={applyChanges} />
    </div>
  );
}
