import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Emulator tests share one Firestore; run files one at a time.
    fileParallelism: false,
    coverage: {
      provider: "v8",
      include: ["src/logic/**/*.ts"],
      thresholds: { statements: 100, branches: 100, functions: 100, lines: 100 },
    },
  },
});
