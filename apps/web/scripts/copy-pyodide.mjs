// Copies the Pyodide runtime into public/pyodide so it is served from our own
// domain (campus networks may block public CDNs). Runs before dev and build.
import { cpSync, mkdirSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const src = dirname(require.resolve("pyodide/package.json"));
const dest = join(import.meta.dirname, "..", "public", "pyodide");
const files = ["pyodide.asm.js", "pyodide.asm.wasm", "pyodide.mjs", "pyodide.js", "python_stdlib.zip", "pyodide-lock.json"];
mkdirSync(dest, { recursive: true });
for (const f of files) {
  if (!existsSync(join(src, f))) throw new Error(`pyodide file missing: ${f}`);
  cpSync(join(src, f), join(dest, f));
}
console.log(`pyodide runtime copied to public/pyodide (${files.length} files)`);
