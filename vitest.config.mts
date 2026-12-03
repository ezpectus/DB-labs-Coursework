// Owner: Denys Stepanenko (@ezpectus)
// Files: vitest.config.mts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    exclude: ["**/node_modules/**", "test-coursework/**", "dist/**"],
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
