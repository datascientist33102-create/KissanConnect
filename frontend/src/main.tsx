import "@fontsource-variable/dm-sans";
import "@fontsource-variable/manrope";
import "@fontsource-variable/noto-nastaliq-urdu";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./app/App";
import { preloadPage } from "./app/routes";
import { startI18n } from "./lib/i18n";
import { startServiceWorker } from "./lib/pwa";
import "./styles/tokens.css";
import "./styles/base.css";

preloadPage(window.location.pathname);
await startI18n();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
// Without a service worker the site still works, only not offline.
void startServiceWorker().catch(() => undefined);
