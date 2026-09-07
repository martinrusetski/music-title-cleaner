import { useEffect, useState } from "react";
import type { PreviewSettings } from "../viewTypes";

interface Props {
  open: boolean;
  value: PreviewSettings;
  onClose(): void;
  onApply(value: PreviewSettings): void;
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

export function SettingsSheet({ open, value, onClose, onApply }: Props) {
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
          <h3>Remove automatically</h3>
          <SettingRow label="Deluxe" detail="Includes complete Edition and Version forms" checked={draft.deluxe} onChange={(checked) => update("deluxe", checked)} />
          <SettingRow label="Super Deluxe" detail="Example: Album [Super Deluxe Edition] → Album" checked={draft.superDeluxe} onChange={(checked) => update("superDeluxe", checked)} />
          <SettingRow label="Expanded" detail="Example: Album - Expanded Version → Album" checked={draft.expanded} onChange={(checked) => update("expanded", checked)} />
        </div>

        <div className="settings-section review-rules">
          <h3>Flag for review</h3>
          <p>Remastered, Anniversary, Reissue, Collector's Edition, Bonus Track, and ambiguous combinations stay unchanged until reviewed.</p>
        </div>

        <footer>
          <button className="button" onClick={onClose}>Cancel</button>
          <button className="button primary" onClick={() => onApply(draft)}>Update Preview</button>
        </footer>
      </section>
    </div>
  );
}
