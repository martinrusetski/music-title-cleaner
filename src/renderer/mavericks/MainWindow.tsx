import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import type { MusicScan, ScanProgress } from "../../music/types";
import { applyHistoryBatchToScan } from "../../music/scanReconciliation";
import type { ScopeFilter, SongInfoAction, SongInfoView } from "../../shared/api";
import type { ApplyResult, PreflightIssue, WriterProgress } from "../../shared/history";
import { buildApplyPlan, type ApplyPlan } from "../applyPlan";
import { loadIgnoredTrackIds, saveIgnoredTrackIds } from "../ignoredSongsPersistence";
import { setPreviewSelection } from "../previewSelection";
import { domainSettings, serializePreviewCsv, toReviewRow, type ProposalRow } from "../proposals";
import { loadPreviewSettings, PREVIEW_SETTINGS_KEY } from "../settingsPersistence";
import type { PreviewSettings } from "../viewTypes";
import { AlertSheet, type SheetButton } from "./AlertSheet";
import { Menu, ProgressBar, PushButton, Spinner, WindowChrome, type MenuEntry } from "./controls";
import { SongTable, statusLabel, type TableRow } from "./SongTable";

type AppState = "loading-cache" | "idle" | "needs-music" | "scanning" | "ready" | "failed";
type Alert = { title: string; message: string; issues?: PreflightIssue[]; buttons: SheetButton[] };

const UPDATE_STOPPED = "Update stopped. The saved scan is unchanged.";
const STAGE_LABELS: Record<ScanProgress["stage"], string> = {
  connecting: "Connecting to Music…",
  reading: "Reading songs…",
  checking: "Checking albums…",
  preparing: "Preparing changes…",
};
const SCOPES: { value: ScopeFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "ready", label: "Ready" },
  { value: "review", label: "Needs Review" },
  { value: "not-eligible", label: "Not Eligible" },
  { value: "ignored", label: "Ignored" },
];
const EMPTY = new Set<string>();
const INFO_KEY = "music-normalizer.song-info-open.v1";
const plural = (count: number, word: string) => `${count.toLocaleString()} ${word}${count === 1 ? "" : "s"}`;

