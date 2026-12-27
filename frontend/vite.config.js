import process from "node:process";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// The shared ../.env may hold NODE_ENV=development for the server. Vite would obey it and ship
// React's slow development build, so the frontend ignores that line.
process.env.VITE_USER_NODE_ENV = "";

export default defineConfig({
  plugins: [react()],
  envDir: "..",
  server: {
    proxy: {
      "/api": "http://127.0.0.1:8000",
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: "./src/test/setup.ts",
  },
});
