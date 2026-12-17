import { createContext, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from "react";

export type Appearance = "system" | "light" | "dark";
export const INTERFACE_KEY = "music-normalizer.interface.v1";

/** Reads the saved appearance. Older saves also carried a `style` field, which is now ignored. */
export function readAppearance(storage: Pick<Storage, "getItem">): Appearance {
  try {
    const saved = JSON.parse(storage.getItem(INTERFACE_KEY) ?? "null") as { appearance?: unknown } | null;
    return saved?.appearance === "light" || saved?.appearance === "dark" ? saved.appearance : "system";
  } catch {
    return "system";
  }
}

interface ThemeValue {
  appearance: Appearance;
  dark: boolean;
  setAppearance(value: Appearance): void;
  saveError: string;
}

const ThemeContext = createContext<ThemeValue>({ appearance: "system", dark: false, setAppearance: () => {}, saveError: "" });

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [appearance, setValue] = useState<Appearance>(() => readAppearance(localStorage));
  const [systemDark, setSystemDark] = useState(() => matchMedia("(prefers-color-scheme: dark)").matches);
  const [saveError, setSaveError] = useState("");
  const dark = appearance === "system" ? systemDark : appearance === "dark";

  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const update = () => setSystemDark(media.matches);
    const sync = (event: StorageEvent) => { if (event.key === INTERFACE_KEY) setValue(readAppearance(localStorage)); };
    media.addEventListener("change", update);
    window.addEventListener("storage", sync);
    return () => { media.removeEventListener("change", update); window.removeEventListener("storage", sync); };
  }, []);

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, [dark]);

  useEffect(() => {
    window.musicNormalizer.setInterfaceAppearance({ dark }).catch(() => undefined);
  }, [dark]);

  // Key and non-key windows use different chrome and selection materials.
  useEffect(() => {
    const root = document.documentElement;
    const set = (focused: boolean) => { root.dataset.active = String(focused); };
    set(document.hasFocus());
    let cancelled = false;
    window.musicNormalizer.getWindowState?.().then((state) => { if (!cancelled) set(state.focused); }).catch(() => undefined);
    const unsubscribe = window.musicNormalizer.onWindowState?.((state) => set(state.focused));
    const onFocus = () => set(true);
    const onBlur = () => set(false);
    window.addEventListener("focus", onFocus);
    window.addEventListener("blur", onBlur);
    return () => { cancelled = true; unsubscribe?.(); window.removeEventListener("focus", onFocus); window.removeEventListener("blur", onBlur); };
  }, []);

  const setAppearance = (value: Appearance) => {
    setValue(value);
    try {
      localStorage.setItem(INTERFACE_KEY, JSON.stringify({ appearance: value }));
      setSaveError("");
    } catch {
      setSaveError("The appearance changed, but could not be saved for the next launch.");
    }
  };

  return <ThemeContext.Provider value={{ appearance, dark, setAppearance, saveError }}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);
