import { defineConfig, devices } from "@playwright/test";

/**
 * Browser tests of the student workspace against a production build of the
 * preview harness: real Monaco, real Pyodide, real clipboard handling.
 * Locally, CHROME_PATH can point at an installed Chrome.
 */
export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: "http://localhost:4181",
    viewport: { width: 1500, height: 900 },
  },
  // The workspace must behave the same in every engine students use: Chrome/Edge, Firefox, Safari.
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1500, height: 900 },
        permissions: ["clipboard-read", "clipboard-write"],
        launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, args: ["--no-sandbox"] } : {},
      },
    },
    { name: "firefox", use: { ...devices["Desktop Firefox"], viewport: { width: 1500, height: 900 } } },
    { name: "webkit", use: { ...devices["Desktop Safari"], viewport: { width: 1500, height: 900 } } },
  ],
  webServer: {
    command: "node scripts/copy-pyodide.mjs && HARNESS=1 vite build --outDir e2e-dist && cp -r public/pyodide e2e-dist/ && vite preview --outDir e2e-dist --port 4181 --strictPort",
    port: 4181,
    timeout: 180_000,
    reuseExistingServer: !process.env.CI,
  },
});
