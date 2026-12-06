// Owner: Denys Stepanenko (@ezpectus)
// Files: scripts/migrate-test-db.ts
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

if (existsSync(".env")) {
  process.loadEnvFile();
}

const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) {
  throw new Error("Set TEST_DATABASE_URL to an isolated database ending in _test");
}

const databaseName = new URL(testUrl).pathname.slice(1);
if (!databaseName.endsWith("_test")) {
  throw new Error("Refusing to migrate a database whose name does not end in _test");
}

const result = spawnSync(
  process.execPath,
  ["node_modules/prisma/build/index.js", "migrate", "deploy"],
  {
    env: { ...process.env, DATABASE_URL: testUrl },
    stdio: "inherit",
  },
);

if (result.error) throw result.error;
process.exit(result.status ?? 1);
