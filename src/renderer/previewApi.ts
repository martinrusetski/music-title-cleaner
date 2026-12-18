// Development-only fixture for `?preview=ui`. It never invokes the Music bridge.
// Songs are the fictional examples from the Figma mockup. Add `&empty` to start without a scan, `&slow` for a long Update Library,
// and `&songs=infamous` for the README screenshot's real songs with made-up labels.
import type { MusicNormalizerApi, SongInfoAction, SongInfoView } from "../shared/api";
import type { HistoryBatch, HistoryOperation, WriterProgress } from "../shared/history";
import type { MusicScan, MusicTrackRecord, ScanProgress } from "../music/types";

const mockupAlbums: [string, string, string, string[]][] = [
  ["June Meridian", "Paper Satellites (Deluxe Edition)", "subscription", ["Northern Lights (2016 Remaster)", "A Place to Begin (2016 Remaster)", "The Long Way Home (2016 Remaster)", "Low Tide (2016 Remaster)", "Summer Without End (2016 Remaster)", "Window Seat (2016 Remaster)"]],
  ["Rowan & The Pines", "First Light", "subscription", ["East of the Morning (Deluxe / Studio Session)", "A Map of Nowhere (Deluxe / Studio Session)"]],
  ["Rowan & The Pines", "First Light (Special Edition)", "subscription", ["June Again"]],
  ["The North Line", "After the Rain (Expanded Edition)", "matched", ["A Quiet Kind of Blue", "Saltwater (Live)", "Small Hours (Acoustic)", "Tidal Memory"]],
  ["Sea Glass", "Harbour Lights (25th Anniversary Edition)", "purchased", ["Lanterns", "Undertow (Remastered 2015)", "Coastline", "Night Ferry (Bonus Track)"]],
  ["The Arcades", "Second Nature", "uploaded", ["Paper Planes (Mono / Deluxe)", "Another Season (Mono / Deluxe)"]],
  ["Halden", "Night Signals (Deluxe Edition)", "no longer available", ["Blue Hour (2019 Remaster)", "Streetlight Hymn (2019 Remaster)"]],
  ["Lena Vale", "Open Windows", "subscription", ["Sunroom (2021 Remaster)", "Something Like Spring (2021 Remaster)", "Slow Motion (Demo) [2021 Remaster]"]],
];
const infamousAlbums: [string, string, string, string[]][] = [
  ["Nickelback", "All the Right Reasons (Deluxe Edition)", "subscription", ["Photograph (2015 Remaster)", "Rockstar (2015 Remaster)", "Far Away (2015 Remaster)"]],
  ["Starship", "Knee Deep in the Hoopla (Expanded Edition)", "subscription", ["We Built This City (2011 Remaster)"]],
  ["Limp Bizkit", "Chocolate Starfish and the Hot Dog Flavored Water (Expanded Edition)", "subscription", ["Rollin' (Air Raid Vehicle) (2016 Remaster)", "Nookie (2016 Remaster)"]],
  ["Metallica", "St. Anger (Deluxe Edition)", "purchased", ["St. Anger (2024 Remaster)", "Frantic (2024 Remaster)"]],
  ["Lou Reed & Metallica", "Lulu (Collector’s Edition)", "purchased", ["The View", "Pumping Blood"]],
  ["Crazy Frog", "Crazy Hits (25th Anniversary Edition)", "subscription", ["Axel F (Remastered 2015)", "Popcorn (Bonus Track)"]],
  ["William Shatner", "The Transformed Man (Expanded Edition)", "matched", ["Lucy in the Sky with Diamonds (2004 Remaster)", "Mr. Tambourine Man (2004 Remaster)"]],
  ["Vanilla Ice", "To the Extreme (Expanded Edition)", "matched", ["Ice Ice Baby (Radio Edit) [2019 Remaster]"]],
  ["Lou Bega", "A Little Bit of Mambo (Deluxe Edition)", "uploaded", ["Mambo No. 5 (A Little Bit of...) [2019 Remaster]"]],
  ["Aqua", "Aquarium", "subscription", ["Barbie Girl (Deluxe / Club Mix)"]],
  ["Baha Men", "Who Let the Dogs Out", "subscription", ["Who Let the Dogs Out (Deluxe / Radio Edit)"]],
  ["Black Eyed Peas", "Monkey Business", "subscription", ["My Humps (Mono / Deluxe)"]],
  ["Billy Ray Cyrus", "Some Gave All", "purchased", ["Achy Breaky Heart (Deluxe / Line Dance Mix)"]],
  ["Kevin Federline", "Playing with Fire (Deluxe Edition)", "no longer available", ["Lose Control (2019 Remaster)", "Playing with Fire (2019 Remaster)"]],
];
const albums = new URLSearchParams(window.location.search).get("songs") === "infamous" ? infamousAlbums : mockupAlbums;
const extra = new URLSearchParams(window.location.search).has("many")
  ? [["The Long Hall", "Archive Sessions (Deluxe Edition)", "subscription", Array.from({ length: 400 }, (_, index) => `Session ${index + 1} (Remastered)`)] as [string, string, string, string[]]]
  : [];
