import { useLayoutEffect, useRef, type RefObject } from "react";

export type MenuOpening = "mouse" | "first" | "last";

export function useCommandMenu(open: boolean, ref: RefObject<HTMLDivElement | null>, onClose: () => void, opener: () => HTMLElement | null, opening: MenuOpening) {
  const latest = useRef({ onClose, opener }); latest.current = { onClose, opener };
  useLayoutEffect(() => {
    if (!open || !ref.current) return;
    const menu = ref.current;
    const items = () => [...menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].filter(item => !item.disabled);
    const close = (restore: boolean) => {
      latest.current.onClose();
      if (restore) latest.current.opener()?.focus({ preventScroll: true });
    };
    if (opening === "mouse") menu.focus({ preventScroll: true });
    else (items().at(opening === "last" ? -1 : 0) ?? menu).focus({ preventScroll: true });
    const keyboard = (event: KeyboardEvent) => {
      if (["Escape", "Tab"].includes(event.key)) {
        event.preventDefault(); event.stopPropagation(); close(true);
      } else if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
        event.preventDefault(); event.stopPropagation();
        const buttons = items(), index = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : index < 0 ? (event.key === "ArrowDown" ? 0 : buttons.length - 1) : (index + (event.key === "ArrowDown" ? 1 : buttons.length - 1)) % buttons.length;
        buttons[next]?.focus();
      }
    };
    const pointer = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const command = (event.target as HTMLElement).closest<HTMLButtonElement>('[role="menuitem"]');
      (command && !command.disabled ? command : menu).focus({ preventScroll: true });
    };
    const leave = () => menu.focus({ preventScroll: true });
    const outside = (event: PointerEvent) => {
      const trigger = latest.current.opener();
      if (!menu.contains(event.target as Node) && !(trigger?.hasAttribute("aria-haspopup") && trigger.contains(event.target as Node))) close(false);
    };
    const command = (event: MouseEvent) => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[role="menuitem"]');
      if (button && !button.disabled) close(true);
    };
    menu.addEventListener("keydown", keyboard); menu.addEventListener("pointermove", pointer);
    menu.addEventListener("pointerleave", leave); menu.addEventListener("click", command);
    document.addEventListener("pointerdown", outside);
    return () => {
      menu.removeEventListener("keydown", keyboard); menu.removeEventListener("pointermove", pointer);
      menu.removeEventListener("pointerleave", leave); menu.removeEventListener("click", command);
      document.removeEventListener("pointerdown", outside);
    };
  }, [open, opening, ref]);
}
