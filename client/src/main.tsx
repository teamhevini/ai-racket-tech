import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";
import { initInstall } from "./lib/install";
import { captureSignupSource } from "./lib/signup-source";
import { initI18n } from "./i18n";

initInstall();
captureSignupSource();

// The person's language (one small chunk, unless it's English) is ready before the first paint.
initI18n()
  .catch((err) => console.error("[i18n] failed to load, using English:", err))
  .finally(() => {
    ReactDOM.createRoot(document.getElementById("root")!).render(
      <React.StrictMode>
        <App />
      </React.StrictMode>,
    );
  });
