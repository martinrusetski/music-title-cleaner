import { useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { useInterface } from "./appearance";
import { AquaSkin } from "./controls";

export function Progress(props: ComponentProps<"progress">) {
  const { classic } = useInterface();
  const root = useRef<HTMLSpanElement>(null);
  const [tiles, setTiles] = useState(12);
  useLayoutEffect(() => {
    if (!classic || !root.current) return;
    const update = () => setTiles(Math.ceil(root.current!.clientWidth / 32) + 2);
    update();
    const observer = new ResizeObserver(update); observer.observe(root.current);
    return () => observer.disconnect();
  }, [classic]);
  if (!classic) return <progress {...props} />;
  const determinate = props.value !== undefined;
  const ratio = Math.max(0, Math.min(1, Number(props.value ?? 0) / (Number(props.max) || 1)));
  return <span ref={root} className="aqua-progress">
    <AquaSkin material="progress" />
    <progress {...props} />
    {(ratio > 0 || !determinate) && <span aria-hidden="true" className={`aqua-progress-fill${determinate ? "" : " is-indeterminate"}`} style={{ width: determinate ? `calc((100% - 2px) * ${ratio})` : "calc(100% - 2px)" }}>
      <span className="aqua-progress-pattern">{Array.from({ length: tiles }, (_, i) => <span className="aqua-progress-tile" key={i} />)}</span>
    </span>}
  </span>;
}
