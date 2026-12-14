// Owner: Andrey Konkus (@konkusandrey-gif)
// Files: test/integration/payment-races.test.ts
// Regression suite from wave-4 audit (2026-12-13): money-side concurrency of
// the M5 payment package. Proven in isolation: concurrent batch settlement of
// the same orders yields exactly one winner and an honest PAYMENT_ALREADY_EXISTS
// for the loser (P2002 on the unique order_id, mapped in the service); a double
// refund yields exactly one winner and PAYMENT_ALREADY_REFUNDED for the loser
// (conditional updateMany); a partially-invalid batch rolls back atomically.
import { describe, expect, it, vi, afterAll, beforeEach } from "vitest";
import { checkoutOrder } from "../../src/services/checkout-service";
import { batchSettleCodOrders, refundPayment } from "../../src/services/payment-service";
import { transitionOrderStatus } from "../../src/services/delivery-service";
import { prisma as db } from "../../src/repositories/db";

vi.mock("../../src/repositories/db", async () => {
  const { PrismaClient } = await import("@prisma/client");
  const url = process.env.TEST_DATABASE_URL;
  return { prisma: url ? new PrismaClient({ datasourceUrl: url }) : undefined };
});

const testUrl = process.env.TEST_DATABASE_URL;
describe.skipIf(!testUrl)("payment races (wave-4 regression)", () => {
  let restaurantId: number;
  let dishA: number;
  let cust1: number;

  beforeEach(async () => {
    await db.payment.deleteMany();
    await db.orderItem.deleteMany();
    await db.order.deleteMany();
    await db.customer.deleteMany();
    await db.dish.deleteMany();
    await db.restaurant.deleteMany();
    const r = await db.restaurant.create({ data: { name: "R", city: "K" } });
    restaurantId = r.id;
    const a = await db.dish.create({ data: { restaurantId, name: "A", price: "10.00", stockCount: 50 } });
    dishA = a.id;
    const c1 = await db.customer.create({ data: { fullName: "C1", email: "c1@t.t" } });
    cust1 = c1.id;
  });

  afterAll(async () => { await db.$disconnect(); });

  function cashOrder() {
    return checkoutOrder({ customerId: cust1, restaurantId, deliveryAddress: "X", paymentMethod: "cash", items: [{ dishId: dishA, quantity: 1 }] }, db!);
  }

  async function deliveredCashOrder() {
    const c = await cashOrder();
    await db.order.update({ where: { id: c.id }, data: { status: "delivered" } });
    return c;
  }

  it("overlapping batch settlements: exactly one winner, loser gets PAYMENT_ALREADY_EXISTS", async () => {
    const o1 = await deliveredCashOrder();
    const o2 = await deliveredCashOrder();
    const results = await Promise.allSettled([
      batchSettleCodOrders({ orderIds: [o1.id, o2.id] }, db!),
      batchSettleCodOrders({ orderIds: [o1.id, o2.id] }, db!),
    ]);
    const summary = results.map((r) => r.status === "fulfilled" ? "ok" : (r as any).reason?.code ?? "ERR");
    expect(summary.filter((s) => s === "ok")).toHaveLength(1);
    expect(summary.filter((s) => s === "PAYMENT_ALREADY_EXISTS")).toHaveLength(1);
    expect(await db.payment.count()).toBe(2);
  });

  it("double refund: exactly one winner, loser gets PAYMENT_ALREADY_REFUNDED", async () => {
    const o1 = await deliveredCashOrder();
    await batchSettleCodOrders({ orderIds: [o1.id] }, db!);
    const payment = await db.payment.findUniqueOrThrow({ where: { orderId: o1.id } });
    const results = await Promise.allSettled([
      refundPayment({ paymentId: payment.id }, db!),
      refundPayment({ paymentId: payment.id }, db!),
    ]);
    const summary = results.map((r) => r.status === "fulfilled" ? "ok" : (r as any).reason?.code ?? "ERR");
    expect(summary.filter((s) => s === "ok")).toHaveLength(1);
    expect(summary.filter((s) => s === "PAYMENT_ALREADY_REFUNDED")).toHaveLength(1);
    const final = await db.payment.findUniqueOrThrow({ where: { id: payment.id } });
    expect(final.status).toBe("refunded");
  });

  it("batch with one undelivered order: whole batch rolls back, zero payments", async () => {
    const o1 = await deliveredCashOrder();
    const o2 = await cashOrder();
    await expect(batchSettleCodOrders({ orderIds: [o1.id, o2.id] }, db!))
      .rejects.toMatchObject({ code: "ORDER_NOT_DELIVERED" });
    expect(await db.payment.count()).toBe(0);
  });

  it("cancelled order cannot be settled", async () => {
    const c = await cashOrder();
    await transitionOrderStatus({ orderId: c.id, expectedStatus: "created", nextStatus: "cancelled" }, db!);
    await expect(batchSettleCodOrders({ orderIds: [c.id] }, db!))
      .rejects.toMatchObject({ code: "ORDER_NOT_DELIVERED" });
  });
});
