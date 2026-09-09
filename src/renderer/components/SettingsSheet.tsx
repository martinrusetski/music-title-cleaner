import { useEffect, useState } from "react";
import type { PreviewSettings } from "../viewTypes";

interface Props {
  open: boolean;
  value: PreviewSettings;
  ignoredCount: number;
  onClose(): void;
  onApply(value: PreviewSettings): void;
  onResetIgnored(): void;
}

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

export function SettingsSheet({ open, value, ignoredCount, onClose, onApply, onResetIgnored }: Props) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value, open]);
  if (!open) return null;

  const update = (key: keyof PreviewSettings, checked: boolean) => {
    setDraft((current) => ({ ...current, [key]: checked }));
  };

  return (
    <div className="sheet-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="settings-sheet" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <header><h2 id="settings-title">Cleanup Settings</h2><p>Choose what appears in the preview. Your Music library will not be changed.</p></header>

        <div className="settings-section">
          <h3>Fields</h3>
          <SettingRow label="Song names" detail="Example: Horizon (Deluxe) → Horizon" checked={draft.songNames} onChange={(checked) => update("songNames", checked)} />
          <SettingRow label="Album names" detail="Example: Blue (Expanded Edition) → Blue" checked={draft.albumNames} onChange={(checked) => update("albumNames", checked)} />
        </div>

        <div className="settings-section">
          <h3>Edition labels</h3>
          <SettingRow label="Deluxe" detail="Includes complete Edition and Version forms" checked={draft.deluxe} onChange={(checked) => update("deluxe", checked)} />
          <SettingRow label="Super Deluxe" detail="Example: Album [Super Deluxe Edition] → Album" checked={draft.superDeluxe} onChange={(checked) => update("superDeluxe", checked)} />
          <SettingRow label="Expanded" detail="Example: Album - Expanded Version → Album" checked={draft.expanded} onChange={(checked) => update("expanded", checked)} />
          <SettingRow label="Anniversary" detail="Includes numbered Anniversary Edition and Version forms" checked={draft.anniversary} onChange={(checked) => update("anniversary", checked)} />
          <SettingRow label="Reissue" detail="Includes Reissue forms with an optional year" checked={draft.reissue} onChange={(checked) => update("reissue", checked)} />
          <SettingRow label="Collector's Edition" detail="Includes straight and curly apostrophe forms" checked={draft.collectorsEdition} onChange={(checked) => update("collectorsEdition", checked)} />
          <SettingRow label="Bonus Track" detail="Includes Bonus Track and Bonus Tracks edition forms" checked={draft.bonusTrack} onChange={(checked) => update("bonusTrack", checked)} />
        </div>

        <div className="settings-section">
          <h3>Mastering labels</h3>
          <SettingRow label="Remaster" detail="Includes years, Digital Remaster, Remastered Version, and partial cleanup inside a larger label" checked={draft.remaster} onChange={(checked) => update("remaster", checked)} />
        </div>

        <div className="settings-section">
          <h3>Version labels</h3>
          <SettingRow label="Extended Version" detail="Removes the exact complete label but preserves named mixes and edits" checked={draft.extendedVersion} onChange={(checked) => update("extendedVersion", checked)} />
        </div>

        <div className="settings-section review-rules">
          <h3>Still flagged for review</h3>
          <p>Unrecognized mixed labels show a tentative deletion. Concrete album, title, or grouping conflicts also need review.</p>
        </div>

        <div className="settings-section">
          <h3>Ignored songs</h3>
          <div className="setting-action-row">
            <span className="setting-copy">
              <strong>{ignoredCount.toLocaleString()} ignored</strong>
              <small>Ignored songs stay out of the list after updates and restarts.</small>
            </span>
            <button
              className="button"
              disabled={ignoredCount === 0}
              onClick={() => {
                if (window.confirm(`Show ${ignoredCount.toLocaleString()} ignored song${ignoredCount === 1 ? "" : "s"} in the list again?`)) onResetIgnored();
              }}
            >Reset Ignored Songs</button>
          </div>
        </div>

        <footer>
          <button className="button" onClick={onClose}>Cancel</button>
          <button className="button primary" onClick={() => onApply(draft)}>Update Preview</button>
        </footer>
      </section>
    </div>
  );
}
