// Builds everything the full-stack test needs and writes emulator-only settings for the functions.
import { execSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const root = new URL("../../", import.meta.url);
// .env.local and .secret.local are read only by the emulator, never by deploys.
writeFileSync(new URL("functions/.env.local", root), "OPENROUTER_BASE_URL=http://127.0.0.1:8787/api/v1\nALLOWED_EMAIL_DOMAINS=pilani.bits-pilani.ac.in\n");
writeFileSync(new URL("functions/.secret.local", root), "OPENROUTER_API_KEY=e2e-not-a-real-key\nPSEUDONYM_SALT=e2e-salt\n");
const run = (cmd, env = {}) => execSync(cmd, { cwd: root, stdio: "inherit", env: { ...process.env, ...env } });
run("pnpm --filter @platform/shared build");
run("pnpm --filter @platform/functions build");
run("pnpm --filter @platform/web exec node scripts/copy-pyodide.mjs");
run("pnpm --filter @platform/web exec vite build --outDir e2e-full-dist", { VITE_USE_EMULATORS: "true" });
