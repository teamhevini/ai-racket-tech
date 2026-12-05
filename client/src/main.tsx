import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";
import { initInstall } from "./lib/install";
import { captureSignupSource } from "./lib/signup-source";

initInstall();
captureSignupSource();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
