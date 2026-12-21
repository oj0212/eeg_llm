import { StrictMode } from "react";
import { installGlobalErrorReporting } from "./lib/clientErrors";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";
import { applyTheme, readPref, watchSystemTheme } from "./lib/theme";

installGlobalErrorReporting();
applyTheme(readPref());
watchSystemTheme();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
