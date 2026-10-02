import { useLayoutEffect, useRef, type ComponentPropsWithRef } from "react";
import { useInterface } from "./appearance";
import lion from "./artwork/reference/finder-lion.webp";
import pushNeutral from "./artwork/lion/push-neutral.svg";
import pushPrimary from "./artwork/lion/push-primary.svg";
import tabSelected from "./artwork/lion/panel-tab-selected.svg";
import tabNeutral from "./artwork/lion/panel-tab-neutral.svg";
import popup from "./artwork/lion/popup.svg";
import search from "./artwork/lion/search.svg";
import progressTrack from "./artwork/lion/progress-track.svg";

type Surface = { file: string; x: number; y: number; w: number; h: number; left: number; right: number; fill: number; fillWidth?: number; scale?: number; mirrorLeft?: boolean; mirrorRight?: boolean; outsetX?: number };
export type Material = "toolbar" | "segment" | "tab" | "push" | "primary" | "search" | "chrome" | "popup" | "progress";

function slice(surface: Surface, x: number, width: number) {
  const scale = surface.scale ?? 1;
  const cut = document.createElement("span"); cut.className = "aqua-cut";
  Object.assign(cut.style, { width: `${width * scale}px`, height: `${surface.h * scale}px` });
  const image = document.createElement("img"); image.alt = ""; image.src = surface.file;
  Object.assign(image.style, { left: `${-x * scale}px`, top: `${-surface.y * scale}px`, transform: `scale(${scale})` });
  cut.append(image); return cut;
}

export function AquaSkin({ material, selected = false }: { material: Material; selected?: boolean }) {
  const host = useRef<HTMLSpanElement>(null);
  const { classic } = useInterface();
  useLayoutEffect(() => {
    if (!classic || !host.current) return;
    const target = host.current;
    const paint = () => {
      const width = target.getBoundingClientRect().width;
      if (!width) return;
      let surface: Surface;
      if (material === "search") surface = { file: search, x: 0, y: 0, w: 154, h: 22, left: 20, right: 12, fill: 25 };
      else if (material === "chrome") surface = { file: lion, x: 910, y: 63, w: 8, h: 107, left: 0, right: 0, fill: 0, fillWidth: 8, scale: .5 };
      else if (material === "popup") surface = { file: popup, x: 0, y: 0, w: 157, h: 23, left: 7, right: 19, fill: 20, outsetX: 1 };
      else if (material === "progress") surface = { file: progressTrack, x: 0, y: 0, w: 345, h: 19, left: 4, right: 4, fill: 250 };
      else if (material === "tab") {
        const button = target.parentElement!;
        const first = !button.previousElementSibling, last = !button.nextElementSibling;
        surface = selected
          ? { file: tabSelected, x: 0, y: 0, w: 48, h: 21, left: first ? 6 : 1, right: last ? 6 : 1, fill: 12, mirrorLeft: !first, mirrorRight: last }
          : { file: tabNeutral, x: 1, y: 0, w: 55, h: 23, left: first ? 6 : 1, right: last ? 6 : 1, fill: 12, mirrorLeft: first, mirrorRight: !last };
      }
      else if (material === "push" || material === "primary") surface = { file: material === "primary" ? pushPrimary : pushNeutral, x: 0, y: 0, w: 86, h: 23, left: 7, right: 7, fill: 12, outsetX: 1 };
      else surface = material === "segment" && selected
        ? { file: lion, x: 292, y: 110, w: 60, h: 44, left: 10, right: 10, fill: 11, fillWidth: 2, scale: .5, mirrorRight: true }
        : { file: lion, x: 28, y: 110, w: 106, h: 44, left: 10, right: 10, fill: 40, fillWidth: 2, scale: .5 };
      if (material === "segment") {
        const button = target.parentElement!;
        surface.left = button.previousElementSibling ? 0 : surface.left;
        surface.right = button.nextElementSibling ? 0 : surface.right;
      }
      const scale = surface.scale ?? 1;
      const chromeScale = material === "chrome" ? target.getBoundingClientRect().height / (surface.h * scale) : 1;
      const paintedWidth = width + (surface.outsetX ?? 0) * 2;
      const middleWidth = surface.fillWidth ?? 1;
      const skin = document.createElement("span"); skin.className = "aqua-skin";
      Object.assign(skin.style, { left: `${-(surface.outsetX ?? 0)}px`, width: `${paintedWidth}px`, height: `${surface.h * scale * chromeScale}px` });
      const start = slice(surface, surface.mirrorLeft ? surface.x + surface.w - surface.left : surface.x, surface.left);
      const middle = slice(surface, surface.x + surface.fill, middleWidth);
      const end = slice(surface, surface.mirrorRight ? surface.x : surface.x + surface.w - surface.right, surface.right);
      const overlapLeft = surface.left ? Math.min(1, surface.left * scale) : 0;
      const overlapRight = surface.right ? Math.min(1, surface.right * scale) : 0;
      start.style.left = "0"; end.style.right = "0";
      if (surface.mirrorLeft) start.style.transform = "scaleX(-1)";
      if (surface.mirrorRight) end.style.transform = "scaleX(-1)";
      middle.style.left = `${surface.left * scale - overlapLeft}px`;
      middle.style.transformOrigin = "left top";
      middle.style.transform = `scale(${Math.max(0, paintedWidth - (surface.left + surface.right) * scale + overlapLeft + overlapRight) / (middleWidth * scale)}, ${chromeScale})`;
      skin.append(middle, start, end);
      if (material === "segment" && selected) {
        // Finder's selected interior joins have straight inset shading. These
        // strips retain that shading without reintroducing rounded end caps.
        const button = target.parentElement!;
        for (const edge of ["left", "right"] as const) {
          if (!(edge === "left" ? button.previousElementSibling : button.nextElementSibling)) continue;
          const join = slice({ ...surface, file: lion, y: 110, h: 44, scale: .5 }, 348, 4);
          join.style[edge] = "0";
          if (edge === "left") join.style.transform = "scaleX(-1)";
          skin.append(join);
        }
      }
      target.replaceChildren(skin);
    };
    paint();
    const observer = new ResizeObserver(paint); observer.observe(target);
    return () => { observer.disconnect(); target.replaceChildren(); };
  }, [classic, material, selected]);
  return classic ? <span ref={host} className={`aqua-art aqua-${material}`} aria-hidden="true" /> : null;
}

export function Button({ material, children, className = "", ...props }: ComponentPropsWithRef<"button"> & { material?: Material }) {
  const { classic } = useInterface();
  const kind = material ?? (className.includes("primary") ? "primary" : "push");
  return <button {...props} className={className} data-material={kind}>
    <AquaSkin material={kind} selected={props["aria-pressed"] === true || props["aria-pressed"] === "true" || props["aria-selected"] === true || props["aria-selected"] === "true"} />
    {classic ? <span className="aqua-label">{children}</span> : children}
  </button>;
}

export function WindowChrome() { return <div className="window-chrome" aria-hidden="true"><AquaSkin material="chrome" /></div>; }
