// Bundles the functions and the shared package into one file, so the
// deployed package has no workspace dependencies. firebase-admin and
// firebase-functions stay external and are installed by Cloud Build.
import { build } from "esbuild";

await build({
  entryPoints: ["src/index.ts"],
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  outfile: "lib/index.js",
  sourcemap: true,
  external: ["firebase-admin", "firebase-admin/*", "firebase-functions", "firebase-functions/*"],
  banner: {
    js: "import { createRequire } from 'module'; const require = createRequire(import.meta.url);",
  },
});
console.log("functions bundled to lib/index.js");
