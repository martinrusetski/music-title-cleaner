import { useEffect, useRef } from "react";

export function useDialog(open: boolean, onClose: () => void, dismissible = true) {
  const ref = useRef<HTMLElement>(null);
  const close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    if (!open || !ref.current) return;
    const dialog = ref.current;
    const previous = document.activeElement as HTMLElement | null;
    const backdrop = dialog.parentElement!;
    const siblings = [...backdrop.parentElement!.children].filter((element) => element !== backdrop && element instanceof HTMLElement) as HTMLElement[];
    const prior = siblings.map((element) => element.inert);
    siblings.forEach((element) => { element.inert = true; });
    const focusables = () => [...dialog.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),[tabindex="0"]')].filter((element) => element.getClientRects().length > 0);
    (focusables()[0] ?? dialog).focus();
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.stopImmediatePropagation(); event.preventDefault(); if (dismissible) close.current(); }
      if (event.key !== "Tab") return;
      const items = focusables();
      const first = items[0], last = items.at(-1);
      if (!first) { event.preventDefault(); dialog.focus(); }
      else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", keyboard, true);
    return () => {
      document.removeEventListener("keydown", keyboard, true);
      siblings.forEach((element, index) => { element.inert = prior[index]; });
      if (previous?.isConnected) previous.focus();
    };
  }, [open, dismissible]);
  return ref;
}
