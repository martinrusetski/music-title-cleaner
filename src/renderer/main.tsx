import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./mavericks/mavericks.css";
import { AboutWindow } from "./mavericks/AboutWindow";
import { HistoryWindow } from "./mavericks/HistoryWindow";
import { MainWindow } from "./mavericks/MainWindow";
import { PreferencesWindow } from "./mavericks/PreferencesWindow";
import { SongInfoWindow } from "./mavericks/SongInfoPanel";
import { ThemeProvider } from "./mavericks/theme";

if (import.meta.env.DEV && new URLSearchParams(window.location.search).get("preview") === "ui") {
  window.musicNormalizer = (await import("./previewApi")).previewApi;
}

const view = new URLSearchParams(window.location.search).get("window");
const rootView = view === "about" ? <AboutWindow /> : view === "settings" ? <PreferencesWindow /> : view === "history" ? <HistoryWindow /> : view === "song-info" ? <SongInfoWindow /> : <MainWindow />;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>{rootView}</ThemeProvider>
  </StrictMode>,
);
