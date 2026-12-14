// Owner: Denys Stepanenko (@ezpectus)
// Files: test/integration/courier-assignment.test.ts
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { assignCourier } from "../../src/services/courier-service";

const testUrl = process.env.TEST_DATABASE_URL;

if (testUrl) {
  const databaseName = new URL(testUrl).pathname.slice(1);
  if (!databaseName.endsWith("_test")) {
    throw new Error("TEST_DATABASE_URL must target a database ending in _test");
  }
}

const db = testUrl ? new PrismaClient({ datasourceUrl: testUrl }) : undefined;
const integrationDescribe = db ? describe : describe.skip;

integrationDescribe("courier assignment race", () => {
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

  async function seedOrderAndCouriers() {
    const customer = await db!.customer.create({
      data: { fullName: "Race Customer", email: "race@example.com" },
    });
    const restaurant = await db!.restaurant.create({
      data: { name: "Race Restaurant", city: "Kyiv" },
    });
    const order = await db!.order.create({
      data: {
        customerId: customer.id,
        restaurantId: restaurant.id,
        paymentMethod: "cash",
        totalAmount: "100.00",
        deliveryAddress: "A",
      },
    });
    const courierA = await db!.courier.create({
      data: { fullName: "Courier A", phone: "001", vehicleType: "bike" },
    });
    const courierB = await db!.courier.create({
      data: { fullName: "Courier B", phone: "002", vehicleType: "car" },
    });
    return { order, courierA, courierB };
  }

  it("assigns an active courier to an unassigned order", async () => {
    const { order, courierA } = await seedOrderAndCouriers();

    const result = await assignCourier(
      { orderId: order.id, courierId: courierA.id },
      db!,
    );
    expect(result).toEqual({
      orderId: order.id,
      courierId: courierA.id,
      assigned: true,
    });

    const reloaded = await db!.order.findUnique({ where: { id: order.id } });
    expect(reloaded!.courierId).toBe(courierA.id);
  });

  it("exactly one of two concurrent assignments wins the race", async () => {
    const { order, courierA, courierB } = await seedOrderAndCouriers();

    const results = await Promise.allSettled([
      assignCourier({ orderId: order.id, courierId: courierA.id }, db!),
      assignCourier({ orderId: order.id, courierId: courierB.id }, db!),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({
      code: "ORDER_ALREADY_ASSIGNED",
    });

    const reloaded = await db!.order.findUnique({ where: { id: order.id } });
    expect([courierA.id, courierB.id]).toContain(reloaded!.courierId);
  });

  it("rejects assignment to orders in terminal states", async () => {
    const { order, courierA } = await seedOrderAndCouriers();

    await db!.order.update({ where: { id: order.id }, data: { status: "cancelled" } });
    await expect(assignCourier({ orderId: order.id, courierId: courierA.id }, db!)).rejects.toMatchObject({
      code: "ORDER_NOT_DISPATCHABLE",
      statusCode: 409,
    });

    await db!.order.update({ where: { id: order.id }, data: { status: "delivered" } });
    await expect(assignCourier({ orderId: order.id, courierId: courierA.id }, db!)).rejects.toMatchObject({
      code: "ORDER_NOT_DISPATCHABLE",
      statusCode: 409,
    });

    const reloaded = await db!.order.findUnique({ where: { id: order.id } });
    expect(reloaded!.courierId).toBeNull();
  });

  it("returns 409 when assigning to an already assigned order", async () => {
    const { order, courierA, courierB } = await seedOrderAndCouriers();
    await assignCourier({ orderId: order.id, courierId: courierA.id }, db!);

    await expect(
      assignCourier({ orderId: order.id, courierId: courierB.id }, db!),
    ).rejects.toMatchObject({ code: "ORDER_ALREADY_ASSIGNED" });
  });

  it("returns 404 for a nonexistent order", async () => {
    const { courierA } = await seedOrderAndCouriers();

    await expect(
      assignCourier({ orderId: 424242, courierId: courierA.id }, db!),
    ).rejects.toMatchObject({ code: "ORDER_NOT_FOUND" });
  });

  it("returns 404 for an inactive or nonexistent courier", async () => {
    const { order, courierA } = await seedOrderAndCouriers();
    await db!.courier.update({
      where: { id: courierA.id },
      data: { isActive: false },
    });

    await expect(
      assignCourier({ orderId: order.id, courierId: courierA.id }, db!),
    ).rejects.toMatchObject({ code: "COURIER_NOT_FOUND" });
    await expect(
      assignCourier({ orderId: order.id, courierId: 424242 }, db!),
    ).rejects.toMatchObject({ code: "COURIER_NOT_FOUND" });
  });
});
