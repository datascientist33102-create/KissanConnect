import process from "node:process";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// The shared ../.env may hold NODE_ENV=development for the server. Vite would obey it and ship
// React's slow development build, so the frontend ignores that line.
process.env.VITE_USER_NODE_ENV = "";

const e2e = (mode) => mode === "e2e";

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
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
  build: { outDir: e2e(mode) ? "dist-e2e" : "dist" },
  envDir: "..",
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
