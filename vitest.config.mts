// Owner: Denys Stepanenko (@ezpectus)
// Files: vitest.config.mts
import { existsSync } from "node:fs";
import { defineConfig } from "vitest/config";

if (existsSync(".env")) {
  process.loadEnvFile();
}

export default defineConfig({
  test: {
    fileParallelism: false,
    include: ["test/**/*.test.ts"],
    exclude: ["**/node_modules/**", "test-coursework/**", "dist/**"],
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
