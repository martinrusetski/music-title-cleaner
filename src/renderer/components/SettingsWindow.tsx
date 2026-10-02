import { Button, WindowChrome } from "../aqua/controls";
import { useEffect, useState } from "react";
import type { PreviewSettings } from "../viewTypes";
import { useInterface } from "../aqua/appearance";
import { AquaSkin } from "../aqua/controls";
import { PanelTabs } from "../aqua/PanelTabs";
import { loadPreviewSettings, savePreviewSettings } from "../settingsPersistence";
import { loadIgnoredTrackIds, saveIgnoredTrackIds } from "../ignoredSongsPersistence";


function SettingRow({
  label,
  detail,
  checked,
  onChange,
}: {
  label: string;
  detail: string;
  checked: boolean;
  onChange(checked: boolean): void;
}) {
  return (
    <label className="setting-row">
      <span className="setting-copy"><strong>{label}</strong><small>{detail}</small></span>
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
    </label>
  );
}

export function SettingsWindow() {
  const [value, setValue] = useState(() => loadPreviewSettings(window.localStorage));
  const [libraryId, setLibraryId] = useState("");
  const [ignoredCount, setIgnoredCount] = useState(0);
  const [error, setError] = useState("");
  const [pane, setPane] = useState("general");
  const { preferences, setPreferences, saveError } = useInterface();
  useEffect(() => {
    document.title = "Settings";
    let cancelled = false;
    void window.musicNormalizer.loadCachedScan().then((result) => {
      if (cancelled || !result.ok || !result.scan) return;
      setLibraryId(result.scan.libraryId);
      setIgnoredCount(loadIgnoredTrackIds(window.localStorage, result.scan.libraryId).size);
    });
    return () => { cancelled = true; };
  }, []);
  useEffect(() => {
    const sync = () => {
      setValue(loadPreviewSettings(window.localStorage));
      if (libraryId) setIgnoredCount(loadIgnoredTrackIds(window.localStorage, libraryId).size);
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [libraryId]);
  const update = (key: keyof PreviewSettings, checked: boolean) => {
    const next = { ...value, [key]: checked };
    if (!savePreviewSettings(window.localStorage, next)) { setError("These settings could not be saved."); return; }
    setValue(next); setError("");
  };
  const resetIgnored = () => {
    if (!libraryId || !saveIgnoredTrackIds(window.localStorage, libraryId, new Set())) { setError("The ignore list could not be reset."); return; }
    setIgnoredCount(0); setError("");
  };

  return (
    <div className="settings-window"><WindowChrome />
      <header className="titlebar"><div className="drag-region" /><div className="window-title">Settings</div></header>
      <main className="settings-sheet settings-content" aria-label="Settings">
        <PanelTabs label="Settings panes" value={pane} onChange={setPane} panes={[
          { id: "general", label: "General", content: <>
          <div className="settings-section interface-settings">
          <h3>Interface</h3>
          <label className="appearance-row">Style
            <span className="aqua-select"><AquaSkin material="popup" /><select aria-label="Interface style" value={preferences.style} onChange={(event) => setPreferences({ ...preferences, style: event.target.value === "original" ? "original" : "classic" })}>
              <option value="classic">Classic Aqua</option><option value="original">Original UI</option>
            </select></span>
          </label>
          {preferences.style === "classic" && <label className="appearance-row">Appearance
            <span className="aqua-select"><AquaSkin material="popup" /><select aria-label="Appearance" value={preferences.appearance} onChange={(event) => setPreferences({ ...preferences, appearance: event.target.value as "system" | "light" | "dark" })}>
              <option value="system">Follow System</option><option value="light">Light Aqua</option><option value="dark">Dark Aqua</option>
            </select></span>
          </label>}
        </div>

        <div className="settings-section">
          <h3>Fields</h3>
          <SettingRow label="Song names" detail="Example: Horizon (Deluxe) → Horizon" checked={value.songNames} onChange={(checked) => update("songNames", checked)} />
          <SettingRow label="Album names" detail="Example: Blue (Expanded Edition) → Blue" checked={value.albumNames} onChange={(checked) => update("albumNames", checked)} />
        </div>
          </> },
          { id: "editions", label: "Editions", content: <div className="settings-section">
          <h3>Remove edition labels</h3>
          <SettingRow label="Deluxe" detail="Includes complete Edition and Version forms" checked={value.deluxe} onChange={(checked) => update("deluxe", checked)} />
          <SettingRow label="Super Deluxe" detail="Example: Album [Super Deluxe Edition] → Album" checked={value.superDeluxe} onChange={(checked) => update("superDeluxe", checked)} />
          <SettingRow label="Expanded" detail="Example: Album - Expanded Version → Album" checked={value.expanded} onChange={(checked) => update("expanded", checked)} />
          <SettingRow label="Anniversary" detail="Includes numbered Anniversary Edition and Version forms" checked={value.anniversary} onChange={(checked) => update("anniversary", checked)} />
          <SettingRow label="Reissue" detail="Includes Reissue forms with an optional year" checked={value.reissue} onChange={(checked) => update("reissue", checked)} />
          <SettingRow label="Collector's Edition" detail="Includes straight and curly apostrophe forms" checked={value.collectorsEdition} onChange={(checked) => update("collectorsEdition", checked)} />
          <SettingRow label="Bonus Track" detail="Includes Bonus Track and Bonus Tracks edition forms" checked={value.bonusTrack} onChange={(checked) => update("bonusTrack", checked)} />
          </div> },
          { id: "versions", label: "Versions", content: <>
        <div className="settings-section">
          <h3>Mastering labels</h3>
          <SettingRow label="Remaster" detail="Includes years, Digital Remaster, Remastered Version, and partial cleanup inside a larger label" checked={value.remaster} onChange={(checked) => update("remaster", checked)} />
        </div>

        <div className="settings-section">
          <h3>Version labels</h3>
          <SettingRow label="Extended Version" detail="Removes the exact complete label but preserves named mixes and edits" checked={value.extendedVersion} onChange={(checked) => update("extendedVersion", checked)} />
        </div>

        <div className="settings-section review-rules">
          <h3>Still flagged for review</h3>
          <p>Unrecognized mixed labels show a tentative deletion. Concrete album, title, or grouping conflicts also need review.</p>
        </div>
          </> },
          { id: "library", label: "Library", content: <div className="settings-section">
          <h3>Ignored songs</h3>
          <div className="setting-action-row">
            <span className="setting-copy">
              <strong>{ignoredCount.toLocaleString()} ignored</strong>
              <small>Ignored songs stay out of the list after updates and restarts.</small>
            </span>
            <Button
              className="button"
              disabled={ignoredCount === 0}
              onClick={() => {
                if (window.confirm(`Show ${ignoredCount.toLocaleString()} ignored song${ignoredCount === 1 ? "" : "s"} in the list again?`)) resetIgnored();
              }}
            >Reset Ignored Songs</Button>
          </div>
          </div> },
        ]} />
        <div className="settings-note">
          <p>Changes update the preview automatically. Your Music library will not be changed.</p>
          {(saveError || error) && <p role="status">{saveError || error}</p>}
        </div>
      </main>
    </div>
  );
}
