import { createContext, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { AquaFilters } from "./filters";

export type InterfaceStyle = "classic" | "original";
export type Appearance = "system" | "light" | "dark";
export interface InterfacePreferences { style: InterfaceStyle; appearance: Appearance }
export const INTERFACE_KEY = "music-normalizer.interface.v1";

export function readInterfacePreferences(storage: Pick<Storage, "getItem">): InterfacePreferences {
  try {
    const saved = JSON.parse(storage.getItem(INTERFACE_KEY) ?? "null");
    return {
      style: saved?.style === "original" ? "original" : "classic",
      appearance: saved?.appearance === "light" || saved?.appearance === "dark" ? saved.appearance : "system",
    };
  } catch { return { style: "classic", appearance: "system" }; }
}

const InterfaceContext = createContext({
  preferences: { style: "classic", appearance: "system" } as InterfacePreferences,
  classic: true,
  dark: false,
  setPreferences: (_value: InterfacePreferences) => {},
  saveError: "",
});

export function InterfaceProvider({ children }: { children: ReactNode }) {
  const [preferences, setValue] = useState(() => readInterfacePreferences(localStorage));
  const [systemDark, setSystemDark] = useState(() => matchMedia("(prefers-color-scheme: dark)").matches);
  const [saveError, setSaveError] = useState("");
  const classic = preferences.style === "classic";
  const dark = preferences.appearance === "system" ? systemDark : preferences.appearance === "dark";
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const update = () => setSystemDark(media.matches);
    const sync = (event: StorageEvent) => { if (event.key === INTERFACE_KEY) setValue(readInterfacePreferences(localStorage)); };
    media.addEventListener("change", update);
    window.addEventListener("storage", sync);
    return () => { media.removeEventListener("change", update); window.removeEventListener("storage", sync); };
  }, []);
  useLayoutEffect(() => {
    document.documentElement.dataset.ui = preferences.style;
    document.documentElement.dataset.appearance = dark ? "dark" : "light";
    return () => { delete document.documentElement.dataset.ui; delete document.documentElement.dataset.appearance; };
  }, [preferences.style, dark]);
  useEffect(() => {
    window.musicNormalizer.setInterfaceAppearance({ style: preferences.style, dark }).catch(() => setSaveError("The native window appearance could not be updated."));
  }, [preferences.style, dark]);
  useEffect(() => {
    if (!classic) return;
    let current = true;
    Promise.all([document.fonts.load('13px "Aqua Lucida"'), document.fonts.load('700 13px "Aqua Lucida"')])
      .then((faces) => { if (current) document.documentElement.dataset.aquaFont = faces.every((face) => face.length > 0 && face.every((font) => font.status === "loaded")) ? "verified" : "unavailable"; })
      .catch(() => { if (current) document.documentElement.dataset.aquaFont = "unavailable"; });
    return () => { current = false; delete document.documentElement.dataset.aquaFont; };
  }, [classic]);
  const setPreferences = (value: InterfacePreferences) => {
    setValue(value);
    try { localStorage.setItem(INTERFACE_KEY, JSON.stringify(value)); setSaveError(""); }
    catch { setSaveError("The interface changed, but could not be saved for the next restart."); }
  };
  return <InterfaceContext.Provider value={{ preferences, classic, dark, setPreferences, saveError }}>
    <AquaFilters />{children}
  </InterfaceContext.Provider>;
}

export const useInterface = () => useContext(InterfaceContext);
