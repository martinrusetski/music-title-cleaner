import { useEffect, useLayoutEffect, useRef, useState, type ComponentPropsWithRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

/** Mavericks title bar (and optional unified toolbar) with renderer-drawn traffic lights. */
export function WindowChrome({ title, toolbar, titleOnly = false, canMinimize = true, canZoom = true }: {
  title: string;
  toolbar?: ReactNode;
  titleOnly?: boolean;
  canMinimize?: boolean;
  canZoom?: boolean;
}) {
  return (
    <header
      className={`chrome${titleOnly ? " title-only" : ""}`}
      onDoubleClick={(event) => { if (!(event.target as HTMLElement).closest("button, input, .traffic-lights")) void window.musicNormalizer.windowControl("title-double-click"); }}
    >
      <div className="traffic-lights" role="group" aria-label="Window controls">
        <button className="traffic-light" data-action="close" aria-label="Close" onClick={() => void window.musicNormalizer.windowControl("close")} />
        <button className="traffic-light" data-action="minimize" aria-label="Minimize" disabled={!canMinimize} onClick={() => void window.musicNormalizer.windowControl("minimize")} />
        <button className="traffic-light" data-action="zoom" aria-label="Zoom" disabled={!canZoom} onClick={() => void window.musicNormalizer.windowControl("zoom")} />
      </div>
      <div className="chrome-title">{title}</div>
      {toolbar && <div className="toolbar" role="toolbar" aria-label="Toolbar">{toolbar}</div>}
    </header>
  );
}

export function Checkbox({ checked, disabled = false, onChange, label, small = false, ariaLabel, tabIndex }: {
  checked: boolean | "mixed";
  disabled?: boolean;
  onChange(next: boolean): void;
  label?: ReactNode;
  small?: boolean;
  ariaLabel?: string;
  tabIndex?: number;
}) {
  const state = checked === "mixed" ? "mixed" : checked ? "yes" : "no";
  return (
    <span
      className={`checkbox${small ? " small" : ""}`}
      role="checkbox"
      aria-checked={checked === "mixed" ? "mixed" : checked}
      aria-disabled={disabled || undefined}
      aria-label={ariaLabel}
      tabIndex={disabled ? -1 : tabIndex ?? 0}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => { event.stopPropagation(); if (!disabled) onChange(checked !== true); }}
      onKeyDown={(event) => {
        if (event.key === " " && !disabled) { event.preventDefault(); event.stopPropagation(); onChange(checked !== true); }
      }}
    >
      <span className="checkbox-box" data-checked={state} />
      {label && <span className="checkbox-label">{label}</span>}
    </span>
  );
}

export function PushButton({ variant = "normal", size = "regular", className = "", ...props }: ComponentPropsWithRef<"button"> & {
  variant?: "normal" | "default";
  size?: "regular" | "small" | "mini";
}) {
  return <button type="button" {...props} className={`push${variant === "default" ? " default" : ""}${size !== "regular" ? ` ${size}` : ""} ${className}`.trim()} />;
}

export function Spinner({ label }: { label?: string }) {
  return <span className="spinner" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} />;
}

export function ProgressBar({ value, max, label }: { value?: number; max: number; label: string }) {
  const determinate = value !== undefined && max > 0;
  const fraction = determinate ? Math.max(0, Math.min(1, value / max)) : 0;
  return (
    <div className={`progress${determinate ? "" : " indeterminate"}`} role="progressbar" aria-label={label}
      aria-valuemin={0} aria-valuemax={determinate ? max : undefined} aria-valuenow={determinate ? value : undefined}>
      {determinate && <div className="progress-fill" style={{ width: `calc(${fraction} * (100% - 2px))` }} />}
    </div>
  );
}

export type MenuEntry = "separator" | { label: string; shortcut?: string; disabled?: boolean; onSelect(): void };

