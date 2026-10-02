import { useLayoutEffect, useRef } from "react";

// A native HTML dialog supplies modality and focus containment in this renderer.
// Its transparent clipping layer begins at the parent's actual toolbar edge.
export function useAttachedSheet(open: boolean, onClose: () => void, dismissible: boolean) {
  const ref = useRef<HTMLDialogElement>(null);
  const latest = useRef({ onClose, dismissible }); latest.current = { onClose, dismissible };
  const requestClose = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    if (!open || !ref.current) return;
    const dialog = ref.current;
    const parent = dialog.parentElement!;
    const toolbar = parent.querySelector<HTMLElement>(":scope > .toolbar") ?? parent.querySelector<HTMLElement>(":scope > .titlebar")!;
    const surface = dialog.querySelector<HTMLElement>(".aqua-sheet-surface")!;
    const opener = document.activeElement as HTMLElement | null;
    let animation: Animation | undefined, closing = false, disposed = false;
    const position = () => {
      const frame = parent.getBoundingClientRect(), edge = toolbar.getBoundingClientRect();
      const style = getComputedStyle(parent);
      const left = frame.left + parseFloat(style.borderLeftWidth || "0");
      const right = frame.right - parseFloat(style.borderRightWidth || "0");
      const bottom = frame.bottom - parseFloat(style.borderBottomWidth || "0");
      Object.assign(dialog.style, { left: `${left}px`, top: `${edge.bottom}px`, width: `${right - left}px`, height: `${Math.max(0, bottom - edge.bottom)}px` });
    };
    const slide = (out = false) => {
      const current = getComputedStyle(surface).transform;
      animation?.cancel();
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return Promise.resolve();
      animation = surface.animate(out ? [{ transform: current }, { transform: "translateY(-100%)" }] : [{ transform: "translateY(-100%)" }, { transform: "translateY(0)" }], {
        duration: out ? 140 : 220, easing: out ? "ease-in" : "cubic-bezier(.2,.7,.2,1)", fill: "forwards",
      });
      return animation.finished.catch(() => {});
    };
    requestClose.current = () => {
      if (!latest.current.dismissible || closing) return;
      closing = true;
      void slide(true).then(() => { if (!disposed) latest.current.onClose(); });
    };
    const cancel = (event: Event) => { event.preventDefault(); requestClose.current(); };
    const keyboard = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      const controls = [...dialog.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),[tabindex="0"]')].filter(element => element.getClientRects().length > 0);
      const first = controls[0], last = controls.at(-1);
      if (!first) { event.preventDefault(); dialog.focus(); }
      else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    dialog.addEventListener("cancel", cancel);
    document.addEventListener("keydown", keyboard, true);
    position(); dialog.showModal(); void slide();
    const observer = new ResizeObserver(position); observer.observe(parent); observer.observe(toolbar);
    window.addEventListener("resize", position);
    return () => {
      disposed = true; animation?.cancel(); observer.disconnect();
      dialog.removeEventListener("cancel", cancel); document.removeEventListener("keydown", keyboard, true); window.removeEventListener("resize", position);
      if (dialog.open) dialog.close();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
      requestClose.current = () => {};
    };
  }, [open]);
  return { ref, close: () => requestClose.current() };
}
