import { useEffect, useState } from "react";
import type { UpdateSettings } from "../../shared/api";
import { loadPreviewSettings, savePreviewSettings } from "../settingsPersistence";
import type { PreviewSettings } from "../viewTypes";
import { Checkbox, WindowChrome } from "./controls";
import { useTheme, type Appearance } from "./theme";

const LEFT: [keyof PreviewSettings, string][] = [["deluxe", "Deluxe"], ["superDeluxe", "Super Deluxe"], ["expanded", "Expanded"], ["anniversary", "Anniversary"], ["reissue", "Reissue"]];
const RIGHT: [keyof PreviewSettings, string][] = [["collectorsEdition", "Collector’s Edition"], ["bonusTrack", "Bonus Track"], ["remaster", "Remastered"], ["extendedVersion", "Extended Version"]];

/** Single non-resizable Preferences pane (frame 09). Changes apply immediately. */
export function PreferencesWindow() {
  const [value, setValue] = useState(() => loadPreviewSettings(window.localStorage));
  const [error, setError] = useState("");
  const [updates, setUpdates] = useState<UpdateSettings | null>(null);
  const { appearance, setAppearance, saveError } = useTheme();

  useEffect(() => {
    document.title = "Preferences";
    const sync = () => setValue(loadPreviewSettings(window.localStorage));
    window.addEventListener("storage", sync);
    let cancelled = false;
    void window.musicNormalizer.getUpdateSettings().then((value) => { if (!cancelled) setUpdates(value); });
    return () => { cancelled = true; window.removeEventListener("storage", sync); };
  }, []);

  const setAutomaticUpdates = (automatic: boolean) => {
    setUpdates((current) => current && { ...current, automatic });
    void window.musicNormalizer.setAutomaticUpdates(automatic);
  };

  const update = (key: keyof PreviewSettings, checked: boolean) => {
    const next = { ...value, [key]: checked };
    if (!savePreviewSettings(window.localStorage, next)) { setError("This preference could not be saved."); return; }
    setValue(next); setError("");
  };
  const box = ([key, label]: [keyof PreviewSettings, string]) => <Checkbox key={key} checked={value[key]} label={label} onChange={(checked) => update(key, checked)} />;

  return (
    <div className="window preferences">
      <WindowChrome title="Preferences" titleOnly canMinimize={false} canZoom={false} />
      <form onSubmit={(event) => event.preventDefault()}>
        <div className="pref-row">
          <span className="pref-label">Clean up:</span>
          <div className="pref-fields">{box(["songNames", "Song names"])}{box(["albumNames", "Album names"])}</div>
        </div>
        <div className="pref-separator" role="separator" />
        <div className="pref-row">
          <span className="pref-label">Remove:</span>
          <div className="pref-columns" style={{ gridAutoFlow: "column", gridTemplateRows: `repeat(${LEFT.length}, 18px)` }}>
            {LEFT.map(box)}
            {RIGHT.map(box)}
          </div>
        </div>
        <div className="pref-separator" role="separator" />
        <div className="pref-row popup-row">
          <label className="pref-label" htmlFor="appearance">Appearance:</label>
          <select id="appearance" className="popup" value={appearance} onChange={(event) => setAppearance(event.target.value as Appearance)}>
            <option value="system">Follow System</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </div>
        {updates?.available && <>
          <div className="pref-separator" role="separator" />
          <div className="pref-row">
            <span className="pref-label">Updates:</span>
            <div className="pref-fields"><Checkbox checked={updates.automatic} label="Check automatically" onChange={setAutomaticUpdates} /></div>
          </div>
        </>}
        {(error || saveError) && <p className="pref-error" role="status">{error || saveError}</p>}
      </form>
    </div>
  );
}
