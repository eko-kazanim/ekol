import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

process.loadEnvFile();

// Tests run against a separate database that global setup recreates on every run,
// so tests may commit (Better Auth uses its own connection) without touching dev data.
const testUrl = new URL(process.env.DATABASE_URL!);
testUrl.pathname = "/eko_kazanim_test";
process.env.TEST_DATABASE_URL = testUrl.toString();

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    globalSetup: ["src/test/global-setup.ts"],
    env: { DATABASE_URL: testUrl.toString() },
    // Test files share one database; run them one at a time.
    fileParallelism: false,
  },
});
