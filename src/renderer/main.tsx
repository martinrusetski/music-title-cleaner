import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { HistoryWindow } from "./components/HistoryWindow";
import "./styles.css";

const rootView = new URLSearchParams(window.location.search).get("window") === "history" ? <HistoryWindow /> : <App />;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {rootView}
  </StrictMode>,
);
