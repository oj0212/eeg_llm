import { defineConfig, devices } from "@playwright/test";

/**
 * Full-stack browser tests: the real app (emulator build) against the Auth, Firestore,
 * Functions and Storage emulators, with a mock model server. Run with `pnpm test:e2e-full`
 * from the repo root; it builds, starts the emulators and seeds data first.
 */
export default defineConfig({
  testDir: "e2e-full",
  timeout: 180_000,
  expect: { timeout: 20_000 },
  retries: 0,
  workers: 1,
  reporter: process.env.CI ? [["list"], ["html", { open: "never", outputFolder: "playwright-report-full" }]] : "list",
  use: {
    baseURL: "http://127.0.0.1:4182",
    viewport: { width: 1500, height: 900 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  // infra/e2e/run.mjs runs one project at a time on freshly seeded data, since the specs change it.
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1500, height: 900 },
        launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, args: ["--no-sandbox"] } : {},
      },
    },
    { name: "firefox", use: { ...devices["Desktop Firefox"], viewport: { width: 1500, height: 900 } } },
    { name: "webkit", use: { ...devices["Desktop Safari"], viewport: { width: 1500, height: 900 } } },
  ],
  webServer: {
    command: "vite preview --outDir e2e-full-dist --host 127.0.0.1 --port 4182 --strictPort",
    port: 4182,
    timeout: 60_000,
    reuseExistingServer: false,
  },
});
