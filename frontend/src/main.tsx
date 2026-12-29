import "@fontsource-variable/anek-latin";
import "@fontsource/noto-nastaliq-urdu/400.css";
import "@fontsource/noto-nastaliq-urdu/700.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./app/App";
import { preloadPage } from "./app/routes";
import { photo } from "./components/ui/photos";
import { startI18n } from "./lib/i18n";
import { startServiceWorker } from "./lib/pwa";
import "./styles/tokens.css";
import "./styles/base.css";

preloadPage(window.location.pathname);
if (window.location.pathname === "/") {
  // The large photo is the last thing to appear on a slow connection, so it is asked for first.
  const { srcSet, src } = photo("hero");
  const link = Object.assign(document.createElement("link"), { rel: "preload", as: "image", href: src });
  link.imageSrcset = srcSet;
  link.imageSizes = "100vw";
  link.fetchPriority = "high";
  document.head.append(link);
}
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
