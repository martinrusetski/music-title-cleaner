import { useCommandMenu, type MenuOpening } from "./aqua/useCommandMenu";
import { Progress } from "./aqua/Progress";
import { Button, AquaSkin, WindowChrome } from "./aqua/controls";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import type { MusicScan, ScanProgress } from "../music/types";
import { applyHistoryBatchToScan } from "../music/scanReconciliation";
import type { ApplyResult, WriterProgress } from "../shared/history";
import { domainSettings, serializePreviewCsv, toReviewRow, type ProposalRow } from "./proposals";
import { buildApplyPlan, type ApplyPlan } from "./applyPlan";
import { clearVisiblePreviewSelection, selectReadyForPreview, setPreviewSelection } from "./previewSelection";
import { loadPreviewSettings, PREVIEW_SETTINGS_KEY } from "./settingsPersistence";
import { excludeIgnoredRows, loadIgnoredTrackIds, saveIgnoredTrackIds } from "./ignoredSongsPersistence";
import { ApplyIcon, CheckIcon, CheckSquareIcon, CloseIcon, ExportIcon, HistoryIcon, IgnoreIcon, MoreIcon, RefreshIcon, SearchIcon, SettingsIcon, UncheckSquareIcon } from "./components/Icons";
import { ApplySheet } from "./components/ApplySheet";
import { ReviewTable } from "./components/ReviewTable";
import type { PreviewSettings } from "./viewTypes";
import { useInterface } from "./aqua/appearance";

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
  return <Button material="segment" className={active ? "active" : ""} aria-pressed={active} onClick={onClick}>{label}<span>{count}</span></Button>;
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
        {needsMusic && <Button className="button" onClick={onOpenMusic}>Open Music</Button>}
        <Button className="button primary" onClick={onScan}>{failed ? "Scan Again" : "Scan Library"}</Button>
      </div>
    </main>
  );
}

