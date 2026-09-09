import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

const base = {
  width: 16,
  height: 16,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

export function SearchIcon(props: IconProps) {
  return <svg {...base} {...props}><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>;
}

export function SettingsIcon(props: IconProps) {
  return <svg {...base} {...props}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-2.83 2.83-.06-.06A1.7 1.7 0 0 0 15 19.37a1.7 1.7 0 0 0-1 .63 1.7 1.7 0 0 0-.37 1.08V21H9.63v-.08A1.7 1.7 0 0 0 8.6 19.4a1.7 1.7 0 0 0-1.88.34l-.06.06-2.83-2.83.06-.06A1.7 1.7 0 0 0 4.23 15a1.7 1.7 0 0 0-.63-1A1.7 1.7 0 0 0 2.52 13H2V9h.52A1.7 1.7 0 0 0 4.04 8a1.7 1.7 0 0 0-.34-1.88l-.06-.06 2.83-2.83.06.06A1.7 1.7 0 0 0 8.4 3.63 1.7 1.7 0 0 0 9.43 2H13v.52A1.7 1.7 0 0 0 14 4.04a1.7 1.7 0 0 0 1.88-.34l.06-.06 2.83 2.83-.06.06A1.7 1.7 0 0 0 19.37 8c.4.6 1.06.96 1.78.96H22v4h-.85c-.72 0-1.39.38-1.75 1.04Z" /></svg>;
}

export function RefreshIcon(props: IconProps) {
  return <svg {...base} {...props}><path d="M20 11a8 8 0 1 0-2.34 5.66" /><path d="M20 4v7h-7" /></svg>;
}

export function ChevronIcon(props: IconProps) {
  return <svg {...base} {...props}><path d="m9 18 6-6-6-6" /></svg>;
}

export function SortIcon(props: IconProps) {
  return <svg {...base} {...props}><path d="m8 10 4-4 4 4M16 14l-4 4-4-4" /></svg>;
}

export function CheckIcon(props: IconProps) {
  return <svg {...base} {...props}><circle cx="12" cy="12" r="9" fill="currentColor" stroke="none" /><path d="m8 12 2.5 2.5L16.5 8.5" stroke="white" strokeWidth="2" /></svg>;
}

export function WarningIcon(props: IconProps) {
  return <svg {...base} {...props}><path d="M10.3 3.9 2.2 18a2 2 0 0 0 1.73 3h16.14a2 2 0 0 0 1.73-3L13.7 3.9a2 2 0 0 0-3.4 0Z" fill="currentColor" stroke="none" /><path d="M12 9v4M12 17h.01" stroke="white" strokeWidth="2" /></svg>;
}

export function MinusIcon(props: IconProps) {
  return <svg {...base} {...props}><circle cx="12" cy="12" r="9" fill="currentColor" stroke="none" /><path d="M8 12h8" stroke="white" strokeWidth="2" /></svg>;
}

export function ExportIcon(props: IconProps) {
  return <svg {...base} {...props}><path d="M12 3v12m0 0 4-4m-4 4-4-4" /><path d="M5 15v5h14v-5" /></svg>;
}

export function HistoryIcon(props: IconProps) {
  return <svg {...base} {...props}><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></svg>;
}

export function ApplyIcon(props: IconProps) {
  return <svg {...base} {...props}><path d="M5 12.5 9.2 17 19 7" /></svg>;
}

export function CheckSquareIcon(props: IconProps) {
  return <svg {...base} {...props}><rect x="3.5" y="3.5" width="17" height="17" rx="3" /><path d="m7.5 12 3 3 6-6" /></svg>;
}

export function UncheckSquareIcon(props: IconProps) {
  return <svg {...base} {...props}><rect x="3.5" y="3.5" width="17" height="17" rx="3" /><path d="M8 12h8" /></svg>;
}

export function IgnoreIcon(props: IconProps) {
  return <svg {...base} {...props}><path d="M3 3l18 18" /><path d="M10.6 10.7a2 2 0 0 0 2.7 2.7" /><path d="M9.9 4.2A10.7 10.7 0 0 1 12 4c5.5 0 9 6 9 8a10.8 10.8 0 0 1-2.1 3.3M6.6 6.6C4.3 8.1 3 10.7 3 12c0 2 3.5 8 9 8 1 0 1.9-.2 2.7-.5" /></svg>;
}

export function MoreIcon(props: IconProps) {
  return <svg {...base} {...props}><circle cx="5" cy="12" r="1" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" /><circle cx="19" cy="12" r="1" fill="currentColor" stroke="none" /></svg>;
}

export function CloseIcon(props: IconProps) {
  return <svg {...base} {...props}><path d="M6 6l12 12M18 6 6 18" /></svg>;
}