let counter = 0;
const tracks: MusicTrackRecord[] = [...albums, ...extra].flatMap(([artist, album, cloudStatus, names]) => names.map((name, index) => ({
  persistentId: `PREVIEW-${counter}`, databaseId: String(counter++), name, album, artist, albumArtist: artist,
  cloudStatus, trackClass: "file", mediaKind: "song", releaseDate: null, sortName: null, sortAlbum: null,
  trackNumber: index + 1, discNumber: 1, trackCount: names.length, discCount: 1, duration: 210, compilation: false, hasLocation: true,
})));
let scan: MusicScan = { libraryId: "UI-PREVIEW", scannedAt: "2026-11-15T10:00:00Z", tracks };

const operation = (batch: string, index: number, track: MusicTrackRecord, intended: string, extraFields: Partial<HistoryOperation> = {}): HistoryOperation => ({
  id: `${batch}-OP-${index}`, persistentId: track.persistentId!, artist: track.artist!, albumArtist: track.albumArtist!, albumGroupId: track.album!,
  trackTitle: track.name!, trackAlbum: track.album!, field: "name", originalValue: track.name!, intendedValue: intended, status: "applied", ...extraFields,
});
const history: HistoryBatch[] = [
  { version: 1, id: "PREVIEW-BATCH-1", libraryId: "UI-PREVIEW", createdAt: new Date(Date.now() - 3_600_000).toISOString(), updatedAt: new Date().toISOString(), status: "completed",
    operations: tracks.slice(0, 6).map((track, index) => operation("B1", index, track, track.name!.replace(" (2016 Remaster)", ""))) },
  { version: 1, id: "PREVIEW-BATCH-2", libraryId: "UI-PREVIEW", createdAt: "2026-11-12T21:14:00Z", updatedAt: "2026-11-12T21:14:00Z", status: "restored",
    operations: tracks.slice(9, 13).map((track, index) => operation("B2", index, track, track.name!, { field: "album", originalValue: track.album!, intendedValue: "After the Rain", restoreStatus: "restored" })) },
];

type Listener<T> = (value: T) => void;
const scanListeners = new Set<Listener<ScanProgress>>();
const writerListeners = new Set<Listener<WriterProgress>>();
const subscribe = <T,>(set: Set<Listener<T>>) => (listener: Listener<T>) => { set.add(listener); return () => { set.delete(listener); }; };
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const blocked = async (): Promise<never> => { throw new Error("Music operations are disabled in the UI preview."); };
let stop = false;
let stopScan = false;

