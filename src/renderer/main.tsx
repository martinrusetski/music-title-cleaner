import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { SettingsWindow } from "./components/SettingsWindow";
import { HistoryWindow } from "./components/HistoryWindow";
import "./styles.css";
import "./aqua/aqua.css";
import { InterfaceProvider } from "./aqua/appearance";

if (import.meta.env.DEV && new URLSearchParams(window.location.search).get("preview") === "ui") {
  window.musicNormalizer = (await import("./aqua/previewApi")).previewApi;
}

const view = new URLSearchParams(window.location.search).get("window");
const rootView = view === "settings" ? <SettingsWindow /> : view === "history" ? <HistoryWindow /> : <App />;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <InterfaceProvider>{rootView}</InterfaceProvider>
  </StrictMode>,
);
