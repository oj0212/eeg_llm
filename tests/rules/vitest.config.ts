import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["*.test.ts"],
    // Rules tests share one emulator, so run files one at a time.
    fileParallelism: false,
    testTimeout: 20_000,
  },
});
