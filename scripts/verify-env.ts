// Owner: Denys Stepanenko (@ezpectus)
// Files: scripts/verify-env.ts
// One-command environment verification for every teammate's machine.
// Checks the full chain and prints the exact fix for each failure —
// the answer to "works on my machine" before it happens.
import { existsSync, readdirSync } from "node:fs";
import { execSync, spawnSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";

if (existsSync(".env")) {
  process.loadEnvFile();
}

let failures = 0;

function ok(msg: string) {
  console.log(`  OK   ${msg}`);
}
function fail(msg: string, fix: string) {
  failures++;
  console.log(`  FAIL ${msg}`);
  console.log(`       fix: ${fix}`);
}

async function checkDatabase(label: string, url: string | undefined, fixEnv: string) {
  if (!url) {
    fail(`${label}: URL not set`, fixEnv);
    return;
  }
  const client = new PrismaClient({ datasourceUrl: url });
  try {
    const rows = await client.$queryRawUnsafe<{ count: bigint }[]>(
      `SELECT count(*)::bigint AS count FROM _prisma_migrations WHERE finished_at IS NOT NULL`,
    );
    const applied = Number(rows[0]?.count ?? 0);
    const onDisk = readdirSync("prisma/migrations").filter((d) => /^\d+_/.test(d)).length;
    if (applied >= onDisk) {
      ok(`${label}: reachable, migrations current (${applied}/${onDisk})`);
    } else {
      fail(
        `${label}: schema is BEHIND the code (${applied}/${onDisk} migrations)`,
        label === "dev DB"
          ? "docker compose restart db  — або npm run db:migrate якщо база поза docker"
          : "npm run db:test:migrate",
      );
    }
  } catch (error) {
    const message = error instanceof Error ? error.message.split("\n")[0] : String(error);
    if (message.includes("_prisma_migrations") || message.includes("does not exist")) {
      fail(`${label}: reachable but never migrated`, label === "dev DB" ? "docker compose restart db" : "npm run db:test:migrate");
    } else {
      fail(`${label}: unreachable (${message.slice(0, 80)})`, "docker compose up -d");
    }
  } finally {
    await client.$disconnect();
  }
}

async function main() {
  console.log("verify-env: checking the full chain\n");

  const nodeVersion = process.version;
  const major = Number(nodeVersion.slice(1).split(".")[0]);
  if (major >= 18) {
    ok(`node ${nodeVersion}`);
  } else {
    fail(`node ${nodeVersion} is too old`, "install Node 18+ (project built on 20+)");
  }

  try {
    const ps = execSync("docker compose ps --format json", { stdio: ["ignore", "pipe", "ignore"] }).toString();
    const dbRunning = ps.includes("db") && (ps.includes("running") || ps.includes("healthy"));
    if (dbRunning) {
      ok("docker compose: db container running");
    } else {
      fail("docker compose: db container not running", "docker compose up -d   (if Docker Desktop itself is down — start it first, it self-terminates sometimes)");
    }
  } catch {
    fail("docker/docker-compose not available", "install Docker Desktop and start it");
  }

  await checkDatabase("dev DB", process.env.DATABASE_URL, "cp .env.example .env");
  await checkDatabase("test DB", process.env.TEST_DATABASE_URL, "cp .env.example .env");

  console.log("");
  if (failures === 0) {
    console.log("ALL GREEN — environment matches the team standard.");
    console.log("After every git pull: re-run this script; it tells you if the schema drifted.");
  } else {
    console.log(`${failures} problem(s) — apply the fixes above, then re-run: npm run verify:env`);
    process.exit(1);
  }
}

main();