/** A Mavericks pop-up menu: keyboard navigable, dismissed by Escape, outside clicks or a choice. */
export function Menu({ entries, x, y, label, onClose, returnFocus, initial = "none" }: {
  entries: MenuEntry[];
  x: number;
  y: number;
  label: string;
  onClose(): void;
  returnFocus?: () => HTMLElement | null | undefined;
  initial?: "none" | "first";
}) {
  const ref = useRef<HTMLDivElement>(null);
  const enabled = entries.map((entry, index) => entry !== "separator" && !entry.disabled ? index : -1).filter((index) => index >= 0);
  const [active, setActive] = useState<number>(initial === "first" ? enabled[0] ?? -1 : -1);
  const [position, setPosition] = useState({ left: x, top: y });

  useLayoutEffect(() => {
    const menu = ref.current;
    if (!menu) return;
    const bounds = menu.getBoundingClientRect();
    setPosition({
      left: Math.max(6, Math.min(x, window.innerWidth - bounds.width - 6)),
      top: Math.max(6, Math.min(y, window.innerHeight - bounds.height - 6)),
    });
    menu.focus();
  }, [x, y]);

  // Drag regions swallow clicks before the page sees them, so they are switched off while a menu is open.
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("menu-open");
    return () => root.classList.remove("menu-open");
  }, []);

  useEffect(() => {
    const close = () => { onClose(); returnFocus?.()?.focus(); };
    // The trigger button toggles the menu itself, so a press on it is not an outside click.
    const onPointer = (event: PointerEvent) => {
      const target = event.target as HTMLElement;
      if (!ref.current?.contains(target) && !target.closest?.("[data-menu-trigger]")) onClose();
    };
    window.addEventListener("pointerdown", onPointer, true);
    window.addEventListener("blur", close);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("pointerdown", onPointer, true);
      window.removeEventListener("blur", close);
      window.removeEventListener("resize", close);
    };
  }, [onClose, returnFocus]);

  const choose = (index: number) => {
    const entry = entries[index];
    if (!entry || entry === "separator" || entry.disabled) return;
    onClose();
    returnFocus?.()?.focus();
    entry.onSelect();
  };

  return createPortal(
    <div
      ref={ref}
      className="menu"
      role="menu"
      aria-label={label}
      tabIndex={-1}
      style={position}
      onKeyDown={(event) => {
        if (event.key === "Escape" || event.key === "Tab") { event.preventDefault(); onClose(); returnFocus?.()?.focus(); }
        else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          if (!enabled.length) return;
          const current = enabled.indexOf(active);
          const next = event.key === "ArrowDown"
            ? enabled[current < 0 ? 0 : (current + 1) % enabled.length]
            : enabled[current < 0 ? enabled.length - 1 : (current - 1 + enabled.length) % enabled.length];
          setActive(next);
        } else if ((event.key === "Enter" || event.key === " ") && active >= 0) { event.preventDefault(); choose(active); }
      }}
    >
      {entries.map((entry, index) => entry === "separator"
        ? <div key={`separator-${index}`} className="menu-separator" role="separator" />
        : (
          <div
            key={entry.label}
            className={`menu-item${index === active ? " highlighted" : ""}`}
            role="menuitem"
            aria-disabled={entry.disabled || undefined}
            onPointerEnter={() => setActive(entry.disabled ? -1 : index)}
            onPointerLeave={() => setActive(-1)}
            onPointerUp={() => choose(index)}
          >
            <span>{entry.label}</span>
            {entry.shortcut && <span className="shortcut">{entry.shortcut}</span>}
          </div>
        ))}
    </div>,
    document.body,
  );
}

/** Moves focus into a modal surface, keeps Tab inside it and restores the previous focus on close. */
export function useModalFocus(open: boolean, initial: () => HTMLElement | null | undefined) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    requestAnimationFrame(() => initial()?.focus());
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || !ref.current) return;
      const focusable = [...ref.current.querySelectorAll<HTMLElement>("button:not(:disabled), [tabindex='0']")];
      if (!focusable.length) return;
      const index = focusable.indexOf(document.activeElement as HTMLElement);
      event.preventDefault();
      focusable[(index + (event.shiftKey ? -1 : 1) + focusable.length) % focusable.length].focus();
    };
    window.addEventListener("keydown", onKey, true);
    return () => { window.removeEventListener("keydown", onKey, true); previous?.focus?.(); };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  return ref;
}
