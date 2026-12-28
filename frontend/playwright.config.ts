import { defineConfig } from "@playwright/test";

// CI installs Playwright's own Chromium; on a Windows PC the installed Edge is used.
const browser = process.env.CI ? {} : { channel: "msedge" };
// Windows starts this through cmd, which does not accept "../" in front of a program.
const python = process.env.CI ? "python" : "..\\.venv\\Scripts\\python.exe";
const sizes = { mobile: { width: 375, height: 800 }, desktop: { width: 1280, height: 800 } };

export default defineConfig({
  testDir: "e2e",
  outputDir: "test-results",
  timeout: 30_000,
  fullyParallel: true,
  workers: 4,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? "github" : "line",
  use: {
    baseURL: "http://127.0.0.1:4174",
    // Requests made by a service worker would bypass the fake answers. offline.spec allows it.
    serviceWorkers: "block",
    trace: "retain-on-failure",
    contextOptions: { reducedMotion: "reduce" },
    ...browser,
  },
  projects: (["en", "ur"] as const).flatMap((language) =>
    (["mobile", "desktop"] as const).map((size) => ({
      name: `${language}-${size}`,
      // Layout is checked at both sizes; behaviour does not depend on the width.
      testIgnore: size === "desktop" ? /flows|offline/ : undefined,
      metadata: { language },
      use: { viewport: sizes[size] },
    })),
  ),
  webServer: [
    {
      command: `${python} tests/e2e_server.py 8001`,
      cwd: "../backend",
      url: "http://127.0.0.1:8001/api/ready",
      reuseExistingServer: !process.env.CI,
    },
    {
      command:
        "npx vite build --mode e2e && npx vite preview --mode e2e --outDir dist-e2e --host 127.0.0.1 --port 4174",
      // Shows the other sign-in buttons; e2e/fake-firebase.ts answers them.
      env: { VITE_SIGN_IN_WITH: "google,x" },
      url: "http://127.0.0.1:4174",
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