export function MainWindow() {
  const [state, setState] = useState<AppState>("loading-cache");
  const [scan, setScan] = useState<MusicScan | null>(null);
  const [proposals, setProposals] = useState<ProposalRow[]>([]);
  const [settings, setSettings] = useState<PreviewSettings>(() => loadPreviewSettings(window.localStorage));
  const [progress, setProgress] = useState<ScanProgress>({ stage: "connecting", completed: 0, total: 0 });
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<ScopeFilter>("all");
  const [search, setSearch] = useState("");
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [highlighted, setHighlighted] = useState<Set<string>>(new Set());
  const [infoOpen, setInfoOpen] = useState(() => localStorage.getItem(INFO_KEY) === "true");
  const [notice, setNotice] = useState("");
  const [confirmPlan, setConfirmPlan] = useState<ApplyPlan | null>(null);
  const [applying, setApplying] = useState<{ plan: ApplyPlan; stopping: boolean } | null>(null);
  const [writerProgress, setWriterProgress] = useState<WriterProgress | null>(null);
  const [doneCounts, setDoneCounts] = useState<Map<string, number>>(new Map());
  const [activeIds, setActiveIds] = useState<Set<string>>(new Set());
  const [alert, setAlert] = useState<Alert | null>(null);
  const [needsRescan, setNeedsRescan] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [stoppingScan, setStoppingScan] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number; source: "action" | "context"; ids: Set<string> } | null>(null);
  const [ignoredState, setIgnoredState] = useState<{ libraryId: string; ids: Set<string> }>({ libraryId: "", ids: new Set() });
  const searchRef = useRef<HTMLInputElement>(null);
  const actionRef = useRef<HTMLButtonElement>(null);
  const deferredSearch = useDeferredValue(search.trim().toLocaleLowerCase("en-US"));
  const modalOpen = Boolean(confirmPlan || alert);

  useEffect(() => { document.title = "Music Title Normalizer"; }, []);
  useEffect(() => { try { localStorage.setItem(INFO_KEY, String(infoOpen)); } catch { /* not essential */ } }, [infoOpen]);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 6000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // Preferences live in another window; follow its changes and the ignore list.
  useEffect(() => {
    const sync = (event?: StorageEvent) => {
      if (!event || event.key === PREVIEW_SETTINGS_KEY) {
        const next = loadPreviewSettings(window.localStorage);
        if (!applying && JSON.stringify(next) !== JSON.stringify(settings)) {
          setSettings(next); setChecked(new Set()); setHighlighted(new Set()); setConfirmPlan(null);
          setNotice("Preferences changed. Checked songs were cleared.");
        }
      }
      if (scan) setIgnoredState({ libraryId: scan.libraryId, ids: loadIgnoredTrackIds(window.localStorage, scan.libraryId) });
    };
    sync();
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [applying, settings, scan?.libraryId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => window.musicNormalizer.onScanProgress(setProgress), []);
  useEffect(() => window.musicNormalizer.onWriterProgress((update) => {
    setWriterProgress(update);
    if (update.done?.length) setDoneCounts((current) => {
      const next = new Map(current);
      for (const id of update.done!) next.set(id, (next.get(id) ?? 0) + 1);
      return next;
    });
    if (update.active) setActiveIds(new Set(update.active));
  }), []);
  useEffect(() => window.musicNormalizer.onSnapshotUpdated((batch) => {
    setScan((current) => current ? applyHistoryBatchToScan(current, batch) : current);
    setChecked(new Set());
    setHighlighted(new Set());
  }), []);

  // Open the saved scan, then refresh it quietly when Music is running.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const cached = await window.musicNormalizer.loadCachedScan();
      if (cancelled) return;
      if (!cached.ok) { setError(cached.message); setState("idle"); return; }
      if (!cached.scan) { setState("idle"); return; }
      setScan(cached.scan);
      if (!(await window.musicNormalizer.isMusicRunning()) || cancelled) return;
      setRefreshing(true); setStoppingScan(false);
      const refreshed = await window.musicNormalizer.refresh();
      if (cancelled) return;
      setRefreshing(false); setStoppingScan(false);
      if (refreshed.ok) { setScan(refreshed.scan); setChecked(new Set()); setHighlighted(new Set()); }
      else if (refreshed.code === "canceled") setNotice(UPDATE_STOPPED);
      else setNotice(`Music could not update the saved scan: ${refreshed.message}`);
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!scan) return;
    const worker = new Worker(new URL("../proposalWorker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (event: MessageEvent<{ ok: true; proposals: ProposalRow[] } | { ok: false; message: string }>) => {
      if (event.data.ok) { setProposals(event.data.proposals); setState("ready"); }
      else { setError(event.data.message); setState("failed"); }
      worker.terminate();
    };
    worker.onerror = () => { setError("The preview could not be prepared."); setState("failed"); worker.terminate(); };
    worker.postMessage({ scan, settings });
    return () => worker.terminate();
  }, [scan, settings]);

  const ignoredIds = ignoredState.libraryId === scan?.libraryId ? ignoredState.ids : EMPTY;
  const allRows = useMemo<TableRow[]>(() => proposals.map((proposal) => {
    const row = toReviewRow(proposal);
    return { ...row, ignored: ignoredIds.has(row.persistentId) };
  }), [ignoredIds, proposals]);
  const rowsById = useMemo(() => new Map(allRows.map((row) => [row.id, row])), [allRows]);
  const counts = useMemo(() => {
    const result: Record<ScopeFilter, number> = { all: 0, ready: 0, review: 0, "not-eligible": 0, ignored: 0 };
    for (const row of allRows) {
      if (row.ignored) { result.ignored += 1; continue; }
      result.all += 1;
      result[row.status] += 1;
    }
    return result;
  }, [allRows]);

  const visibleRows = useMemo(() => allRows.filter((row) => {
    if (filter === "ignored" ? !row.ignored : row.ignored) return false;
    if (filter !== "all" && filter !== "ignored" && row.status !== filter) return false;
    if (!deferredSearch) return true;
    return [row.originalSong, row.proposedSong, row.originalAlbum, row.proposedAlbum, row.artist, statusLabel(row), row.reason]
      .join(" ").toLocaleLowerCase("en-US").includes(deferredSearch);
  }), [allRows, deferredSearch, filter]);

  // Selection follows what is visible.
  useEffect(() => {
    const visible = new Set(visibleRows.map((row) => row.id));
    setHighlighted((current) => {
      const next = new Set([...current].filter((id) => visible.has(id)));
      return next.size === current.size ? current : next;
    });
  }, [visibleRows]);

  const highlightedRows = useMemo(() => visibleRows.filter((row) => highlighted.has(row.id)), [highlighted, visibleRows]);
  const checkedCount = checked.size;
  const busy = Boolean(applying) || refreshing;

  // Song Info is a separate window: show it, keep it current, and carry out its buttons here.
  const infoShown = state === "ready" && infoOpen;
  const songInfoView = useMemo<SongInfoView>(() => {
    const eligible = highlightedRows.filter((row) => row.selectionEnabled && !row.ignored);
    const only = highlightedRows.length === 1 ? highlightedRows[0] : null;
    return {
      count: highlightedRows.length,
      row: only && {
        originalSong: only.originalSong, proposedSong: only.proposedSong, originalAlbum: only.originalAlbum, proposedAlbum: only.proposedAlbum,
        artist: only.artist, status: only.status, reason: only.reason, ignored: only.ignored, conflictingRecords: only.conflictingRecords,
        trackNumber: only.trackNumber, trackCount: only.trackCount, discNumber: only.discNumber, source: only.source, cloudStatus: only.cloudStatus,
      },
      eligibleCount: eligible.length,
      checkedCount: eligible.filter((row) => checked.has(row.id)).length,
      allIgnored: highlightedRows.length > 0 && highlightedRows.every((row) => row.ignored),
      disabled: busy || modalOpen,
    };
  }, [highlightedRows, checked, busy, modalOpen]);
  useEffect(() => { void (infoShown ? window.musicNormalizer.showSongInfo() : window.musicNormalizer.hideSongInfo()).catch(() => undefined); }, [infoShown]);
  useEffect(() => { if (infoShown) void window.musicNormalizer.updateSongInfo(songInfoView).catch(() => undefined); }, [infoShown, songInfoView]);
  useEffect(() => window.musicNormalizer.onSongInfoClosed(() => setInfoOpen(false)), []);
  const songInfoActionRef = useRef<(action: SongInfoAction) => void>(() => {});

  const setCheckedRows = useCallback((ids: ReadonlySet<string>, value: boolean) => {
    const eligible = new Set([...ids].filter((id) => !rowsById.get(id)?.ignored));
    setChecked((current) => setPreviewSelection(proposals, current, eligible, value));
  }, [proposals, rowsById]);

  const saveIgnored = (next: Set<string>, message: string) => {
    if (!scan) return false;
    if (!saveIgnoredTrackIds(window.localStorage, scan.libraryId, next)) { setNotice("The ignore list could not be saved."); return false; }
    setIgnoredState({ libraryId: scan.libraryId, ids: next });
    setNotice(message);
    return true;
  };
  const ignoreRows = (ids: ReadonlySet<string>) => {
    const rows = allRows.filter((row) => ids.has(row.id) && !row.ignored);
    if (!rows.length) return;
    const next = new Set(ignoredIds);
    for (const row of rows) next.add(row.persistentId);
    if (saveIgnored(next, `${plural(rows.length, "song")} ignored.`)) {
      setChecked((current) => new Set([...current].filter((id) => !ids.has(id))));
    }
  };
  const unignoreRows = (ids: ReadonlySet<string>) => {
    const rows = allRows.filter((row) => ids.has(row.id) && row.ignored);
    if (!rows.length) return;
    const next = new Set(ignoredIds);
    for (const row of rows) next.delete(row.persistentId);
    saveIgnored(next, `${plural(rows.length, "song")} returned to the list.`);
  };
  songInfoActionRef.current = (action) => {
    if (busy || modalOpen) return;
    if (action === "ignore") ignoreRows(new Set(highlightedRows.map((row) => row.id)));
    else if (action === "unignore") unignoreRows(new Set(highlightedRows.map((row) => row.id)));
    else setCheckedRows(new Set(highlightedRows.filter((row) => row.selectionEnabled && !row.ignored).map((row) => row.id)), action === "check");
  };
  useEffect(() => window.musicNormalizer.onSongInfoAction((action) => songInfoActionRef.current(action)), []);

  const startScan = async () => {
    setError(""); setNotice("");
    if (!(await window.musicNormalizer.isMusicRunning())) {
      if (scan) setNotice("Open Music to update the library.");
      else setState("needs-music");
      return;
    }
    setStoppingScan(false);
    if (scan) {
      setRefreshing(true);
      const result = await window.musicNormalizer.refresh();
      setRefreshing(false); setStoppingScan(false);
      if (!result.ok) { setNotice(result.code === "canceled" ? UPDATE_STOPPED : `The library could not be updated: ${result.message}`); return; }
      setScan(result.scan); setChecked(new Set()); setHighlighted(new Set()); setNeedsRescan(false);
      setNotice("Library updated.");
      return;
    }
    setState("scanning");
    setProposals([]); setChecked(new Set()); setHighlighted(new Set()); setNeedsRescan(false);
    setProgress({ stage: "connecting", completed: 0, total: 0 });
    const result = await window.musicNormalizer.scan();
    setStoppingScan(false);
    if (!result.ok && result.code === "canceled") { setState("idle"); setNotice("Scan stopped. Nothing in Music changed."); return; }
    if (!result.ok) { setError(result.message); setState(result.code === "music-not-running" ? "needs-music" : "failed"); return; }
    setProgress({ stage: "preparing", completed: result.scan.tracks.length, total: result.scan.tracks.length });
    setScan(result.scan);
  };

  const stopScan = () => {
    setStoppingScan(true);
    void window.musicNormalizer.stopScan();
  };

  // Command-period stops a running scan or update; Escape also stops the first scan, which has nothing else to dismiss.
  const firstScan = state === "scanning";
  const scanRunning = firstScan || refreshing;
  useEffect(() => {
    if (!scanRunning || stoppingScan) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey && event.key === ".") || (firstScan && event.key === "Escape")) { event.preventDefault(); stopScan(); }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [scanRunning, firstScan, stoppingScan]); // eslint-disable-line react-hooks/exhaustive-deps

  const openMusic = async () => {
    try { await window.musicNormalizer.openMusic(); setNotice("Music is opening. Scan when your library has loaded."); }
    catch { setError("Music could not be opened. Open it yourself, then scan."); }
  };

  const exportPreview = async () => {
    const visible = new Set(visibleRows.map((row) => row.id));
    const rows = checked.size ? proposals.filter((row) => checked.has(row.id)) : proposals.filter((row) => visible.has(row.id));
    const result = await window.musicNormalizer.exportPreview(serializePreviewCsv(rows));
    if (result.ok) setNotice(`Preview exported to ${result.filePath}`);
    else if (!result.canceled) setAlert({ title: "The preview could not be exported.", message: result.message ?? "", buttons: [{ label: "OK", isDefault: true, onClick: () => setAlert(null) }] });
  };

  const canApply = state === "ready" && checkedCount > 0 && !needsRescan && !busy;
  const reviewApply = () => {
    if (!scan || !canApply) return;
    setMenu(null);
    setConfirmPlan(buildApplyPlan(scan.libraryId, proposals, checked, domainSettings(settings).automaticRules));
  };

  const applyChanges = async (plan: ApplyPlan) => {
    setConfirmPlan(null);
    setApplying({ plan, stopping: false });
    setHighlighted(new Set());
    setWriterProgress(null); setDoneCounts(new Map()); setActiveIds(new Set());
    const result: ApplyResult = await window.musicNormalizer.apply(plan.request);
    setApplying(null); setActiveIds(new Set()); setDoneCounts(new Map());
    if (!result.ok) {
      setAlert({
        title: result.code === "busy" ? "Another change is still running." : "Nothing was changed.",
        message: result.message,
        issues: result.issues,
        buttons: [{ label: "OK", isDefault: true, onClick: () => setAlert(null) }],
      });
      return;
    }
    setScan((current) => current ? applyHistoryBatchToScan(current, result.snapshotUpdate) : current);
    setNeedsRescan(Boolean(result.snapshotWarning));
    setChecked(new Set());
    const changed = new Set(result.batch.operations.filter((operation) => operation.status === "applied").map((operation) => operation.persistentId)).size;
    const attempted = new Set(result.batch.operations.map((operation) => operation.persistentId)).size;
    if (result.batch.status === "completed" && !result.snapshotWarning) { setNotice(`${plural(changed, "song")} changed in Music.`); return; }
    setAlert({
      title: changed === attempted ? `${plural(changed, "song")} changed in Music.` : `${changed.toLocaleString()} of ${plural(attempted, "song")} changed.`,
      message: [result.snapshotWarning, changed !== attempted ? "Songs that were stopped, skipped or edited in Music since the scan were left alone. History shows each result." : ""].filter(Boolean).join(" "),
      buttons: [
        { label: "Open History", onClick: () => { setAlert(null); void window.musicNormalizer.openHistory(); } },
        { label: "OK", isDefault: true, onClick: () => setAlert(null) },
      ],
    });
  };

  const stopApply = () => {
    setApplying((current) => current ? { ...current, stopping: true } : current);
    void window.musicNormalizer.stopApply();
  };

  // Menu bar commands and their availability.
  const commandsRef = useRef<Record<string, () => void>>({});
  commandsRef.current = {
    settings: () => void window.musicNormalizer.openSettings(),
    find: () => searchRef.current?.focus(),
    "update-library": () => void startScan(),
    "export-preview": () => void exportPreview(),
    "review-apply": reviewApply,
    "song-info": () => setInfoOpen((open) => !open),
  };
  useEffect(() => {
    const hasPreview = state === "ready";
    const menuState = {
      canScan: state !== "scanning" && state !== "loading-cache" && !busy,
      canExport: hasPreview && (visibleRows.length > 0 || checked.size > 0),
      canReview: canApply, canShowInfo: hasPreview, hasPreview, modalOpen, filter,
    };
    void window.musicNormalizer.setInterfaceMenuState(menuState).catch(() => undefined);
    return window.musicNormalizer.onInterfaceCommand((command) => {
      if (menuState.modalOpen) return;
      if (SCOPES.some((scope) => scope.value === command)) { if (hasPreview) setFilter(command as ScopeFilter); return; }
      if (command === "find" && !hasPreview) return;
      if (command === "update-library" && !menuState.canScan) return;
      if (command === "export-preview" && !menuState.canExport) return;
      if (command === "song-info" && !menuState.canShowInfo) return;
      commandsRef.current[command]?.();
    });
  }, [state, busy, visibleRows.length, checked.size, canApply, modalOpen, filter]);

  // Window-level shortcuts that the menu bar does not own.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (modalOpen) return;
      if (event.key === "Escape" && search && document.activeElement === searchRef.current) setSearch("");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modalOpen, search]);

  const menuEntries = (ids: Set<string>, source: "action" | "context"): MenuEntry[] => {
    const targets = allRows.filter((row) => ids.has(row.id));
    const eligible = targets.filter((row) => row.selectionEnabled && !row.ignored);
    const anyUnchecked = eligible.some((row) => !checked.has(row.id));
    const anyChecked = eligible.some((row) => checked.has(row.id));
    const allIgnored = targets.length > 0 && targets.every((row) => row.ignored);
    const many = targets.length > 1;
    const entries: MenuEntry[] = [
      { label: "Check", shortcut: "Space", disabled: busy || !anyUnchecked, onSelect: () => setCheckedRows(new Set(eligible.map((row) => row.id)), true) },
      { label: "Uncheck", disabled: busy || !anyChecked, onSelect: () => setCheckedRows(new Set(eligible.map((row) => row.id)), false) },
      "separator",
      { label: "Song Info", shortcut: "⌘I", disabled: state !== "ready", onSelect: () => setInfoOpen(source === "context" ? true : !infoOpen) },
      allIgnored
        ? { label: "Stop Ignoring", disabled: busy, onSelect: () => unignoreRows(ids) }
        : { label: many ? "Ignore Songs" : "Ignore Song", disabled: busy || targets.length === 0, onSelect: () => ignoreRows(ids) },
    ];
    if (source === "action") entries.push(
      "separator",
      { label: "Export Preview…", disabled: state !== "ready" || (visibleRows.length === 0 && checked.size === 0), onSelect: () => void exportPreview() },
      { label: "History", shortcut: "⇧⌘H", onSelect: () => void window.musicNormalizer.openHistory() },
    );
    return entries;
  };

  const ready = state === "ready";
  const toolbar = <div style={{ display: "contents" }} onMouseDown={(event) => { if ((event.target as HTMLElement).closest(".tb-icon, .tb-text")) event.preventDefault(); }}>
    <button type="button" className="tb-icon" data-kind="scan" aria-label={scan ? "Update Library" : "Scan Library"} title={scan ? "Update Library" : "Scan Library"}
      disabled={state === "scanning" || state === "loading-cache" || busy} onClick={() => void startScan()} />
    <button type="button" className={`tb-text${confirmPlan ? " engaged" : ""}`} disabled={!canApply && !confirmPlan} title={needsRescan ? "Update the library before applying more changes" : undefined} onClick={reviewApply}>Apply…</button>
    <div className="flexible-space" />
    <button type="button" ref={actionRef} className="tb-icon" data-kind="action" data-menu-trigger aria-label="Action" aria-haspopup="menu" aria-expanded={menu?.source === "action"}
      disabled={!ready && !scan}
      onClick={() => {
        if (menu?.source === "action") { setMenu(null); return; }
        const bounds = actionRef.current!.getBoundingClientRect();
        setMenu({ x: bounds.left + 1, y: bounds.bottom + 1, source: "action", ids: new Set(highlighted) });
      }}
      onKeyDown={(event) => {
        if (event.key === "ArrowDown") { event.preventDefault(); const bounds = event.currentTarget.getBoundingClientRect(); setMenu({ x: bounds.left + 1, y: bounds.bottom + 1, source: "action", ids: new Set(highlighted) }); }
      }} />
    <button type="button" className="tb-icon" data-kind="info" aria-label="Song Info" title="Song Info" aria-pressed={infoOpen && ready} disabled={!ready} onClick={() => setInfoOpen(!infoOpen)} />
    <label className={`search-field${ready ? "" : " disabled"}`}>
      <span className="visually-hidden">Search songs</span>
      <input ref={searchRef} type="search" placeholder="Search" value={search} disabled={!ready} onChange={(event) => setSearch(event.target.value)} />
      {search && <button type="button" className="search-clear" aria-label="Clear search" onClick={() => { setSearch(""); searchRef.current?.focus(); }}>×</button>}
    </label>
  </div>;

  const writtenIds = useMemo(() => {
    if (!applying) return EMPTY;
    const expected = new Map(applying.plan.request.tracks.map((track) => [track.persistentId, (track.title ? 1 : 0) + (track.album ? 1 : 0)]));
    return new Set([...doneCounts].filter(([id, count]) => count >= (expected.get(id) ?? 1)).map(([id]) => id));
  }, [applying, doneCounts]);

  let statusContent: React.ReactNode;
  if (applying) {
    const total = applying.plan.readyTrackCount;
    const current = Math.min(total, writtenIds.size + (activeIds.size ? 1 : 0)) || 1;
    statusContent = <><Spinner /><span className="status-text">{applying.stopping ? "Stopping after the current group…" : writerProgress?.phase === "applying" || writerProgress ? `Applying changes… ${current.toLocaleString()} of ${total.toLocaleString()}` : "Checking songs in Music…"}</span>
      <span className="trailing"><PushButton size="mini" disabled={applying.stopping} onClick={stopApply}>Stop</PushButton></span></>;
  } else if (refreshing) statusContent = <><Spinner /><span className="status-text">{stoppingScan ? "Stopping…" : "Updating library…"}</span>
    <span className="trailing"><PushButton size="mini" disabled={stoppingScan} onClick={stopScan}>Stop</PushButton></span></>;
  else if (state === "loading-cache") statusContent = <><Spinner /><span className="status-text">Opening saved scan…</span></>;
  else if (notice) statusContent = <span className="status-text" role="status">{notice}</span>;
  else if (state === "scanning") statusContent = <span className="status-text">Scanning</span>;
  else if (state === "idle") statusContent = <span className="status-text">Not scanned</span>;
  else if (state === "needs-music") statusContent = <span className="status-text">Music is not open</span>;
  else if (state === "failed") statusContent = <span className="status-text">Scan incomplete</span>;
  else {
    const scopeCount = counts[filter];
    const songs = deferredSearch ? `${visibleRows.length.toLocaleString()} of ${plural(scopeCount, "song")}` : plural(visibleRows.length, "song");
    statusContent = <span className="status-text">{songs}, {checkedCount ? `${checkedCount.toLocaleString()} checked` : "none checked"}{needsRescan ? " · update the library before applying" : ""}</span>;
  }

  return (
    <div className="window main-window">
      <WindowChrome title="Music Title Normalizer" toolbar={toolbar} />

      {ready && <nav className="scope-bar" aria-label="Show">
        {SCOPES.map((scope) => (
          <button key={scope.value} type="button" className="scope" aria-pressed={filter === scope.value} onClick={() => setFilter(scope.value)}>
            {scope.label} ({counts[scope.value].toLocaleString()})
          </button>
        ))}
      </nav>}

      {ready ? (
        <SongTable
          rows={visibleRows}
          showStatus={filter === "all" || filter === "ignored"}
          checked={checked}
          highlighted={highlighted}
          writing={applying ? { active: activeIds, written: writtenIds } : null}
          keepActive={Boolean(menu)}
          emptyMessage={deferredSearch ? "No songs match the search." : filter === "ignored" ? "No ignored songs." : "No songs in this view."}
          onHighlightedChange={setHighlighted}
          onSetChecked={(ids, value) => { if (!busy) setCheckedRows(ids, value); }}
          onContextMenu={(ids, x, y) => setMenu({ x, y, source: "context", ids })}
          onOpenInfo={() => setInfoOpen(true)}
        />
      ) : state === "scanning" ? (
        <main className="placeholder-state">
          <div className="scan-progress">
            <h1>{STAGE_LABELS[progress.stage]}</h1>
            <ProgressBar label="Scan progress" max={progress.total} value={progress.total > 0 ? progress.completed : undefined} />
            <p>{progress.total ? `${progress.completed.toLocaleString()} of ${progress.total.toLocaleString()}` : "Reading only. Nothing in Music changes."}</p>
            <div className="scan-stop"><PushButton disabled={stoppingScan} onClick={stopScan}>Stop</PushButton></div>
          </div>
        </main>
      ) : state === "loading-cache" ? (
        <main className="placeholder-state" />
      ) : (
        <main className="placeholder-state">
          <div className="music-note" aria-hidden="true" />
          <h1>{state === "failed" ? "This Scan Is Incomplete" : state === "needs-music" ? "Open Music to Scan" : "Scan Your Library"}</h1>
          <p className={error ? "error" : undefined}>
            {error || (state === "failed" ? "Nothing in Music changed. The whole library must be read before changes can be prepared."
              : state === "needs-music" ? "Music Title Normalizer reads your library from Music. It won’t open Music by itself."
              : "Find labels like “Deluxe Edition” and “Remastered”.")}
          </p>
          <div className="buttons">
            {state === "needs-music" && <PushButton onClick={() => void openMusic()}>Open Music</PushButton>}
            <PushButton variant="default" onClick={() => void startScan()}>{state === "failed" ? "Scan Again" : "Scan Library"}</PushButton>
          </div>
        </main>
      )}

      <footer className="status-bar" aria-live="polite">{statusContent}</footer>

      {menu && <Menu
        entries={menuEntries(menu.ids, menu.source)}
        x={menu.x}
        y={menu.y}
        label={menu.source === "action" ? "Action" : "Song"}
        initial={menu.source === "action" ? "none" : "none"}
        onClose={() => setMenu(null)}
        returnFocus={() => menu.source === "action" ? actionRef.current : document.querySelector<HTMLElement>(".table-scroll")}
      />}

      {confirmPlan && (
        <AlertSheet
          title={`Apply changes to ${plural(confirmPlan.readyTrackCount, "song")}?`}
          onCancel={() => setConfirmPlan(null)}
          buttons={[
            { label: "Cancel", isDefault: true, onClick: () => setConfirmPlan(null) },
            { label: "Apply", disabled: confirmPlan.readyTrackCount === 0, onClick: () => void applyChanges(confirmPlan) },
          ]}
        >
          <p>Song and album names will change in Music. You can restore them from History.</p>
          {confirmPlan.manuallyApprovedCount > 0 && <p>{plural(confirmPlan.manuallyApprovedCount, "checked song")} {confirmPlan.manuallyApprovedCount === 1 ? "needs" : "need"} review. Applying approves the change shown.</p>}
          {confirmPlan.deferredAlbumCount > 0 && <p>{plural(confirmPlan.deferredAlbumCount, "album change")} {confirmPlan.deferredAlbumCount === 1 ? "is" : "are"} left out because not every song on the album is checked.</p>}
        </AlertSheet>
      )}

      {alert && (
        <AlertSheet title={alert.title} onCancel={() => setAlert(null)} buttons={alert.buttons}>
          {alert.message && <p>{alert.message}</p>}
          {alert.issues?.length ? <ul>{alert.issues.map((issue, index) => <li key={`${issue.code}-${index}`}>{issue.message}{issue.persistentIds.length ? ` (${plural(issue.persistentIds.length, "song")})` : ""}</li>)}</ul> : null}
        </AlertSheet>
      )}
    </div>
  );
}
