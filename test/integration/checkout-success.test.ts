// Owner: Denys Stepanenko (@ezpectus)
// Files: test/integration/checkout-success.test.ts
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { checkoutOrder } from "../../src/services/checkout-service";

const testUrl = process.env.TEST_DATABASE_URL;

if (testUrl) {
  const databaseName = new URL(testUrl).pathname.slice(1);
  if (!databaseName.endsWith("_test")) {
    throw new Error("TEST_DATABASE_URL must target a database ending in _test");
  }
}

const db = testUrl ? new PrismaClient({ datasourceUrl: testUrl }) : undefined;
const integrationDescribe = db ? describe : describe.skip;

integrationDescribe("multi-item checkout", () => {
  let customerId: number;
  let restaurantId: number;
  let firstDishId: number;
  let secondDishId: number;

  beforeEach(async () => {
    if (!db) return;

    await db.payment.deleteMany();
    await db.orderItem.deleteMany();
    await db.order.deleteMany();
    await db.dish.deleteMany();
    await db.customer.deleteMany();
    await db.restaurant.deleteMany();

    const restaurant = await db.restaurant.create({
      data: { name: "Test Restaurant", city: "Kyiv" },
    });
    const customer = await db.customer.create({
      data: {
        fullName: "Test Customer",
        email: "checkout@example.test",
        phone: "+380000000000",
      },
    });
    const firstDish = await db.dish.create({
      data: {
        restaurantId: restaurant.id,
        name: "Soup",
        price: "4.25",
        stockCount: 6,
      },
    });
    const secondDish = await db.dish.create({
      data: {
        restaurantId: restaurant.id,
        name: "Bread",
        price: "2.50",
        stockCount: 3,
      },
    });

    customerId = customer.id;
    restaurantId = restaurant.id;
    firstDishId = firstDish.id;
    secondDishId = secondDish.id;
  });

  afterAll(async () => {
    await db?.$disconnect();
  });

  it("creates one order with price snapshots and decrements every dish", async () => {
    const order = await checkoutOrder(
      {
        customerId,
        restaurantId,
        deliveryAddress: "12 Main Street",
        paymentMethod: "card",
        items: [
          { dishId: firstDishId, quantity: 2 },
          { dishId: secondDishId, quantity: 1 },
        ],
      },
      db!,
    );

    expect(order.totalAmount.toString()).toBe("11");
    expect(order.items).toHaveLength(2);
    expect(order.items.map((item) => item.unitPrice.toString())).toEqual([
      "4.25",
      "2.5",
    ]);
    expect(order.payment?.status).toBe("pending");
    expect(order.payment?.amount.toString()).toBe("11");
    await expect(
      db!.dish.findUniqueOrThrow({ where: { id: firstDishId } }),
    ).resolves.toMatchObject({ stockCount: 4 });
    await expect(
      db!.dish.findUniqueOrThrow({ where: { id: secondDishId } }),
    ).resolves.toMatchObject({ stockCount: 2 });
  });

  it("rolls back order, items, payment, and earlier stock changes on insufficient stock", async () => {
    await db!.dish.update({
      where: { id: secondDishId },
      data: { stockCount: 0 },
    });

    await expect(
      checkoutOrder(
        {
          customerId,
          restaurantId,
          deliveryAddress: "12 Main Street",
          paymentMethod: "card",
          items: [
            { dishId: firstDishId, quantity: 2 },
            { dishId: secondDishId, quantity: 1 },
          ],
        },
        db!,
      ),
    ).rejects.toMatchObject({ code: "INSUFFICIENT_STOCK" });

    expect(await db!.order.count()).toBe(0);
    expect(await db!.orderItem.count()).toBe(0);
    expect(await db!.payment.count()).toBe(0);
    await expect(
      db!.dish.findUniqueOrThrow({ where: { id: firstDishId } }),
    ).resolves.toMatchObject({ stockCount: 6 });
    await expect(
      db!.dish.findUniqueOrThrow({ where: { id: secondDishId } }),
    ).resolves.toMatchObject({ stockCount: 0 });
  });
});
