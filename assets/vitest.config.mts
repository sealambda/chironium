import { paraglideVitePlugin } from "@inlang/paraglide-js";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

import { paraglideOptions } from "./vite.config.mts";

// A timezone east of UTC, so tests catch dates read in UTC instead of local time.
process.env.TZ = "Europe/Madrid";

/**
 * Vitest uses the React plugin and the same `@/` alias as Vite so imports resolve
 * consistently. The Paraglide plugin is required: a Vite build leaves `src/paraglide`
 * importing virtual modules that only the plugin can resolve.
 */
export default defineConfig({
  plugins: [paraglideVitePlugin(paraglideOptions), react()],
  resolve: {
    alias: {
      "@": resolve(import.meta.dirname, "./src"),
    },
  },
  test: {
    environment: "happy-dom",
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    exclude: ["e2e/**"],
    css: false,
    restoreMocks: true,
  },
});
