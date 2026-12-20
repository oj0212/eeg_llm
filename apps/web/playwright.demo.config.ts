import { defineConfig, devices } from "@playwright/test";

/** Smoke test of `pnpm demo`: the demo data, the demo sign-in and the main screens. */
export default defineConfig({
  testDir: "e2e-demo",
  timeout: 120_000,
  expect: { timeout: 20_000 },
  workers: 1,
  reporter: "list",
  use: {
    baseURL: process.env.DEMO_URL ?? "http://127.0.0.1:5173",
    ...devices["Desktop Chrome"],
    viewport: { width: 1440, height: 900 },
    launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, args: ["--no-sandbox"] } : {},
  },
});
