// Owner: @sanyalovemoney
// Files: test/integration/order-items-m7.test.ts
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { checkoutOrder } from "../../src/services/checkout-service";
import {
  deleteOrderItem,
  getCustomerRetention,
  getOrderItems,
  listDeliveredOrdersForReorder,
  reorderDeliveredOrder,
  updateOrderItems,
} from "../../src/services/order-items-service";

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

  describe("updateOrderItems", () => {
    it("updates quantities, adjusts stock, advances updatedAt, and recalculates totals", async () => {
      const order = await checkoutOrder(
        {
          customerId,
          restaurantId,
          deliveryAddress: "10 Khreshchatyk St",
          paymentMethod: "card",
          items: [
            { dishId: firstDishId, quantity: 2 },
            { dishId: secondDishId, quantity: 1 },
          ],
        },
        db!,
      );

      const updated = await updateOrderItems(
        {
          orderId: order.id,
          expectedUpdatedAt: order.updatedAt,
          items: [
            { dishId: firstDishId, quantity: 1 },
            { dishId: secondDishId, quantity: 3 },
          ],
        },
        db!,
      );

      expect(updated.totalAmount.toString()).toBe("15.5");
      expect(updated.payment?.amount.toString()).toBe("15.5");
      expect(updated.updatedAt.getTime()).toBeGreaterThan(
        order.updatedAt.getTime(),
      );
      expect(updated.items.map((item) => item.quantity)).toEqual([1, 3]);

      await expect(
        db!.dish.findUniqueOrThrow({ where: { id: firstDishId } }),
      ).resolves.toMatchObject({ stockCount: 4 });
      await expect(
        db!.dish.findUniqueOrThrow({ where: { id: secondDishId } }),
      ).resolves.toMatchObject({ stockCount: 1 });
    });

    it("rejects update for non-created or paid orders", async () => {
      const order = await checkoutOrder(
        {
          customerId,
          restaurantId,
          deliveryAddress: "10 Khreshchatyk St",
          paymentMethod: "card",
          items: [{ dishId: firstDishId, quantity: 1 }],
        },
        db!,
      );

      await db!.payment.update({
        where: { orderId: order.id },
        data: { status: "paid" },
      });

      await expect(
        updateOrderItems(
          {
            orderId: order.id,
            expectedUpdatedAt: order.updatedAt,
            items: [{ dishId: firstDishId, quantity: 2 }],
          },
          db!,
        ),
      ).rejects.toMatchObject({ code: "ORDER_ALREADY_PAID" });

      await db!.order.update({
        where: { id: order.id },
        data: { status: "confirmed" },
      });

      await expect(
        updateOrderItems(
          {
            orderId: order.id,
            expectedUpdatedAt: order.updatedAt,
            items: [{ dishId: firstDishId, quantity: 2 }],
          },
          db!,
        ),
      ).rejects.toMatchObject({ code: "ORDER_NOT_EDITABLE" });
    });

    it("rolls back stock and item changes when increased quantity exceeds stock", async () => {
      const order = await checkoutOrder(
        {
          customerId,
          restaurantId,
          deliveryAddress: "10 Khreshchatyk St",
          paymentMethod: "cash",
          items: [{ dishId: firstDishId, quantity: 2 }],
        },
        db!,
      );

      await expect(
        updateOrderItems(
          {
            orderId: order.id,
            expectedUpdatedAt: order.updatedAt,
            items: [
              { dishId: firstDishId, quantity: 1 },
              { dishId: secondDishId, quantity: 10 },
            ],
          },
          db!,
        ),
      ).rejects.toMatchObject({ code: "INSUFFICIENT_STOCK" });

      const unchanged = await db!.order.findUniqueOrThrow({
        where: { id: order.id },
        include: { items: true },
      });
      expect(unchanged.totalAmount.toString()).toBe("10");
      expect(unchanged.items).toHaveLength(1);
      expect(unchanged.items[0].quantity).toBe(2);
      await expect(
        db!.dish.findUniqueOrThrow({ where: { id: firstDishId } }),
      ).resolves.toMatchObject({ stockCount: 3 });
    });

    it("rejects stale expectedUpdatedAt and allows only one winner in concurrent race", async () => {
      const order = await checkoutOrder(
        {
          customerId,
          restaurantId,
          deliveryAddress: "10 Khreshchatyk St",
          paymentMethod: "cash",
          items: [{ dishId: firstDishId, quantity: 1 }],
        },
        db!,
      );

      const results = await Promise.allSettled([
        updateOrderItems(
          {
            orderId: order.id,
            expectedUpdatedAt: order.updatedAt,
            items: [{ dishId: firstDishId, quantity: 2 }],
          },
          db!,
        ),
        updateOrderItems(
          {
            orderId: order.id,
            expectedUpdatedAt: order.updatedAt,
            items: [{ dishId: firstDishId, quantity: 3 }],
          },
          db!,
        ),
      ]);

      const fulfilled = results.filter((r) => r.status === "fulfilled");
      const rejected = results.filter((r) => r.status === "rejected");

      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({
        code: "STALE_ORDER_UPDATE",
      });

      const finalOrder = await db!.order.findUniqueOrThrow({
        where: { id: order.id },
        include: { items: true },
      });
      const finalDish = await db!.dish.findUniqueOrThrow({
        where: { id: firstDishId },
      });
      expect(finalOrder.items[0].quantity + finalDish.stockCount).toBe(5);
    });

    it("handles concurrent add of the same new dish without leaking raw unique errors", async () => {
      const order = await checkoutOrder(
        {
          customerId,
          restaurantId,
          deliveryAddress: "10 Khreshchatyk St",
          paymentMethod: "cash",
          items: [{ dishId: firstDishId, quantity: 1 }],
        },
        db!,
      );

      const results = await Promise.allSettled([
        updateOrderItems(
          {
            orderId: order.id,
            expectedUpdatedAt: order.updatedAt,
            items: [
              { dishId: firstDishId, quantity: 1 },
              { dishId: secondDishId, quantity: 1 },
            ],
          },
          db!,
        ),
        updateOrderItems(
          {
            orderId: order.id,
            expectedUpdatedAt: order.updatedAt,
            items: [
              { dishId: firstDishId, quantity: 1 },
              { dishId: secondDishId, quantity: 2 },
            ],
          },
          db!,
        ),
      ]);

      const fulfilled = results.filter((r) => r.status === "fulfilled");
      const rejected = results.filter((r) => r.status === "rejected");

      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({
        code: "STALE_ORDER_UPDATE",
      });
    });

    it("allows reducing quantity of an unavailable dish but rejects increasing it", async () => {
      const order = await checkoutOrder(
        {
          customerId,
          restaurantId,
          deliveryAddress: "10 Khreshchatyk St",
          paymentMethod: "cash",
          items: [{ dishId: firstDishId, quantity: 2 }],
        },
        db!,
      );

      await db!.dish.update({
        where: { id: firstDishId },
        data: { isAvailable: false },
      });

      const reduced = await updateOrderItems(
        {
          orderId: order.id,
          expectedUpdatedAt: order.updatedAt,
          items: [{ dishId: firstDishId, quantity: 1 }],
        },
        db!,
      );
      expect(reduced.totalAmount.toString()).toBe("5");

      await expect(
        updateOrderItems(
          {
            orderId: order.id,
            expectedUpdatedAt: reduced.updatedAt,
            items: [{ dishId: firstDishId, quantity: 2 }],
          },
          db!,
        ),
      ).rejects.toMatchObject({ code: "DISH_UNAVAILABLE" });
    });
  });

  describe("deleteOrderItem", () => {
    it("deletes one item from unpaid created order, restores stock, and recalculates totals", async () => {
      const order = await checkoutOrder(
        {
          customerId,
          restaurantId,
          deliveryAddress: "10 Khreshchatyk St",
          paymentMethod: "card",
          items: [
            { dishId: firstDishId, quantity: 2 },
            { dishId: secondDishId, quantity: 1 },
          ],
        },
        db!,
      );

      const updated = await deleteOrderItem(
        { orderId: order.id, dishId: firstDishId },
        db!,
      );

      expect(updated.items).toHaveLength(1);
      expect(updated.items[0].dishId).toBe(secondDishId);
      expect(updated.totalAmount.toString()).toBe("3.5");
      expect(updated.payment?.amount.toString()).toBe("3.5");
      expect(updated.updatedAt.getTime()).toBeGreaterThan(
        order.updatedAt.getTime(),
      );

      await expect(
        db!.dish.findUniqueOrThrow({ where: { id: firstDishId } }),
      ).resolves.toMatchObject({ stockCount: 5 });
    });

    it("rejects deleting an item from paid or non-created orders", async () => {
      const order = await checkoutOrder(
        {
          customerId,
          restaurantId,
          deliveryAddress: "10 Khreshchatyk St",
          paymentMethod: "card",
          items: [
            { dishId: firstDishId, quantity: 1 },
            { dishId: secondDishId, quantity: 1 },
          ],
        },
        db!,
      );

      await db!.payment.update({
        where: { orderId: order.id },
        data: { status: "paid" },
      });

      await expect(
        deleteOrderItem({ orderId: order.id, dishId: firstDishId }, db!),
      ).rejects.toMatchObject({ code: "ORDER_ALREADY_PAID" });

      await db!.order.update({
        where: { id: order.id },
        data: { status: "delivering" },
      });

      await expect(
        deleteOrderItem({ orderId: order.id, dishId: firstDishId }, db!),
      ).rejects.toMatchObject({ code: "ORDER_NOT_EDITABLE" });
    });

    it("forbids deleting the last remaining line item", async () => {
      const order = await checkoutOrder(
        {
          customerId,
          restaurantId,
          deliveryAddress: "10 Khreshchatyk St",
          paymentMethod: "cash",
          items: [{ dishId: firstDishId, quantity: 2 }],
        },
        db!,
      );

      await expect(
        deleteOrderItem({ orderId: order.id, dishId: firstDishId }, db!),
      ).rejects.toMatchObject({ code: "LAST_ORDER_ITEM_FORBIDDEN" });

      const unchanged = await db!.order.findUniqueOrThrow({
        where: { id: order.id },
        include: { items: true },
      });
      expect(unchanged.items).toHaveLength(1);
      await expect(
        db!.dish.findUniqueOrThrow({ where: { id: firstDishId } }),
      ).resolves.toMatchObject({ stockCount: 3 });
    });

    it("rejects stale concurrent delete and allows only one winner", async () => {
      const order = await checkoutOrder(
        {
          customerId,
          restaurantId,
          deliveryAddress: "10 Khreshchatyk St",
          paymentMethod: "cash",
          items: [
            { dishId: firstDishId, quantity: 2 },
            { dishId: secondDishId, quantity: 1 },
          ],
        },
        db!,
      );

      const results = await Promise.allSettled([
        deleteOrderItem(
          {
            orderId: order.id,
            dishId: firstDishId,
            expectedUpdatedAt: order.updatedAt,
          },
          db!,
        ),
        deleteOrderItem(
          {
            orderId: order.id,
            dishId: firstDishId,
            expectedUpdatedAt: order.updatedAt,
          },
          db!,
        ),
      ]);

      const fulfilled = results.filter((r) => r.status === "fulfilled");
      const rejected = results.filter((r) => r.status === "rejected");

      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({
        code: "STALE_ORDER_UPDATE",
      });

      const finalOrder = await db!.order.findUniqueOrThrow({
        where: { id: order.id },
        include: { items: true },
      });
      expect(finalOrder.items).toHaveLength(1);
      await expect(
        db!.dish.findUniqueOrThrow({ where: { id: firstDishId } }),
      ).resolves.toMatchObject({ stockCount: 5 });
    });
  });

  describe("SELECT queries", () => {
    it("returns items of a specific order with dish details and line totals", async () => {
      const order = await checkoutOrder(
        {
          customerId,
          restaurantId,
          deliveryAddress: "10 Khreshchatyk St",
          paymentMethod: "cash",
          items: [
            { dishId: firstDishId, quantity: 2 },
            { dishId: secondDishId, quantity: 1 },
          ],
        },
        db!,
      );

      const result = await getOrderItems({ orderId: order.id }, db!);
      expect(result.orderId).toBe(order.id);
      expect(result.totalAmount.toString()).toBe("13.5");
      expect(result.items).toHaveLength(2);
      expect(result.items[0]).toMatchObject({
        dishId: firstDishId,
        dishName: "Borscht",
        quantity: 2,
      });
      expect(result.items[0].lineTotal.toString()).toBe("10");

      await expect(
        getOrderItems({ orderId: 999999 }, db!),
      ).rejects.toMatchObject({ code: "ORDER_NOT_FOUND" });
    });

    it("lists only delivered orders for reorder sorted newest first with pagination", async () => {
      const olderDelivered = await db!.order.create({
        data: {
          customerId,
          restaurantId,
          status: "delivered",
          paymentMethod: "cash",
          totalAmount: "5.00",
          deliveryAddress: "10 Khreshchatyk St",
          createdAt: new Date("2026-10-01T10:00:00Z"),
          items: {
            create: [{ dishId: firstDishId, quantity: 1, unitPrice: "5.00" }],
          },
        },
      });
      await db!.order.create({
        data: {
          customerId,
          restaurantId,
          status: "created",
          paymentMethod: "cash",
          totalAmount: "3.50",
          deliveryAddress: "10 Khreshchatyk St",
          createdAt: new Date("2026-11-01T10:00:00Z"),
          items: {
            create: [{ dishId: secondDishId, quantity: 1, unitPrice: "3.50" }],
          },
        },
      });
      const newerDelivered = await db!.order.create({
        data: {
          customerId,
          restaurantId,
          status: "delivered",
          paymentMethod: "card",
          totalAmount: "8.50",
          deliveryAddress: "12 Khreshchatyk St",
          createdAt: new Date("2026-11-15T10:00:00Z"),
          items: {
            create: [
              { dishId: firstDishId, quantity: 1, unitPrice: "5.00" },
              { dishId: secondDishId, quantity: 1, unitPrice: "3.50" },
            ],
          },
        },
      });

      const allDelivered = await listDeliveredOrdersForReorder(
        { customerId },
        db!,
      );
      expect(allDelivered.map((o) => o.id)).toEqual([
        newerDelivered.id,
        olderDelivered.id,
      ]);

      const page2 = await listDeliveredOrdersForReorder(
        { customerId, limit: 1, offset: 1 },
        db!,
      );
      expect(page2).toHaveLength(1);
      expect(page2[0].id).toBe(olderDelivered.id);
    });
  });

  describe("inc-015 contract: version token readable", () => {
    it("GET order items exposes updatedAt so clients can edit pre-existing orders", async () => {
      const order = await checkoutOrder(
        {
          customerId,
          restaurantId,
          items: [{ dishId: firstDishId, quantity: 1 }],
          paymentMethod: "cash",
          deliveryAddress: "Addr",
        },
        db!,
      );
      const view = await getOrderItems({ orderId: order.id }, db!);
      // without this token the optimistic-edit endpoint is uncallable
      // for any order the client did not just create itself
      expect((view as { updatedAt?: unknown }).updatedAt).toBeDefined();
    });
  });

  describe("Q6 getCustomerRetention", () => {
    it("computes cohort retention rate and average days to second delivered order", async () => {
      const oneTimeCustomer = await db!.customer.create({
        data: {
          fullName: "One Time",
          email: "onetime@example.test",
        },
      });
      const cancelledOnlyCustomer = await db!.customer.create({
        data: {
          fullName: "Cancelled Only",
          email: "cancelled@example.test",
        },
      });

      await db!.order.createMany({
        data: [
          {
            customerId,
            restaurantId,
            status: "delivered",
            paymentMethod: "cash",
            totalAmount: "5.00",
            deliveryAddress: "Addr 1",
            createdAt: new Date("2026-10-01T10:00:00.000Z"),
          },
          {
            customerId,
            restaurantId,
            status: "delivered",
            paymentMethod: "cash",
            totalAmount: "5.00",
            deliveryAddress: "Addr 1",
            createdAt: new Date("2026-10-11T10:00:00.000Z"),
          },
          {
            customerId: oneTimeCustomer.id,
            restaurantId,
            status: "delivered",
            paymentMethod: "card",
            totalAmount: "5.00",
            deliveryAddress: "Addr 2",
            createdAt: new Date("2026-10-05T10:00:00.000Z"),
          },
          {
            customerId: cancelledOnlyCustomer.id,
            restaurantId,
            status: "cancelled",
            paymentMethod: "card",
            totalAmount: "5.00",
            deliveryAddress: "Addr 3",
            createdAt: new Date("2026-10-06T10:00:00.000Z"),
          },
        ],
      });

      const cohorts = await getCustomerRetention({}, db!);

      expect(cohorts).toEqual([
        {
          cohortMonth: "2026-10",
          cohortCustomers: 2,
          retainedCustomers: 1,
          retentionRatePct: "50",
          avgDaysToSecondOrder: "10",
        },
      ]);
    });

    it("does not re-cohort customers whose first order predates the window", async () => {
      // inc-014 regression: a May customer with June/July repeats must NOT
      // become a "new" June cohort member — cohorts are first-EVER order months.
      const earlyBird = await db!.customer.create({
        data: { fullName: "Early Bird", email: "earlybird@example.test" },
      });
      const mk = (at: string) => ({
        customerId: earlyBird.id,
        restaurantId,
        status: "delivered",
        paymentMethod: "cash",
        totalAmount: "5.00",
        deliveryAddress: "Addr",
        createdAt: new Date(at),
      });
      await db!.order.createMany({
        data: [
          mk("2026-05-15T10:00:00.000Z"),
          mk("2026-06-10T10:00:00.000Z"),
          mk("2026-07-05T10:00:00.000Z"),
        ],
      });

      const cohorts = await getCustomerRetention(
        {
          from: "2026-06-01T00:00:00.000Z",
          to: "2026-08-01T00:00:00.000Z",
        },
        db!,
      );
      expect(cohorts).toEqual([]);
    });
  });
});
