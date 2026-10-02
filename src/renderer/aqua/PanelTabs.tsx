import { useId, useRef, type ReactNode } from "react";
import { Button } from "./controls";

export function PanelTabs({ label, panes, value, onChange }: {
  label: string;
  panes: { id: string; label: string; content: ReactNode }[];
  value: string;
  onChange(value: string): void;
}) {
  const baseId = useId();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  return <div className="aqua-panel-view">
    <div className="aqua-panel-tabs" role="tablist" aria-label={label}>
      {panes.map((pane, index) => <Button key={pane.id} ref={(button) => { tabs.current[index] = button; }}
        className="button" material="tab" role="tab" id={`${baseId}-${pane.id}-tab`}
        aria-controls={`${baseId}-${pane.id}-panel`} aria-selected={pane.id === value}
        tabIndex={pane.id === value ? 0 : -1} onClick={() => onChange(pane.id)}
        onKeyDown={(event) => {
          let next: number;
          if (event.key === "ArrowRight") next = (index + 1) % panes.length;
          else if (event.key === "ArrowLeft") next = (index - 1 + panes.length) % panes.length;
          else if (event.key === "Home") next = 0;
          else if (event.key === "End") next = panes.length - 1;
          else return;
          event.preventDefault();
          onChange(panes[next].id);
          tabs.current[next]?.focus();
        }}>{pane.label}</Button>)}
    </div>
    <div className="aqua-panel-body">
      {panes.map((pane) => <section key={pane.id} role="tabpanel" id={`${baseId}-${pane.id}-panel`}
        aria-labelledby={`${baseId}-${pane.id}-tab`} hidden={pane.id !== value} tabIndex={0}>
        {pane.content}
      </section>)}
    </div>
  </div>;
}
