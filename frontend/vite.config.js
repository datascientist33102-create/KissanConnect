import process from "node:process";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import securityHeaders from "./security-headers.js";

// The shared ../.env may hold NODE_ENV=development for the server. Vite would obey it and ship
// React's slow development build, so the frontend ignores that line.
process.env.VITE_USER_NODE_ENV = "";

const e2e = (mode) => mode === "e2e";

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    VitePWA({
      strategies: "injectManifest",
      srcDir: "src",
      filename: "sw.ts",
      injectRegister: false,
      injectManifest: {
        globPatterns: ["**/*.{js,css,html,woff2,svg,png}"],
        // The map needs a connection anyway, and it is as large as the rest of the app. The full
        // Jameel Noori font is bigger still (about 7 MB); it loads from the network when a page
        // actually needs it, instead of being forced onto every visitor on install.
        globIgnores: ["**/FieldMap-*", "**/maplibre-*", "**/*-latin-ext-*", "**/*cyrillic*", "**/*greek*", "**/*vietnamese*", "**/jameel-noori-urdu-*"],
      },
      manifest: {
        id: "/",
        name: "Kissan Connect",
        short_name: "Kissan",
        description: "Pest risk, weather, mandi rates and a farm advisor for farmers across Pakistan.",
        lang: "en",
        start_url: "/",
        display: "standalone",
        background_color: "#ffffff",
        theme_color: "#28602f",
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
    }),
    // Browser tests sign in with a stand-in. A normal build never contains it.
    e2e(mode) && {
      name: "fake-firebase",
      enforce: "pre",
      resolveId(id) {
        if (!/lib\/firebase(Config)?$/.test(id)) return null;
        const file = id.endsWith("Config") ? "e2e/fake-config.ts" : "e2e/fake-firebase.ts";
        return fileURLToPath(new URL(file, import.meta.url));
      },
    },
  ],
  worker: { format: "es" },
  build: {
    outDir: e2e(mode) ? "dist-e2e" : "dist",
    // Fonts stay files: inside the CSS they would delay the page, and our security rules refuse them.
    assetsInlineLimit: (file) => (file.endsWith(".woff2") ? false : undefined),
  },
  envDir: "..",
  preview: { headers: securityHeaders },
  server: {
    proxy: {
      "/api": e2e(mode) ? "http://127.0.0.1:8001" : "http://127.0.0.1:8000",
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: "./src/test/setup.ts",
    include: ["src/**/*.test.{ts,tsx}"],
  },
}));
