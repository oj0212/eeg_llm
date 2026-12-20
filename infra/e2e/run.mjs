// Runs inside `firebase emulators:exec`: starts the mock model server, seeds, runs the full-stack browser tests.
import { spawnSync } from "node:child_process";
import { startServer } from "../load/mock-openrouter/server.mjs";
import { seed } from "./seed.mjs";

const mock = await startServer(8787, 5);
await seed();
const result = spawnSync("pnpm", ["--filter", "@platform/web", "exec", "playwright", "test", "-c", "playwright.full.config.ts"], { stdio: "inherit" });
mock.close();
process.exit(result.status ?? 1);