export default function App() {
  const { classic } = useInterface();
  const [state, setState] = useState<AppState>("loading-cache");
  const [scan, setScan] = useState<MusicScan | null>(null);
  const [proposals, setProposals] = useState<ProposalRow[]>([]);
  const [settings, setSettings] = useState<PreviewSettings>(() => loadPreviewSettings(window.localStorage));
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
  const footerMenuTrigger = useRef<HTMLButtonElement>(null);
  const footerMenuPanel = useRef<HTMLDivElement>(null);
  const [footerMenuOpening, setFooterMenuOpening] = useState<MenuOpening>("mouse");
  const deferredSearch = useDeferredValue(search.trim().toLocaleLowerCase("en-US"));

  useEffect(() => {
    const sync = (event?: StorageEvent) => {
      if (!event || event.key === PREVIEW_SETTINGS_KEY) {
        const next = loadPreviewSettings(window.localStorage);
        if (!applying && JSON.stringify(next) !== JSON.stringify(settings)) {
          setSettings(next); setSelected(new Set()); setHighlighted(new Set()); setExpanded(new Set()); setShowSelectedOnly(false); setApplyPlan(null);
          setNotice("Preview updated. Selection was cleared for a fresh review.");
        }
      }
      if (scan) setIgnoredState({ libraryId: scan.libraryId, persistentIds: loadIgnoredTrackIds(window.localStorage, scan.libraryId) });
    };
    sync();
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [applying, settings, scan?.libraryId]);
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
  useCommandMenu(footerMenuOpen, footerMenuPanel, () => setFooterMenuOpen(false), () => footerMenuTrigger.current, footerMenuOpening);
  useEffect(() => {
    if (highlighted.size > 0) setFooterMenuOpen(false);
  }, [highlighted.size]);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (applyPlan) return;
      if (event.metaKey && event.key.toLocaleLowerCase("en-US") === "f") {
        event.preventDefault();
        searchRef.current?.focus();
      } else if (event.key === "Escape") {
        if (footerMenuOpen) setFooterMenuOpen(false);
        else if (highlighted.size) setHighlighted(new Set());
        else if (expanded.size) setExpanded(new Set());
        else if (search) setSearch("");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [expanded.size, footerMenuOpen, highlighted.size, search, applyPlan]);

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

  const exportPreview = async () => {
    const visibleIds = new Set(searched.rows.map((row) => row.id));
    const selectedRows = selected.size ? proposals.filter((row) => selected.has(row.id)) : proposals.filter((row) => visibleIds.has(row.id));
    const result = await window.musicNormalizer.exportPreview(serializePreviewCsv(selectedRows));
    if (result.ok) setNotice(`Preview exported to ${result.filePath}`);
    else if (!result.canceled) setError(result.message ?? "The preview could not be exported.");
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

  const libraryActions = <>
    <Button material="toolbar" className="button scan-button" disabled={state === "scanning" || state === "loading-cache" || refreshing} onClick={startScan}><RefreshIcon />{refreshing ? "Updating…" : scan ? "Update Library" : "Scan Library"}</Button>
    <Button material="toolbar" className="icon-button" aria-label="History" title="History" onClick={() => window.musicNormalizer.openHistory()}><HistoryIcon /></Button>
    <Button material="toolbar" className="icon-button" aria-label="Settings" title="Settings" onClick={() => window.musicNormalizer.openSettings()}><SettingsIcon /></Button>
  </>;
  const filters = <div className="segmented">
    <FilterButton label="All" count={counts.all} active={filter === "all"} onClick={() => setFilter("all")} />
    <FilterButton label="Ready" count={counts.ready} active={filter === "ready"} onClick={() => setFilter("ready")} />
    <FilterButton label="Review needed" count={counts.review} active={filter === "review"} onClick={() => setFilter("review")} />
    <FilterButton label="Not eligible" count={counts["not-eligible"]} active={filter === "not-eligible"} onClick={() => setFilter("not-eligible")} />
  </div>;
  const searchField = <label className="search"><AquaSkin material="search" /><SearchIcon /><input ref={searchRef} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search library" aria-label="Search changes" /></label>;

  useEffect(() => {
    const menuState = { canScan: state !== "scanning" && state !== "loading-cache" && !refreshing,
      canExport: state === "ready" && (searched.rows.length > 0 || selected.size > 0), canReview: state === "ready" && selected.size > 0 && !needsRescan && !refreshing, hasPreview: state === "ready",
      modalOpen: Boolean(applyPlan), filter };
    void window.musicNormalizer.setInterfaceMenuState(menuState).catch((error: unknown) => console.error("Menu state could not be updated", error));
    return window.musicNormalizer.onInterfaceCommand((command) => {
      if (menuState.modalOpen) return;
      if (command === "settings") void window.musicNormalizer.openSettings();
      else if (command === "find" && menuState.hasPreview) searchRef.current?.focus();
      else if (command === "update-library" && menuState.canScan) void startScan();
      else if (command === "export-preview" && menuState.canExport) void exportPreview();
      else if (command === "review-apply" && menuState.canReview) reviewApply();
      else if (menuState.hasPreview && ["all", "ready", "review", "not-eligible"].includes(command)) setFilter(command as Filter);
    });
  }, [state, refreshing, searched.rows.length, selected, needsRescan, applyPlan, filter, startScan, exportPreview, reviewApply]);

  return (
    <div className="app">
      <WindowChrome />
      <header className="titlebar">
        <div className="drag-region" />
        <div className="window-title">Music Title Normalizer</div>
        {!classic && <div className="title-actions">
          <Button material="toolbar" className="icon-button" aria-label="History" title="History" onClick={() => window.musicNormalizer.openHistory()}><HistoryIcon /></Button>
          <Button material="toolbar" className="icon-button" aria-label="Settings" title="Settings" onClick={() => window.musicNormalizer.openSettings()}><SettingsIcon /></Button>
          <Button material="toolbar" className="button scan-button" disabled={state === "scanning" || state === "loading-cache" || refreshing} onClick={startScan}><RefreshIcon />{refreshing ? "Updating…" : scan ? "Update Library" : "Scan Library"}</Button>
        </div>}
      </header>

      {classic && <section className="toolbar library-toolbar" aria-label="Library toolbar">
        {state === "ready" && filters}
        <div className="toolbar-actions" role="group" aria-label="Library actions">{libraryActions}</div>
        {state === "ready" && searchField}
      </section>}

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
          <Progress aria-label="Library scan" max={progress.total || 1} value={progress.total > 0 ? progress.completed : undefined} />
          <small>This scan only reads Music. It does not change anything.</small>
        </main>
      ) : state !== "ready" ? (
        <><EmptyState state={state} error={error} onScan={startScan} onOpenMusic={openMusic} />{notice && <div className="toast" role="status">{notice}</div>}</>
      ) : (
        <main className="review-screen">
          {!classic && <section className="toolbar" aria-label="Preview filters">{filters}{searchField}</section>}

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
                  <Button className="button footer-icon-button" disabled={highlightedEligibleCount === 0} aria-label="Check selected rows" title="Check selected rows" onClick={() => setChecked(highlighted, true)}><CheckSquareIcon /></Button>
                  <Button className="button footer-icon-button" disabled={highlightedEligibleCount === 0} aria-label="Uncheck selected rows" title="Uncheck selected rows" onClick={() => setChecked(highlighted, false)}><UncheckSquareIcon /></Button>
                  <Button className="button footer-ignore-button" onClick={() => ignoreRows(highlighted)}><IgnoreIcon />Ignore</Button>
                  <Button className="button footer-icon-button" aria-label="Clear row selection" title="Clear row selection" onClick={() => setHighlighted(new Set())}><CloseIcon /></Button>
                </div>
              ) : (
                <div className="footer-default-actions">
                  <Button className="button footer-check-ready" onClick={selectReady}><CheckIcon />Check Ready</Button>
                  <div className="footer-overflow" ref={footerMenuRef}>
                    <Button className="button footer-icon-button" aria-label="More selection actions" title="More selection actions" ref={footerMenuTrigger} aria-haspopup="menu" aria-expanded={footerMenuOpen} onClick={(event) => { setFooterMenuOpening(event.detail === 0 ? "first" : "mouse"); setFooterMenuOpen(open => !open); }} onKeyDown={(event) => { if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); setFooterMenuOpening(event.key === "ArrowUp" ? "last" : "first"); setFooterMenuOpen(true); } }}><MoreIcon /></Button>
                    {footerMenuOpen && (
                      <div className="row-context-menu footer-overflow-menu" ref={footerMenuPanel} tabIndex={-1} role="menu" aria-label="Selection actions">
                        <button role="menuitem" disabled={visibleCheckedCount === 0} onClick={() => { clearVisibleSelection(); setFooterMenuOpen(false); }}>Uncheck Visible</button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
            <div className="footer-actions">
              {selected.size > 0 && <Button className="button" aria-pressed={showSelectedOnly} onClick={() => { setFilter("all"); setSearch(""); setShowSelectedOnly((current) => !current); }}>{showSelectedOnly ? "Show All" : "Show Checked"}</Button>}
              <Button className="button" disabled={searched.rows.length === 0 && selected.size === 0} onClick={exportPreview}><ExportIcon />Export Preview</Button>
              <Button className="button primary" disabled={selected.size === 0 || needsRescan || refreshing} onClick={reviewApply}><ApplyIcon />{refreshing ? "Updating Library" : needsRescan ? "Scan Again to Apply" : "Review & Apply"}</Button>
            </div>
          </footer>
        </main>
      )}

      {notice && state === "ready" && <div className="toast" role="status">{notice}</div>}
      <ApplySheet plan={applyPlan} applying={applying} progress={writerProgress} result={applyResult} onClose={() => { if (!applying) setApplyPlan(null); }} onApply={applyChanges} />
    </div>
  );
}
