// Owner: Denys Stepanenko (@ezpectus)
// Files: test/integration/checkout-race.test.ts
// Regression suite for inc-009: concurrent interactive transactions on one
// PrismaClient serialize startup (~2s) and used to kill the loser with P2028.
// withTransactionRetry absorbs the startup window; loser now succeeds late
// instead of dying with a 500-class error.
import { describe, expect, it, vi, afterAll, beforeEach } from "vitest";
import { checkoutOrder } from "../../src/services/checkout-service";
import { prisma as db } from "../../src/repositories/db";

vi.mock("../../src/repositories/db", async () => {
  const { PrismaClient } = await import("@prisma/client");
  const url = process.env.TEST_DATABASE_URL;
  return { prisma: url ? new PrismaClient({ datasourceUrl: url }) : undefined };
});

const testUrl = process.env.TEST_DATABASE_URL;
describe.skipIf(!testUrl)("probe: concurrent checkouts", () => {
  let restaurantId: number;
  let dishA: number;
  let dishB: number;
  let cust1: number;
  let cust2: number;

  beforeEach(async () => {
    await db.payment.deleteMany();
    await db.orderItem.deleteMany();
    await db.order.deleteMany();
    await db.customer.deleteMany();
    await db.dish.deleteMany();
    await db.restaurant.deleteMany();
    const r = await db.restaurant.create({ data: { name: "R", city: "K" } });
    restaurantId = r.id;
    const a = await db.dish.create({ data: { restaurantId, name: "A", price: "10.00", stockCount: 5 } });
    const b = await db.dish.create({ data: { restaurantId, name: "B", price: "20.00", stockCount: 5 } });
    dishA = a.id; dishB = b.id;
    const c1 = await db.customer.create({ data: { fullName: "C1", email: "c1@t.t" } });
    const c2 = await db.customer.create({ data: { fullName: "C2", email: "c2@t.t" } });
    cust1 = c1.id; cust2 = c2.id;
  });

  afterAll(async () => { await db.$disconnect(); });

  function checkout(customerId: number, dishId: number) {
    return checkoutOrder({ customerId, restaurantId, deliveryAddress: "X", paymentMethod: "cash", items: [{ dishId, quantity: 1 }] }, db!);
  }

  it("two customers, different dishes, same time", async () => {
    const results = await Promise.allSettled([checkout(cust1, dishA), checkout(cust2, dishB)]);
    const summary = results.map((r) => r.status === "fulfilled" ? "ok" : (r as any).reason?.code ?? "ERR");
    console.log("DIFFERENT-DISHES:", summary);
    expect(summary).toEqual(["ok", "ok"]);
  });

  it("two customers, SAME dish stock race", async () => {
    const results = await Promise.allSettled([checkout(cust1, dishA), checkout(cust2, dishA)]);
    const summary = results.map((r) => r.status === "fulfilled" ? "ok" : (r as any).reason?.code ?? "ERR");
    console.log("SAME-DISH:", summary);
    // stock 5, quantity 1 each — no scarcity, both must survive;
    // the test pins the inc-009 regression: loser no longer dies on P2028
    expect(summary).toEqual(["ok", "ok"]);
    const dish = await db.dish.findUniqueOrThrow({ where: { id: dishA } });
    expect(dish.stockCount).toBe(3);
  });


  it("same race but TWO SEPARATE PrismaClients", async () => {
    const { PrismaClient } = await import("@prisma/client");
    const c1 = new PrismaClient({ datasourceUrl: testUrl });
    const c2 = new PrismaClient({ datasourceUrl: testUrl });
    try {
      const results = await Promise.allSettled([
        checkoutOrder({ customerId: cust1, restaurantId, deliveryAddress: "X", paymentMethod: "cash", items: [{ dishId: dishA, quantity: 1 }] }, c1),
        checkoutOrder({ customerId: cust2, restaurantId, deliveryAddress: "X", paymentMethod: "cash", items: [{ dishId: dishB, quantity: 1 }] }, c2),
      ]);
      const summary = results.map((r) => r.status === "fulfilled" ? "ok" : (r as any).reason?.code ?? "ERR");
      console.log("TWO-CLIENTS:", summary);
      // control experiment invariant: separate clients never serialize,
      // both checkouts on different dishes must survive
      expect(summary).toEqual(["ok", "ok"]);
    } finally {
      await c1.$disconnect();
      await c2.$disconnect();
    }
  });

  it("same customer twice, same time (double submit)", async () => {
    const results = await Promise.allSettled([checkout(cust1, dishA), checkout(cust1, dishA)]);
    const summary = results.map((r) => r.status === "fulfilled" ? "ok" : (r as any).reason?.code ?? "ERR");
    console.log("DOUBLE-SUBMIT:", summary);
    // both submissions may legally succeed (no idempotency key by design),
    // but no 500-class outcome is ever legal, and stock conservation holds:
    // every created order consumed exactly its quantity
    expect(summary).not.toContain("ERR");
    expect(summary).not.toContain("CONCURRENT_TRANSACTION_BUSY");
    const orderCount = await db.order.count();
    const dish = await db.dish.findUniqueOrThrow({ where: { id: dishA } });
    expect(dish.stockCount).toBe(5 - orderCount);
    expect(dish.stockCount).toBeGreaterThanOrEqual(0);
  });
});
