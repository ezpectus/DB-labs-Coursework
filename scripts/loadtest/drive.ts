// Load driver: sustained 100 RPS mixed workload against the loadtest instance (:3001).
// Measures achieved rate, latency percentiles, status-code mix per endpoint class.
// Usage: npx tsx .devin/loadtest/drive.ts [seconds] [rps]
import http from "node:http";

const BASE = "http://localhost:3001/api";
const DURATION_S = Number(process.argv[2] ?? 60);
const TARGET_RPS = Number(process.argv[3] ?? 100);

const agent = new http.Agent({ keepAlive: true, maxSockets: 256, scheduling: "fifo" });

type Rec = { endpoint: string; status: number; ms: number };
const records: Rec[] = [];
let inFlight = 0;
let maxInFlight = 0;

function fire(endpoint: string, method: string, path: string, body?: unknown): Promise<void> {
  inFlight += 1;
  if (inFlight > maxInFlight) maxInFlight = inFlight;
  const started = process.hrtime.bigint();
  return new Promise((resolve) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const req = http.request(
      `${BASE}${path}`,
      {
        method,
        agent,
        headers: payload
          ? { "content-type": "application/json", "content-length": Buffer.byteLength(payload) }
          : {},
      },
      (res) => {
        res.resume();
        res.on("end", () => {
          inFlight -= 1;
          const ms = Number(process.hrtime.bigint() - started) / 1e6;
          records.push({ endpoint, status: res.statusCode ?? 0, ms });
          resolve();
        });
      },
    );
    req.on("error", () => {
      inFlight -= 1;
      const ms = Number(process.hrtime.bigint() - started) / 1e6;
      records.push({ endpoint, status: -1, ms });
      resolve();
    });
    if (payload) req.write(payload);
    req.end();
  });
}

function get<T>(path: string): Promise<T> {
  return new Promise((resolve, reject) => {
    http
      .get(`${BASE}${path}`, { agent }, (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
          } catch (e) {
            reject(e);
          }
        });
      })
      .on("error", reject);
  });
}

async function main() {
  // workload fixtures: 5 active restaurants with real dish ids
  const list = await get<{ items: { id: number }[] }>("/restaurants?cuisine=italian&limit=8");
  const restIds = list.items.map((r) => r.id).slice(0, 5);
  const menus: { rid: number; dishes: { id: number }[] }[] = [];
  for (const rid of restIds) {
    const menu = await get<{ dishes: { id: number }[] }>(`/restaurants/${rid}/menu`);
    menus.push({ rid, dishes: menu.dishes.slice(0, 5).map((d) => ({ id: d.id })) });
  }
  const cuisines = ["italian", "sushi", "ukrainian", "burger", "pizza", "georgian"];
  let customerCounter = 1;

  const pick = <T,>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)];

  function write(): [string, string, unknown] {
    const m = pick(menus);
    customerCounter = 1 + ((customerCounter + 1) % 10000);
    const items = [
      { dishId: pick(m.dishes).id, quantity: 1 + Math.floor(Math.random() * 2) },
      { dishId: pick(m.dishes.filter((d) => d.id !== m.dishes[0].id)).id, quantity: 1 },
    ];
    if (items[0].dishId === items[1].dishId) items.pop();
    return [
      "POST /orders",
      "/orders",
      {
        customerId: customerCounter,
        restaurantId: m.rid,
        deliveryAddress: `loadaddr-${customerCounter}`,
        paymentMethod: Math.random() < 0.5 ? "card" : "cash",
        items,
      },
    ];
  }

  function readKind(kind: number): [string, string] {
    switch (kind) {
      case 0: {
        const c = pick(cuisines);
        return ["GET /restaurants", `/restaurants?cuisine=${c}&limit=20&page=${1 + Math.floor(Math.random() * 3)}`];
      }
      case 1:
        return ["GET /menu", `/restaurants/${pick(restIds)}/menu`];
      case 2:
        return [
          "GET /menu/filtered",
          `/restaurants/${pick(restIds)}/menu/filtered?minPrice=50&maxPrice=300`,
        ];
      case 3:
        return ["GET /analytics/top-dishes", `/analytics/top-dishes?categoryId=${1 + Math.floor(Math.random() * 12)}`];
      case 4:
        return ["GET /analytics/monthly-revenue", "/analytics/monthly-revenue"];
      default:
        return ["GET /restaurants", `/restaurants?cuisine=${pick(cuisines)}`];
    }
  }

  const startedAt = Date.now();
  const deadline = startedAt + DURATION_S * 1000;
  // fire cadence: 10 requests every 100ms for 100 rps
  const perTick = Math.max(1, Math.round(TARGET_RPS / 10));
  const tick = setInterval(() => {
    if (Date.now() > deadline) return;
    for (let i = 0; i < perTick; i++) {
      const roll = Math.random();
      if (roll < 0.1) {
        const [ep, path, body] = write();
        void fire(ep, "POST", path, body);
      } else {
        const kind = Math.floor(Math.random() * 5);
        const [ep, path] = readKind(kind);
        void fire(ep, "GET", path);
      }
    }
  }, 100);

  await new Promise((r) => setTimeout(r, DURATION_S * 1000));
  clearInterval(tick);
  // drain
  while (inFlight > 0) await new Promise((r) => setTimeout(r, 100));
  const elapsedS = (Date.now() - startedAt) / 1000;

  // metrics
  const total = records.length;
  const rps = total / elapsedS;
  const lat = records.map((r) => r.ms).sort((a, b) => a - b);
  const pct = (p: number) => lat[Math.min(lat.length - 1, Math.floor((p / 100) * lat.length))]?.toFixed(1);
  const byEndpoint = new Map<string, { n: number; statuses: Map<number, number>; err: number }>();
  for (const r of records) {
    const e = byEndpoint.get(r.endpoint) ?? { n: 0, statuses: new Map(), err: 0 };
    e.n += 1;
    e.statuses.set(r.status, (e.statuses.get(r.status) ?? 0) + 1);
    if (r.status >= 500 || r.status === -1) e.err += 1;
    byEndpoint.set(r.endpoint, e);
  }

  console.log(`\n=== load report: target ${TARGET_RPS} rps × ${DURATION_S}s ===`);
  console.log(`total: ${total} | achieved: ${rps.toFixed(1)} rps | max in-flight: ${maxInFlight}`);
  console.log(`latency ms: p50=${pct(50)} p95=${pct(95)} p99=${pct(99)} max=${lat[lat.length - 1]?.toFixed(1)}`);
  console.log("endpoint breakdown (n | statusmix | 5xx/conn):");
  for (const [ep, e] of [...byEndpoint.entries()].sort()) {
    const mix = [...e.statuses.entries()].sort().map(([s, n]) => `${s}×${n}`).join(" ");
    console.log(`  ${ep.padEnd(34)} ${String(e.n).padStart(5)} | ${mix} | bad:${e.err}`);
  }
  const bad = records.filter((r) => r.status >= 500 || r.status === -1).length;
  console.log(`TOTAL 5xx/conn-errors: ${bad}`);
  process.exitCode = bad > 0 ? 1 : 0;
  agent.destroy();
}
main().catch((e) => {
  console.error("driver failed:", e);
  process.exit(2);
});