// Song Info opens as a popup; the two pages talk over a BroadcastChannel in place of the main process.
type SongInfoMessage = { type: "get" } | { type: "view"; view: SongInfoView } | { type: "action"; action: SongInfoAction } | { type: "closed" };
const songInfoChannel = new BroadcastChannel("preview-song-info");
const postSongInfo = (message: SongInfoMessage) => songInfoChannel.postMessage(message);
const onSongInfoMessage = (handler: (message: SongInfoMessage) => void) => {
  const listener = (event: MessageEvent<SongInfoMessage>) => handler(event.data);
  songInfoChannel.addEventListener("message", listener);
  return () => songInfoChannel.removeEventListener("message", listener);
};
let songInfoPopup: Window | null = null;
let songInfoView: SongInfoView | null = null;
let songInfoHiding = false;
onSongInfoMessage((message) => { if (message.type === "get" && songInfoView) postSongInfo({ type: "view", view: songInfoView }); });
if (new URLSearchParams(window.location.search).get("window") === "song-info") {
  window.addEventListener("pagehide", () => postSongInfo({ type: "closed" }));
}

export const previewApi: MusicNormalizerApi = {
  openSettings: async () => { window.open("/?preview=ui&window=settings", "settings", "width=460,height=292"); },
  windowControl: async (action) => { if (action === "close") window.close(); },
  getWindowState: async () => ({ focused: document.hasFocus(), maximized: false, minimizable: true, maximizable: true }),
  onWindowState: (listener) => {
    const onFocus = () => listener({ focused: true, maximized: false });
    const onBlur = () => listener({ focused: false, maximized: false });
    window.addEventListener("focus", onFocus);
    window.addEventListener("blur", onBlur);
    return () => { window.removeEventListener("focus", onFocus); window.removeEventListener("blur", onBlur); };
  },
  setInterfaceMenuState: async () => {}, onInterfaceCommand: () => () => {},
  isMusicRunning: async () => true, openMusic: blocked,
  loadCachedScan: async () => ({ ok: true, scan: new URLSearchParams(window.location.search).has("empty") ? null : scan }),
  scan: async () => {
    stopScan = false;
    const total = 8426;
    for (const stage of ["connecting", "reading", "checking", "preparing"] as const) {
      for (let step = 0; step <= 5; step += 1) {
        if (stopScan) return { ok: false, code: "canceled", message: "The scan was stopped." };
        scanListeners.forEach((listener) => listener({ stage, completed: stage === "connecting" ? 0 : Math.round(total * step / 5), total: stage === "connecting" ? 0 : total }));
        await wait(stage === "reading" ? 600 : 200);
      }
    }
    return { ok: true, scan };
  },
  refresh: async () => {
    stopScan = false;
    for (let step = 0; step < 8; step += 1) {
      if (stopScan) return { ok: false, code: "canceled", message: "The scan was stopped." };
      await wait(new URLSearchParams(window.location.search).has("slow") ? 1000 : 100);
    }
    return { ok: true, scan };
  },
  stopScan: async () => { stopScan = true; },
  onScanProgress: subscribe(scanListeners),
  onWriterProgress: subscribe(writerListeners),
  onSnapshotUpdated: () => () => {},
  exportPreview: async () => ({ ok: false, canceled: true }),
  apply: async (request) => {
    stop = false;
    const operations: HistoryOperation[] = request.tracks.flatMap((track, index) => [
      ...(track.title ? [{ field: "name" as const, change: track.title }] : []),
      ...(track.album ? [{ field: "album" as const, change: track.album }] : []),
    ].map(({ field, change }, fieldIndex) => ({
      id: `APPLY-${index}-${fieldIndex}`, persistentId: track.persistentId, artist: track.artist, albumArtist: track.albumArtist, albumGroupId: track.albumGroupId,
      trackTitle: track.currentTitle, trackAlbum: track.currentAlbum, field, originalValue: change.original, intendedValue: change.intended, status: "pending" as const,
    })));
    const size = 2;
    const ids = (start: number) => [...new Set(operations.slice(start, start + size).map((item) => item.persistentId))];
    writerListeners.forEach((listener) => listener({ phase: "applying", completed: 0, total: operations.length, active: ids(0) }));
    for (let offset = 0; offset < operations.length; offset += size) {
      if (stop) { operations.slice(offset).forEach((item) => { item.status = "skipped"; }); break; }
      await wait(900);
      const chunk = operations.slice(offset, offset + size);
      chunk.forEach((item, index) => {
        item.status = "applied";
        writerListeners.forEach((listener) => listener({ phase: "applying", completed: offset + index + 1, total: operations.length, done: [item.persistentId], active: offset + size < operations.length ? ids(offset + size) : [] }));
      });
    }
    const batch: HistoryBatch = { version: 1, id: `PREVIEW-${Date.now()}`, libraryId: request.libraryId, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
      status: operations.every((item) => item.status === "applied") ? "completed" : "partial", operations };
    history.unshift(batch);
    const applied = operations.filter((item) => item.status === "applied");
    scan = { ...scan, tracks: scan.tracks.map((track) => {
      const changes = applied.filter((item) => item.persistentId === track.persistentId);
      return changes.reduce((next, item) => item.field === "name" ? { ...next, name: item.intendedValue } : { ...next, album: item.intendedValue }, track);
    }) };
    return { ok: true, batch, snapshotUpdate: { libraryId: request.libraryId, operations: applied } };
  },
  stopApply: async () => { stop = true; },
  previewRestore: async (batchId) => {
    await wait(600);
    const batch = history.find((item) => item.id === batchId);
    if (!batch) return { ok: false, message: "This batch no longer exists." };
    return { ok: true, batchId, items: batch.operations.map((item, index) => ({ operationId: item.id, eligibility: item.restoreStatus === "restored" ? "already-restored" as const : index === 3 ? "changed-since-cleanup" as const : "ready" as const, message: "" })) };
  },
  restore: blocked,
  forgetHistory: async (batchId) => { const index = history.findIndex((item) => item.id === batchId); if (index >= 0) history.splice(index, 1); return { ok: true }; },
  listHistory: async () => history,
  openHistory: async () => { window.open("/?preview=ui&window=history", "history", "width=720,height=440"); },
  showSongInfo: async () => {
    if (!songInfoPopup || songInfoPopup.closed) songInfoPopup = window.open("/?preview=ui&window=song-info", "song-info", "popup,width=260,height=360");
  },
  hideSongInfo: async () => {
    songInfoHiding = true;
    songInfoPopup?.close();
    songInfoPopup = null;
    setTimeout(() => { songInfoHiding = false; }, 200);
  },
  updateSongInfo: async (view) => { songInfoView = view; postSongInfo({ type: "view", view }); },
  onSongInfoAction: (listener) => onSongInfoMessage((message) => { if (message.type === "action") listener(message.action); }),
  onSongInfoClosed: (listener) => onSongInfoMessage((message) => { if (message.type === "closed" && !songInfoHiding) listener(); }),
  getSongInfo: async () => new Promise((resolve) => {
    const stopListening = onSongInfoMessage((message) => { if (message.type === "view") { stopListening(); resolve(message.view); } });
    postSongInfo({ type: "get" });
  }),
  onSongInfoView: (listener) => onSongInfoMessage((message) => { if (message.type === "view") listener(message.view); }),
  songInfoAction: async (action) => postSongInfo({ type: "action", action }),
  resizeSongInfo: async (height) => { window.resizeTo(window.outerWidth, Math.round(height + window.outerHeight - window.innerHeight)); },
  getAboutInfo: async () => ({ name: "Music Title Cleaner", version: "0.1.0", build: "35", copyright: "© 2026 Martin Rusetski" }),
  openLink: async () => {},
  // `&updates` shows the Preferences row a packaged app has.
  getUpdateSettings: async () => ({ available: new URLSearchParams(window.location.search).has("updates"), automatic: true }),
  setAutomaticUpdates: async () => {},
};
