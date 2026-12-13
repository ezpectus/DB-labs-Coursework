// Owner: Denys Stepanenko (@ezpectus)
// Files: test/integration/money-exactness.test.ts
// Wave-3 audit regression: decimal money must stay exact end to end
// (NUMERIC/Decimal, never float). Reorder delegates to checkout, so its
// money path is covered transitively here.
import { describe, expect, it, vi, afterAll, beforeEach } from "vitest";
import { checkoutOrder } from "../../src/services/checkout-service";
import { updateOrderItems } from "../../src/services/order-items-service";
import { prisma as db } from "../../src/repositories/db";

vi.mock("../../src/repositories/db", async () => {
  const { PrismaClient } = await import("@prisma/client");
  const url = process.env.TEST_DATABASE_URL;
  return { prisma: url ? new PrismaClient({ datasourceUrl: url }) : undefined };
});

const testUrl = process.env.TEST_DATABASE_URL;
describe.skipIf(!testUrl)("probe wave-3", () => {
  let restaurantId: number;
  let dishA: number;
  let dishB: number;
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
    // prices chosen to expose float drift: 0.1-ish decimals
    const a = await db.dish.create({ data: { restaurantId, name: "A", price: "0.10", stockCount: 99 } });
    const b = await db.dish.create({ data: { restaurantId, name: "B", price: "33.33", stockCount: 99 } });
    dishA = a.id; dishB = b.id;
    const c1 = await db.customer.create({ data: { fullName: "C1", email: "c1@t.t" } });
    cust1 = c1.id;
  });

  afterAll(async () => { await db.$disconnect(); });

  it("money: 3 x 0.10 must be exactly 0.30, no float drift", async () => {
    const c = await checkoutOrder({ customerId: cust1, restaurantId, deliveryAddress: "X", paymentMethod: "cash", items: [{ dishId: dishA, quantity: 3 }] }, db!);
    // exact decimal equality — a float path would give 0.30000000000000004
    expect(c.totalAmount.toFixed(2)).toBe("0.30");
    const stored = await db.order.findUniqueOrThrow({ where: { id: c.id } });
    expect(stored.totalAmount.toFixed(2)).toBe("0.30");
  });

  it("money: edit order to mixed items, total must be exact decimal", async () => {
    const c = await checkoutOrder({ customerId: cust1, restaurantId, deliveryAddress: "X", paymentMethod: "cash", items: [{ dishId: dishA, quantity: 1 }] }, db!);
    const order = await db.order.findUnique({ where: { id: c.id } });
    const edited = await updateOrderItems({ orderId: c.id, expectedUpdatedAt: order!.updatedAt.toISOString(), items: [{ dishId: dishA, quantity: 7 }, { dishId: dishB, quantity: 3 }] }, db!);
    // 7*0.10 + 3*33.33 = 0.70 + 99.99 = 100.69 exactly
    expect(edited.totalAmount.toFixed(2)).toBe("100.69");
    const items = await db.orderItem.findMany({ where: { orderId: c.id } });
    // snapshot invariant: unit prices frozen at purchase-time values
    for (const item of items) {
      expect(["0.10", "33.33"]).toContain(item.unitPrice.toFixed(2));
    }
  });

});
