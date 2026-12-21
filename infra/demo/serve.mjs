// Runs inside `firebase emulators:exec` (started by start.mjs): model stand-in, demo data,
// simulated activity, and the web app. Stays up until Ctrl+C.
import { spawn } from "node:child_process";
import { startServer } from "../load/mock-openrouter/server.mjs";
import { DEMO_LOGINS, STUDENTS } from "./data.mjs";
import { seed } from "./seed.mjs";
import { simulate } from "./simulate.mjs";

const PORT = Number(process.env.DEMO_PORT ?? 5173);
const SMOKE = process.env.DEMO_SMOKE === "1";
const MOCK = process.env.DEMO_MOCK === "1";
const win = process.platform === "win32";

const mock = MOCK ? await startServer(8787, 12) : null;
console.log("\n• Creating the demo course…");
await seed();
console.log("• Simulating student activity through the real server functions…");
await simulate((line) => console.log(line));

const web = spawn("pnpm", ["--filter", "@platform/web", "exec", "vite", "preview", "--outDir", "demo-dist", "--host", "127.0.0.1", "--port", String(PORT), "--strictPort"], {
  stdio: SMOKE ? "ignore" : ["ignore", "ignore", "inherit"],
  shell: win,
});
await new Promise((r) => setTimeout(r, 2500));

const url = `http://127.0.0.1:${PORT}`;
const line = "─".repeat(64);
console.log(`\n${line}\n  CNDL Courses demo is running at  ${url}\n${line}`);
console.log("  On the sign-in page, pick a demo account:");
for (const p of DEMO_LOGINS) console.log(`    • ${p.name.padEnd(22)} ${p.role === "admin" ? "admin" : p.role === "ta" ? "teaching assistant" : `student (${p.section})`}`);
console.log(`  (${STUDENTS.length} students in all. To be a student and staff at once, use a second browser or a private window.)`);
console.log(`  AI answers: ${MOCK ? "stand-in model (set OPENROUTER_API_KEY to use real models)" : "real models through OpenRouter"}`);
console.log("  Everything resets when you stop the demo with Ctrl+C.\n");

function stop(code) {
  web.kill();
  mock?.close();
  process.exit(code);
}
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));

if (SMOKE) {
  const test = spawn("pnpm", ["--filter", "@platform/web", "exec", "playwright", "test", "-c", "playwright.demo.config.ts"], { stdio: "inherit", shell: win, env: { ...process.env, DEMO_URL: url } });
  test.on("close", (code) => stop(code ?? 1));
} else {
  await new Promise(() => {});
}
