import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/index.ts"],
      reporter: ["text", "html"],
      // The permission engine, windows, network checks and powers gate every
      // student action, so they are held to full coverage.
      thresholds: {
        "src/permissions.ts": { statements: 100, branches: 100, functions: 100, lines: 100 },
        "src/window.ts": { statements: 100, branches: 100, functions: 100, lines: 100 },
        "src/network.ts": { statements: 100, branches: 100, functions: 100, lines: 100 },
        "src/powers.ts": { statements: 100, branches: 100, functions: 100, lines: 100 },
        "src/editorEvents.ts": { statements: 100, branches: 100, functions: 100, lines: 100 },
        "src/study.ts": { statements: 100, branches: 100, functions: 100, lines: 100 },
      },
    },
  },
});
