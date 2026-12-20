// Runs inside `firebase emulators:exec`: starts the mock model server, seeds, runs the full-stack browser tests.
// The tests run as a child process with async spawn: spawnSync would block this process's
// event loop, and with it the mock server the chat function is waiting on.
import { spawn } from "node:child_process";
import { startServer } from "../load/mock-openrouter/server.mjs";
import { seed } from "./seed.mjs";

const mock = await startServer(8787, 5);
await seed();
const child = spawn("pnpm", ["--filter", "@platform/web", "exec", "playwright", "test", "-c", "playwright.full.config.ts"], { stdio: "inherit" });
const code = await new Promise((resolve) => child.on("close", resolve));
mock.close();
process.exit(code ?? 1);
