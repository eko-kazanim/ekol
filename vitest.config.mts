import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

process.loadEnvFile();

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    globalSetup: ["src/test/global-setup.ts"],
    // Test files share one database; run them one at a time.
    fileParallelism: false,
  },
});
