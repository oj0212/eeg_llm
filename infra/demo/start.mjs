#!/usr/bin/env node
// pnpm demo: the whole platform on your computer, with a demo course, demo accounts and
// simulated student activity. Nothing touches the internet unless OPENROUTER_API_KEY is set.
//   pnpm demo                 stand-in AI answers (free)
//   OPENROUTER_API_KEY=sk-... pnpm demo     real Claude, GPT and Gemini answers
//   pnpm demo --no-build      reuse the last build (faster restart)
import { execSync, spawn, spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const root = new URL("../../", import.meta.url);
const args = new Set(process.argv.slice(2));
const win = process.platform === "win32";
const key = process.env.OPENROUTER_API_KEY?.trim();

function fail(msg) {
  console.error(`\n✖ ${msg}\n`);
  process.exit(1);
}

const [major] = process.versions.node.split(".").map(Number);
if (major < 20) fail(`Node.js 20 or newer is needed (you have ${process.versions.node}). Install it from https://nodejs.org`);
const java = spawnSync("java", ["-version"], { encoding: "utf8", shell: win });
if (java.status !== 0) fail("Java is needed for the Firebase emulators. Install a JDK 21 (e.g. https://adoptium.net), then run pnpm demo again.");

writeFileSync(
  new URL("functions/.env.local", root),
  [
    `OPENROUTER_BASE_URL=${key ? "https://openrouter.ai/api/v1" : "http://127.0.0.1:8787/api/v1"}`,
    "ALLOWED_EMAIL_DOMAINS=pilani.bits-pilani.ac.in",
    'MODEL_MAP={"claude":"anthropic/claude-haiku-5.5","gpt":"openai/gpt-6-luna","gemini":"google/gemini-3.5-flash-lite"}',
    "CHAT_MIN_INSTANCES=0",
    "BACKUP_BUCKET=none",
    "JUDGE_MODEL=anthropic/claude-sonnet-5.5",
    "",
  ].join("\n"),
);
writeFileSync(new URL("functions/.secret.local", root), `OPENROUTER_API_KEY=${key || "demo-not-a-real-key"}\nPSEUDONYM_SALT=demo-salt\n`);

const run = (cmd, env = {}) => execSync(cmd, { cwd: root, stdio: "inherit", env: { ...process.env, ...env } });
if (!args.has("--no-build")) {
  console.log("• Building (about a minute the first time)…");
  run("pnpm --filter @platform/shared build");
  run("pnpm --filter @platform/functions build");
  run("pnpm --filter @platform/web exec node scripts/copy-pyodide.mjs");
  run("pnpm --filter @platform/web exec vite build --outDir demo-dist --logLevel warn", { VITE_USE_EMULATORS: "true", VITE_DEMO: "true" });
}

console.log("• Starting Firebase emulators (Auth, Firestore, Functions, Storage)…");
const script = win ? "\"node infra/demo/serve.mjs\"" : "node infra/demo/serve.mjs";
const child = spawn("pnpm", ["exec", "firebase", "emulators:exec", "--only", "auth,firestore,functions,storage", "--project", "demo-platform", "--log-verbosity", "QUIET", script], {
  cwd: root,
  stdio: ["inherit", "pipe", "inherit"],
  shell: win,
  env: { ...process.env, DEMO_MOCK: key ? "0" : "1", DEMO_SMOKE: args.has("--smoke") ? "1" : "0" },
});
// The functions print a debug line for every request; keep the demo's own output readable.
let pending = "";
child.stdout.on("data", (chunk) => {
  pending += chunk.toString();
  const lines = pending.split("\n");
  pending = lines.pop() ?? "";
  for (const l of lines) if (!/"severity":"DEBUG"/.test(l)) process.stdout.write(`${l}\n`);
});
child.on("close", (code) => process.exit(code ?? 0));
process.on("SIGINT", () => child.kill("SIGINT"));
