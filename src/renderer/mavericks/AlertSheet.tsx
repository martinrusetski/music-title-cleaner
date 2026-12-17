import { useRef, type ReactNode } from "react";
import { PushButton, useModalFocus } from "./controls";

export interface SheetButton { label: string; isDefault?: boolean; disabled?: boolean; onClick(): void }

/** Alert attached below the toolbar (frame 04). Escape cancels; Return activates the default button. */
export function AlertSheet({ title, children, buttons, onCancel, top = 55 }: {
  title: string;
  children?: ReactNode;
  buttons: SheetButton[];
  onCancel(): void;
  top?: number;
}) {
  const defaultRef = useRef<HTMLButtonElement>(null);
  const firstRef = useRef<HTMLButtonElement>(null);
  const ref = useModalFocus(true, () => defaultRef.current ?? firstRef.current);
  return (
    <div className="sheet-layer" style={{ top }}>
      <div
        ref={ref}
        className="sheet"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="sheet-title"
        onKeyDown={(event) => {
          if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onCancel(); }
          else if (event.key === "Enter" && !(event.target instanceof HTMLButtonElement)) {
            event.preventDefault();
            buttons.find((button) => button.isDefault && !button.disabled)?.onClick();
          }
        }}
      >
        <div className="alert">
          <div className="alert-icon" aria-hidden="true" />
          <div className="alert-text">
            <h2 id="sheet-title">{title}</h2>
            {children}
          </div>
        </div>
        <div className="alert-buttons">
          {buttons.map((button, index) => (
            <PushButton
              key={button.label}
              ref={button.isDefault ? defaultRef : index === 0 ? firstRef : undefined}
              variant={button.isDefault ? "default" : "normal"}
              disabled={button.disabled}
              onClick={button.onClick}
            >{button.label}</PushButton>
          ))}
        </div>
      </div>
    </div>
  );
}
