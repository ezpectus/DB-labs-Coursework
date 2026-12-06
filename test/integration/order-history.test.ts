// Owner: Denys Stepanenko (@ezpectus)
// Files: test/integration/order-history.test.ts
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { getOrderHistory } from "../../src/services/order-history-service";

const testUrl = process.env.TEST_DATABASE_URL;

if (testUrl) {
  const databaseName = new URL(testUrl).pathname.slice(1);
  if (!databaseName.endsWith("_test")) {
    throw new Error("TEST_DATABASE_URL must target a database ending in _test");
  }
}

const db = testUrl ? new PrismaClient({ datasourceUrl: testUrl }) : undefined;
const integrationDescribe = db ? describe : describe.skip;

integrationDescribe("paginated customer order history", () => {
  let customerId: number;
  let otherCustomerId: number;

  beforeEach(async () => {
    if (!db) return;

    await db.payment.deleteMany();
    await db.orderItem.deleteMany();
    await db.order.deleteMany();
    await db.dish.deleteMany();
    await db.customer.deleteMany();
    await db.restaurant.deleteMany();

    const restaurant = await db.restaurant.create({
      data: { name: "History Restaurant", city: "Kyiv" },
    });
    const customer = await db.customer.create({
      data: {
        fullName: "History Customer",
        email: "history@example.test",
      },
    });
    const otherCustomer = await db.customer.create({
      data: {
        fullName: "Other Customer",
        email: "other@example.test",
      },
    });

    customerId = customer.id;
    otherCustomerId = otherCustomer.id;

    for (let day = 1; day <= 5; day += 1) {
      await db.order.create({
        data: {
          customerId: customer.id,
          restaurantId: restaurant.id,
          status: "delivered",
          paymentMethod: "cash",
          totalAmount: `${day * 10}.00`,
          deliveryAddress: "12 Main Street",
          createdAt: new Date(Date.UTC(2026, 0, day, 12)),
        },
      });
    }
    await db.order.create({
      data: {
        customerId: otherCustomer.id,
        restaurantId: restaurant.id,
        status: "delivered",
        paymentMethod: "cash",
        totalAmount: "99.00",
        deliveryAddress: "5 Side Street",
        createdAt: new Date(Date.UTC(2026, 0, 6, 12)),
      },
    });
  });

  afterAll(async () => {
    await db?.$disconnect();
  });

  it("returns the newest orders first with restaurant names and total count", async () => {
    const result = await getOrderHistory({ customerId, page: 1, limit: 2 }, db!);

    expect(result.total).toBe(5);
    expect(result.orders).toHaveLength(2);
    expect(result.orders[0].createdAt > result.orders[1].createdAt).toBe(true);
    expect(result.orders[0].restaurant.name).toBe("History Restaurant");
    expect(result.orders[0].totalAmount.toString()).toBe("50");
  });

  it("returns the correct slice for a later page", async () => {
    const result = await getOrderHistory({ customerId, page: 3, limit: 2 }, db!);

    expect(result.total).toBe(5);
    expect(result.orders).toHaveLength(1);
    expect(result.orders[0].totalAmount.toString()).toBe("10");
  });

  it("returns an empty page beyond the range but keeps the total", async () => {
    const result = await getOrderHistory({ customerId, page: 4, limit: 2 }, db!);

    expect(result.total).toBe(5);
    expect(result.orders).toHaveLength(0);
  });

  it("does not leak other customers' orders", async () => {
    const result = await getOrderHistory({ customerId: otherCustomerId }, db!);

    expect(result.total).toBe(1);
    expect(result.orders).toHaveLength(1);
    expect(result.orders[0].totalAmount.toString()).toBe("99");
  });
});
