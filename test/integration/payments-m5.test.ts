// Owner: Andrey Konkus (@konkusandrey-gif)
// Files: test/integration/payments-m5.test.ts
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import {
  batchSettleCodOrders,
  deletePendingPayment,
  listOrdersWithPaymentStatus,
  listPayments,
  refundPayment,
} from "../../src/services/payment-service";

const testUrl = process.env.TEST_DATABASE_URL;

if (testUrl) {
  const databaseName = new URL(testUrl).pathname.slice(1);
  if (!databaseName.endsWith("_test")) {
    throw new Error("TEST_DATABASE_URL must target a database ending in _test");
  }
}

const db = testUrl ? new PrismaClient({ datasourceUrl: testUrl }) : undefined;
const integrationDescribe = db ? describe : describe.skip;

integrationDescribe("M5 payments & settlement", () => {
  beforeEach(async () => {
    if (!db) return;

    await db.payment.deleteMany();
    await db.orderItem.deleteMany();
    await db.order.deleteMany();
    await db.dish.deleteMany();
    await db.customer.deleteMany();
    await db.restaurant.deleteMany();
    await db.courier.deleteMany();
  });

  afterAll(async () => {
    if (db) await db.$disconnect();
  });

  async function seedBaseEntities() {
    const customer = await db!.customer.create({
      data: { fullName: "Payment Customer", email: "pay@example.com" },
    });
    const restaurant = await db!.restaurant.create({
      data: { name: "Payment Bistro", city: "Kyiv" },
    });
    return { customer, restaurant };
  }

  it("batch-settles multiple delivered cash orders atomically", async () => {
    const { customer, restaurant } = await seedBaseEntities();

    const order1 = await db!.order.create({
      data: {
        customerId: customer.id,
        restaurantId: restaurant.id,
        status: "delivered",
        paymentMethod: "cash",
        totalAmount: "150.00",
        deliveryAddress: "Street 1",
      },
    });
    const order2 = await db!.order.create({
      data: {
        customerId: customer.id,
        restaurantId: restaurant.id,
        status: "delivered",
        paymentMethod: "cash",
        totalAmount: "220.50",
        deliveryAddress: "Street 2",
      },
    });

    const payments = await batchSettleCodOrders(
      { orderIds: [order1.id, order2.id] },
      db!,
    );

    expect(payments).toHaveLength(2);
    expect(payments.map((p) => p.status)).toEqual(["paid", "paid"]);
    expect(payments.map((p) => p.method)).toEqual(["cash", "cash"]);

    const countInDb = await db!.payment.count();
    expect(countInDb).toBe(2);
  });

  it("rolls back entire COD batch if any order is not delivered", async () => {
    const { customer, restaurant } = await seedBaseEntities();

    const validOrder = await db!.order.create({
      data: {
        customerId: customer.id,
        restaurantId: restaurant.id,
        status: "delivered",
        paymentMethod: "cash",
        totalAmount: "100.00",
        deliveryAddress: "Street 1",
      },
    });
    const undeliveredOrder = await db!.order.create({
      data: {
        customerId: customer.id,
        restaurantId: restaurant.id,
        status: "delivering",
        paymentMethod: "cash",
        totalAmount: "180.00",
        deliveryAddress: "Street 2",
      },
    });

    await expect(
      batchSettleCodOrders(
        { orderIds: [validOrder.id, undeliveredOrder.id] },
        db!,
      ),
    ).rejects.toMatchObject({ code: "ORDER_NOT_DELIVERED", statusCode: 409 });

    const countInDb = await db!.payment.count();
    expect(countInDb).toBe(0);
  });

  it("allows only one winner on concurrent refund race", async () => {
    const { customer, restaurant } = await seedBaseEntities();

    const order = await db!.order.create({
      data: {
        customerId: customer.id,
        restaurantId: restaurant.id,
        status: "delivered",
        paymentMethod: "card",
        totalAmount: "300.00",
        deliveryAddress: "Street 3",
      },
    });
    const payment = await db!.payment.create({
      data: {
        orderId: order.id,
        amount: "300.00",
        method: "card",
        status: "paid",
      },
    });

    const results = await Promise.allSettled([
      refundPayment({ paymentId: payment.id }, db!),
      refundPayment({ paymentId: payment.id }, db!),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({
      code: "PAYMENT_ALREADY_REFUNDED",
      statusCode: 409,
    });

    const reloaded = await db!.payment.findUnique({ where: { id: payment.id } });
    expect(reloaded?.status).toBe("refunded");
  });

  it("hard-deletes pending payment for cancelled order or stale timeout", async () => {
    const { customer, restaurant } = await seedBaseEntities();

    const cancelledOrder = await db!.order.create({
      data: {
        customerId: customer.id,
        restaurantId: restaurant.id,
        status: "cancelled",
        paymentMethod: "card",
        totalAmount: "90.00",
        deliveryAddress: "Street 4",
      },
    });
    const cancelledPayment = await db!.payment.create({
      data: {
        orderId: cancelledOrder.id,
        amount: "90.00",
        method: "card",
        status: "pending",
      },
    });

    const activeOrder = await db!.order.create({
      data: {
        customerId: customer.id,
        restaurantId: restaurant.id,
        status: "created",
        paymentMethod: "card",
        totalAmount: "110.00",
        deliveryAddress: "Street 5",
      },
    });
    const freshPayment = await db!.payment.create({
      data: {
        orderId: activeOrder.id,
        amount: "110.00",
        method: "card",
        status: "pending",
      },
    });

    const deleted = await deletePendingPayment(
      { paymentId: cancelledPayment.id },
      db!,
    );
    expect(deleted).toEqual({ deletedId: cancelledPayment.id });

    await expect(
      deletePendingPayment(
        { paymentId: freshPayment.id, olderThanMinutes: 60 },
        db!,
      ),
    ).rejects.toMatchObject({ code: "PAYMENT_NOT_STALE", statusCode: 409 });
  });

  it("filters payments and joins payment status onto orders list", async () => {
    const { customer, restaurant } = await seedBaseEntities();

    const paidOrder = await db!.order.create({
      data: {
        customerId: customer.id,
        restaurantId: restaurant.id,
        status: "delivered",
        paymentMethod: "card",
        totalAmount: "200.00",
        deliveryAddress: "Street 6",
      },
    });
    await db!.payment.create({
      data: {
        orderId: paidOrder.id,
        amount: "200.00",
        method: "card",
        status: "paid",
      },
    });

    const unpaidCashOrder = await db!.order.create({
      data: {
        customerId: customer.id,
        restaurantId: restaurant.id,
        status: "delivered",
        paymentMethod: "cash",
        totalAmount: "125.00",
        deliveryAddress: "Street 7",
      },
    });

    const paymentsPage = await listPayments(
      { method: "card", status: "paid", page: 1, limit: 10 },
      db!,
    );
    expect(paymentsPage.total).toBe(1);
    expect(paymentsPage.items[0]?.orderId).toBe(paidOrder.id);

    const unpaidOrders = await listOrdersWithPaymentStatus(
      { paymentStatus: "unpaid", page: 1, limit: 10 },
      db!,
    );
    expect(unpaidOrders.total).toBe(1);
    expect(unpaidOrders.items[0]?.id).toBe(unpaidCashOrder.id);
    expect(unpaidOrders.items[0]?.paymentStatus).toBe("unpaid");
  });
});
