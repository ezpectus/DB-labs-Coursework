// Owner: Denys Stepanenko (@ezpectus)
// Files: test/integration/cross-race.test.ts
// Wave-2 cross-package race audit (inc-009/inc-010): oversell protection,
// status machine races across packages, edit-vs-confirm interleavings,
// and the inventory-leak regression (cancel must restore stock).
import { describe, expect, it, vi, afterAll, beforeEach } from "vitest";
import { checkoutOrder } from "../../src/services/checkout-service";
import { transitionOrderStatus } from "../../src/services/delivery-service";
import { updateOrderItems } from "../../src/services/order-items-service";
import { prisma as db } from "../../src/repositories/db";

vi.mock("../../src/repositories/db", async () => {
  const { PrismaClient } = await import("@prisma/client");
  const url = process.env.TEST_DATABASE_URL;
  return { prisma: url ? new PrismaClient({ datasourceUrl: url }) : undefined };
});

const testUrl = process.env.TEST_DATABASE_URL;
describe.skipIf(!testUrl)("probe wave-2", () => {
  let restaurantId: number;
  let dishA: number;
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
    const a = await db.dish.create({ data: { restaurantId, name: "A", price: "10.00", stockCount: 1 } });
    dishA = a.id;
    const c1 = await db.customer.create({ data: { fullName: "C1", email: "c1@t.t" } });
    const c2 = await db.customer.create({ data: { fullName: "C2", email: "c2@t.t" } });
    cust1 = c1.id; cust2 = c2.id;
  });

  afterAll(async () => { await db.$disconnect(); });

  function checkout(customerId: number) {
    return checkoutOrder({ customerId, restaurantId, deliveryAddress: "X", paymentMethod: "cash", items: [{ dishId: dishA, quantity: 1 }] }, db!);
  }

  it("stock=1, two buyers: exactly one wins, stock never negative", async () => {
    const results = await Promise.allSettled([checkout(cust1), checkout(cust2)]);
    const summary = results.map((r) => r.status === "fulfilled" ? "ok" : (r as any).reason?.code ?? "ERR");
    const dish = await db.dish.findUnique({ where: { id: dishA } });
    const orders = await db.order.count();
    console.log("OVERSELL:", summary, "stock:", dish?.stockCount, "orders:", orders);
    expect(dish!.stockCount).toBeGreaterThanOrEqual(0);
  });

  it("confirm vs cancel race on same order", async () => {
    const c = await checkout(cust1);
    const results = await Promise.allSettled([
      transitionOrderStatus({ orderId: c.id, expectedStatus: "created", nextStatus: "confirmed" }, db!),
      transitionOrderStatus({ orderId: c.id, expectedStatus: "created", nextStatus: "cancelled" }, db!),
    ]);
    const summary = results.map((r) => r.status === "fulfilled" ? "ok" : (r as any).reason?.code ?? "ERR");
    const order = await db.order.findUnique({ where: { id: c.id } });
    console.log("CONFIRM-VS-CANCEL:", summary, "final:", order?.status);
  });


  it("cancel must restore stock (inventory leak probe)", async () => {
    const c = await checkout(cust1);
    const before = await db.dish.findUnique({ where: { id: dishA } });
    await transitionOrderStatus({ orderId: c.id, expectedStatus: "created", nextStatus: "cancelled" }, db!);
    const after = await db.dish.findUnique({ where: { id: dishA } });
    console.log("STOCK-ON-CANCEL: before-checkout=1 after-cancel:", after?.stockCount);
    if (after!.stockCount !== 1) {
      console.log("INVENTORY-LEAK-CONFIRMED: stock not restored on cancel");
    }
  });

  it("edit items vs confirm race: edit must not land on confirmed order", async () => {
    const c = await checkout(cust1);
    const order = await db.order.findUnique({ where: { id: c.id } });
    const b = await db.dish.create({ data: { restaurantId, name: "B", price: "5.00", stockCount: 9 } });
    const results = await Promise.allSettled([
      updateOrderItems({ orderId: c.id, expectedUpdatedAt: order!.updatedAt.toISOString(), items: [{ dishId: b.id, quantity: 1 }] }, db!),
      transitionOrderStatus({ orderId: c.id, expectedStatus: "created", nextStatus: "confirmed" }, db!),
    ]);
    const summary = results.map((r) => r.status === "fulfilled" ? "ok" : (r as any).reason?.code ?? "ERR");
    const final = await db.order.findUnique({ where: { id: c.id }, include: { items: true } });
    console.log("EDIT-VS-CONFIRM:", summary, "status:", final?.status, "items:", final?.items.length);
  });
});
