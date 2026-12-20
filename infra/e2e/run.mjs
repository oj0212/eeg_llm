// Runs inside `firebase emulators:exec`: starts the mock model server, then for each browser
// clears the emulators, seeds fresh data and runs the full-stack tests. The specs change data
// (consent, submissions, grades), so each browser starts from the same clean state.
// Tests run in a child process with async spawn: spawnSync would block this process's event
// loop, and with it the mock server the chat function is waiting on.
import { spawn } from "node:child_process";
import { startServer } from "../load/mock-openrouter/server.mjs";
import { seed } from "./seed.mjs";

const PROJECT = "demo-platform";
const BROWSERS = (process.env.E2E_BROWSERS ?? "chromium,firefox,webkit").split(",");

async function reset() {
  const fs = process.env.FIRESTORE_EMULATOR_HOST;
  const auth = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  const ok = async (r) => {
    if (!r.ok) throw new Error(`Emulator reset failed: ${r.status} ${await r.text()}`);
  };
  await ok(await fetch(`http://${fs}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: "DELETE" }));
  await ok(await fetch(`http://${auth}/emulator/v1/projects/${PROJECT}/accounts`, { method: "DELETE" }));
}

const run = (browser) =>
  new Promise((resolve) => {
    const child = spawn("pnpm", ["--filter", "@platform/web", "exec", "playwright", "test", "-c", "playwright.full.config.ts", `--project=${browser}`], { stdio: "inherit" });
    child.on("close", (code) => resolve(code ?? 1));
  });

const mock = await startServer(8787, 5);
const failed = [];
for (const browser of BROWSERS) {
  console.log(`\n===== full-stack tests in ${browser} =====`);
  await reset();
  await seed();
  if ((await run(browser)) !== 0) failed.push(browser);
}
mock.close();
if (failed.length) console.error(`Full-stack tests failed in: ${failed.join(", ")}`);
process.exit(failed.length ? 1 : 0);
