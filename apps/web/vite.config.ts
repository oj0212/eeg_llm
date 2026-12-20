import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // The Python and Monaco workers are ES modules (Pyodide is imported as ESM).
  worker: { format: "es" },
  build: {
    sourcemap: true,
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      // HARNESS=1 also builds the dev-only preview page, to test workers in a production bundle.
      ...(process.env.HARNESS ? { input: { main: "index.html", preview: "preview.html" } } : {}),
      output: {
        manualChunks: { firebase: ["firebase/app", "firebase/auth", "firebase/firestore", "firebase/functions", "firebase/storage"], react: ["react", "react-dom", "react-router"] },
      },
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test-setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    exclude: ["e2e/**", "node_modules/**"],
  },
} as never);
