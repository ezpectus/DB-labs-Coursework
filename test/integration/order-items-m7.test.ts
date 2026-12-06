// Owner: @sanyalovemoney
// Files: test/integration/order-items-m7.test.ts
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { reorderDeliveredOrder } from "../../src/services/order-items-service";

const testUrl = process.env.TEST_DATABASE_URL;

if (testUrl) {
  const databaseName = new URL(testUrl).pathname.slice(1);
  if (!databaseName.endsWith("_test")) {
    throw new Error("TEST_DATABASE_URL must target a database ending in _test");
  }
}

const db = testUrl ? new PrismaClient({ datasourceUrl: testUrl }) : undefined;
const integrationDescribe = db ? describe : describe.skip;

integrationDescribe("M7 order items & reorder", () => {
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
      data: { name: "M7 Bistro", city: "Kyiv" },
    });
    const customer = await db.customer.create({
      data: {
        fullName: "M7 Customer",
        email: "m7-customer@example.test",
        phone: "+380000000001",
      },
    });
    const firstDish = await db.dish.create({
      data: {
        restaurantId: restaurant.id,
        name: "Borscht",
        price: "5.00",
        stockCount: 5,
      },
    });
    const secondDish = await db.dish.create({
      data: {
        restaurantId: restaurant.id,
        name: "Varenyky",
        price: "3.50",
        stockCount: 4,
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

  describe("reorderDeliveredOrder", () => {
    it("reorders a delivered order with current dish prices and decrements stock", async () => {
      const deliveredOrder = await db!.order.create({
        data: {
          customerId,
          restaurantId,
          status: "delivered",
          paymentMethod: "card",
          totalAmount: "10.50",
          deliveryAddress: "10 Khreshchatyk St",
          items: {
            create: [
              { dishId: firstDishId, quantity: 1, unitPrice: "4.00" },
              { dishId: secondDishId, quantity: 2, unitPrice: "3.25" },
            ],
          },
        },
      });

      const reordered = await reorderDeliveredOrder(
        { customerId, sourceOrderId: deliveredOrder.id },
        db!,
      );

      expect(reordered.id).not.toBe(deliveredOrder.id);
      expect(reordered.status).toBe("created");
      expect(reordered.totalAmount.toString()).toBe("12");
      expect(reordered.items.map((item) => item.unitPrice.toString())).toEqual([
        "5",
        "3.5",
      ]);

      await expect(
        db!.dish.findUniqueOrThrow({ where: { id: firstDishId } }),
      ).resolves.toMatchObject({ stockCount: 4 });
      await expect(
        db!.dish.findUniqueOrThrow({ where: { id: secondDishId } }),
      ).resolves.toMatchObject({ stockCount: 2 });
    });

    it("rejects reorder when source order is not delivered", async () => {
      const createdOrder = await db!.order.create({
        data: {
          customerId,
          restaurantId,
          status: "created",
          paymentMethod: "cash",
          totalAmount: "5.00",
          deliveryAddress: "10 Khreshchatyk St",
          items: {
            create: [{ dishId: firstDishId, quantity: 1, unitPrice: "5.00" }],
          },
        },
      });

      await expect(
        reorderDeliveredOrder(
          { customerId, sourceOrderId: createdOrder.id },
          db!,
        ),
      ).rejects.toMatchObject({ code: "ORDER_NOT_DELIVERED" });

      expect(await db!.order.count()).toBe(1);
    });

    it("rolls back entire reorder when stock is insufficient", async () => {
      const deliveredOrder = await db!.order.create({
        data: {
          customerId,
          restaurantId,
          status: "delivered",
          paymentMethod: "card",
          totalAmount: "15.50",
          deliveryAddress: "10 Khreshchatyk St",
          items: {
            create: [
              { dishId: firstDishId, quantity: 2, unitPrice: "5.00" },
              { dishId: secondDishId, quantity: 5, unitPrice: "3.50" },
            ],
          },
        },
      });

      await expect(
        reorderDeliveredOrder(
          { customerId, sourceOrderId: deliveredOrder.id },
          db!,
        ),
      ).rejects.toMatchObject({ code: "INSUFFICIENT_STOCK" });

      expect(await db!.order.count()).toBe(1);
      expect(await db!.payment.count()).toBe(0);
      await expect(
        db!.dish.findUniqueOrThrow({ where: { id: firstDishId } }),
      ).resolves.toMatchObject({ stockCount: 5 });
    });
  });
});
