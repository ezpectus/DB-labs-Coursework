// Owner: Oleksii Taraiev (@Jutsu78)
// Files: test/integration/delivery-m3.test.ts
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import {
  batchOnboardCouriers,
  deactivateCourier,
  getDeliveryAnalytics,
  listActiveCouriersByVehicle,
  listOrdersAwaitingCourier,
  transitionOrderStatus,
} from "../../src/services/delivery-service";

const testUrl = process.env.TEST_DATABASE_URL;
if (testUrl && !new URL(testUrl).pathname.slice(1).endsWith("_test")) {
  throw new Error("TEST_DATABASE_URL must target a database ending in _test");
}
const db = testUrl ? new PrismaClient({ datasourceUrl: testUrl }) : undefined;
const integrationDescribe = db ? describe : describe.skip;

integrationDescribe("M3 couriers and delivery workflow", () => {
  beforeEach(async () => {
    await db!.payment.deleteMany();
    await db!.orderItem.deleteMany();
    await db!.order.deleteMany();
    await db!.dish.deleteMany();
    await db!.dishCategory.deleteMany();
    await db!.customer.deleteMany();
    await db!.restaurant.deleteMany();
    await db!.courier.deleteMany();
  });

  afterAll(async () => {
    await db!.$disconnect();
  });

  async function seedCustomerAndRestaurant() {
    const customer = await db!.customer.create({
      data: { fullName: "Delivery Customer", email: "delivery@example.com" },
    });
    const restaurant = await db!.restaurant.create({
      data: { name: "Fast Kitchen", city: "Kyiv" },
    });
    return { customer, restaurant };
  }

  async function createOrder(params: {
    customerId: number;
    restaurantId: number;
    courierId?: number | null;
    status?: string;
    totalAmount?: string;
    createdAt?: Date;
    updatedAt?: Date;
  }) {
    return db!.order.create({
      data: {
        customerId: params.customerId,
        restaurantId: params.restaurantId,
        courierId: params.courierId ?? null,
        status: params.status ?? "created",
        paymentMethod: "cash",
        totalAmount: params.totalAmount ?? "250.00",
        deliveryAddress: "Khreshchatyk, 10",
        ...(params.createdAt ? { createdAt: params.createdAt } : {}),
        ...(params.updatedAt ? { updatedAt: params.updatedAt } : {}),
      },
    });
  }

  it("onboards and dispatches a batch of couriers atomically", async () => {
    const { customer, restaurant } = await seedCustomerAndRestaurant();
    const order = await createOrder({
      customerId: customer.id,
      restaurantId: restaurant.id,
      status: "confirmed",
    });

    const result = await batchOnboardCouriers(
      {
        couriers: [
          {
            fullName: "Taras Bondar",
            phone: "+380671110001",
            vehicleType: "bike",
            orderId: order.id,
          },
          {
            fullName: "Iryna Melnyk",
            phone: "+380671110002",
            vehicleType: "scooter",
          },
        ],
      },
      db!,
    );

    expect(result.couriers).toHaveLength(2);
    expect(result.couriers[0].assignedOrderId).toBe(order.id);
    expect(result.couriers[1].assignedOrderId).toBeNull();

    const updatedOrder = await db!.order.findUniqueOrThrow({
      where: { id: order.id },
    });
    expect(updatedOrder.courierId).toBe(result.couriers[0].id);
    expect(await db!.courier.count()).toBe(2);
  });

  it("rolls back entire batch when a later courier hits duplicate phone in DB", async () => {
    await db!.courier.create({
      data: {
        fullName: "Existing Courier",
        phone: "+380671119999",
        vehicleType: "car",
      },
    });

    await expect(
      batchOnboardCouriers(
        {
          couriers: [
            { fullName: "Valid First", phone: "+380671110010", vehicleType: "bike" },
            { fullName: "Duplicate Second", phone: "+380671119999", vehicleType: "car" },
          ],
        },
        db!,
      ),
    ).rejects.toMatchObject({ code: "COURIER_PHONE_ALREADY_EXISTS", statusCode: 409 });

    expect(await db!.courier.count()).toBe(1);
  });

  it("rolls back entire batch when a later dispatch target order is missing or non-dispatchable", async () => {
    const { customer, restaurant } = await seedCustomerAndRestaurant();
    const waitingOrder = await createOrder({
      customerId: customer.id,
      restaurantId: restaurant.id,
      status: "confirmed",
    });

    await expect(
      batchOnboardCouriers(
        {
          couriers: [
            {
              fullName: "First Courier",
              phone: "+380671110021",
              vehicleType: "bike",
              orderId: waitingOrder.id,
            },
            {
              fullName: "Second Courier",
              phone: "+380671110022",
              vehicleType: "car",
              orderId: 2147483647,
            },
          ],
        },
        db!,
      ),
    ).rejects.toMatchObject({ code: "ORDER_NOT_FOUND", statusCode: 404 });

    expect(await db!.courier.count()).toBe(0);
    const reloaded = await db!.order.findUniqueOrThrow({
      where: { id: waitingOrder.id },
    });
    expect(reloaded.courierId).toBeNull();
  });

  it("transitions order status through canonical chain and enforces courier and terminal rules", async () => {
    const { customer, restaurant } = await seedCustomerAndRestaurant();
    const courier = await db!.courier.create({
      data: { fullName: "Step Courier", phone: "+380671110030", vehicleType: "bike" },
    });
    const order = await createOrder({
      customerId: customer.id,
      restaurantId: restaurant.id,
      status: "created",
    });

    await expect(
      transitionOrderStatus(
        { orderId: order.id, expectedStatus: "created", nextStatus: "delivered" },
        db!,
      ),
    ).rejects.toMatchObject({ code: "INVALID_STATUS_TRANSITION", statusCode: 409 });

    await transitionOrderStatus(
      { orderId: order.id, expectedStatus: "created", nextStatus: "confirmed" },
      db!,
    );

    await expect(
      transitionOrderStatus(
        { orderId: order.id, expectedStatus: "confirmed", nextStatus: "delivering" },
        db!,
      ),
    ).rejects.toMatchObject({ code: "COURIER_REQUIRED", statusCode: 409 });

    await db!.order.update({
      where: { id: order.id },
      data: { courierId: courier.id },
    });

    await transitionOrderStatus(
      { orderId: order.id, expectedStatus: "confirmed", nextStatus: "delivering" },
      db!,
    );

    await expect(
      transitionOrderStatus(
        { orderId: order.id, expectedStatus: "delivering", nextStatus: "cancelled" },
        db!,
      ),
    ).rejects.toMatchObject({ code: "INVALID_STATUS_TRANSITION", statusCode: 409 });

    const finalResult = await transitionOrderStatus(
      { orderId: order.id, expectedStatus: "delivering", nextStatus: "delivered" },
      db!,
    );
    expect(finalResult.status).toBe("delivered");

    await expect(
      transitionOrderStatus(
        { orderId: order.id, expectedStatus: "delivered", nextStatus: "cancelled" },
        db!,
      ),
    ).rejects.toMatchObject({ code: "INVALID_STATUS_TRANSITION", statusCode: 409 });

    await expect(
      transitionOrderStatus(
        { orderId: 2147483647, expectedStatus: "created", nextStatus: "confirmed" },
        db!,
      ),
    ).rejects.toMatchObject({ code: "ORDER_NOT_FOUND", statusCode: 404 });
  });

  it("allows exactly one of two concurrent status transitions from the same state", async () => {
    const { customer, restaurant } = await seedCustomerAndRestaurant();
    const courier = await db!.courier.create({
      data: { fullName: "Race Courier", phone: "+380671110040", vehicleType: "scooter" },
    });
    const order = await createOrder({
      customerId: customer.id,
      restaurantId: restaurant.id,
      courierId: courier.id,
      status: "confirmed",
    });

    const results = await Promise.allSettled([
      transitionOrderStatus(
        { orderId: order.id, expectedStatus: "confirmed", nextStatus: "delivering" },
        db!,
      ),
      transitionOrderStatus(
        { orderId: order.id, expectedStatus: "confirmed", nextStatus: "cancelled" },
        db!,
      ),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({
      code: "STALE_ORDER_STATUS",
      statusCode: 409,
    });

    const reloaded = await db!.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(["delivering", "cancelled"]).toContain(reloaded.status);
  });

  it("deactivates a courier without deleting historical orders and rejects duplicate deactivation", async () => {
    const { customer, restaurant } = await seedCustomerAndRestaurant();
    const courier = await db!.courier.create({
      data: { fullName: "Retired Courier", phone: "+380671110050", vehicleType: "car" },
    });
    const order = await createOrder({
      customerId: customer.id,
      restaurantId: restaurant.id,
      courierId: courier.id,
      status: "delivered",
    });

    const deactivated = await deactivateCourier({ courierId: courier.id }, db!);
    expect(deactivated.isActive).toBe(false);

    const historicalOrder = await db!.order.findUniqueOrThrow({
      where: { id: order.id },
    });
    expect(historicalOrder.courierId).toBe(courier.id);

    await expect(
      deactivateCourier({ courierId: courier.id }, db!),
    ).rejects.toMatchObject({ code: "COURIER_ALREADY_INACTIVE", statusCode: 409 });

    await expect(
      deactivateCourier({ courierId: 2147483647 }, db!),
    ).rejects.toMatchObject({ code: "COURIER_NOT_FOUND", statusCode: 404 });
  });

  it("lists orders awaiting a courier in FIFO order and active couriers by vehicle", async () => {
    const { customer, restaurant } = await seedCustomerAndRestaurant();
    const activeBike = await db!.courier.create({
      data: { fullName: "Active Bike", phone: "+380671110061", vehicleType: "bike", isActive: true },
    });
    await db!.courier.create({
      data: { fullName: "Inactive Bike", phone: "+380671110062", vehicleType: "bike", isActive: false },
    });
    await db!.courier.create({
      data: { fullName: "Active Car", phone: "+380671110063", vehicleType: "car", isActive: true },
    });

    const firstWaiting = await createOrder({
      customerId: customer.id,
      restaurantId: restaurant.id,
      status: "created",
      createdAt: new Date("2026-12-10T10:00:00Z"),
    });
    const secondWaiting = await createOrder({
      customerId: customer.id,
      restaurantId: restaurant.id,
      status: "confirmed",
      createdAt: new Date("2026-12-10T10:05:00Z"),
    });
    await createOrder({
      customerId: customer.id,
      restaurantId: restaurant.id,
      courierId: activeBike.id,
      status: "confirmed",
    });
    await createOrder({
      customerId: customer.id,
      restaurantId: restaurant.id,
      status: "cancelled",
    });

    const awaiting = await listOrdersAwaitingCourier({ page: 1, limit: 10 }, db!);
    expect(awaiting.total).toBe(2);
    expect(awaiting.items.map((o) => o.id)).toEqual([firstWaiting.id, secondWaiting.id]);

    const confirmedOnly = await listOrdersAwaitingCourier(
      { status: "confirmed" },
      db!,
    );
    expect(confirmedOnly.items.map((o) => o.id)).toEqual([secondWaiting.id]);

    const bikes = await listActiveCouriersByVehicle({ vehicleType: "bike" }, db!);
    expect(bikes.map((c) => c.id)).toEqual([activeBike.id]);
  });

  it("Q3 computes weighted delivery proxy analytics across couriers and vehicle types", async () => {
    const { customer, restaurant } = await seedCustomerAndRestaurant();
    const bikeFast = await db!.courier.create({
      data: { fullName: "Bike Fast", phone: "+380671110071", vehicleType: "bike", isActive: true },
    });
    const bikeRetired = await db!.courier.create({
      data: { fullName: "Bike Retired", phone: "+380671110072", vehicleType: "bike", isActive: false },
    });
    const carOne = await db!.courier.create({
      data: { fullName: "Car One", phone: "+380671110073", vehicleType: "car", isActive: true },
    });

    await createOrder({
      customerId: customer.id,
      restaurantId: restaurant.id,
      courierId: bikeFast.id,
      status: "delivered",
      totalAmount: "200.00",
      createdAt: new Date("2026-12-10T10:00:00Z"),
      updatedAt: new Date("2026-12-10T10:10:00Z"),
    });
    await createOrder({
      customerId: customer.id,
      restaurantId: restaurant.id,
      courierId: bikeFast.id,
      status: "delivered",
      totalAmount: "300.00",
      createdAt: new Date("2026-12-10T11:00:00Z"),
      updatedAt: new Date("2026-12-10T11:20:00Z"),
    });
    await createOrder({
      customerId: customer.id,
      restaurantId: restaurant.id,
      courierId: bikeRetired.id,
      status: "delivered",
      totalAmount: "150.00",
      createdAt: new Date("2026-12-10T12:00:00Z"),
      updatedAt: new Date("2026-12-10T12:30:00Z"),
    });
    await createOrder({
      customerId: customer.id,
      restaurantId: restaurant.id,
      courierId: carOne.id,
      status: "delivered",
      totalAmount: "400.00",
      createdAt: new Date("2026-12-10T13:00:00Z"),
      updatedAt: new Date("2026-12-10T13:40:00Z"),
    });
    await createOrder({
      customerId: customer.id,
      restaurantId: restaurant.id,
      courierId: bikeFast.id,
      status: "cancelled",
      totalAmount: "999.00",
      createdAt: new Date("2026-12-10T14:00:00Z"),
      updatedAt: new Date("2026-12-10T16:00:00Z"),
    });

    const rows = await getDeliveryAnalytics(db!);
    expect(rows).toHaveLength(3);

    const fastRow = rows.find((r) => r.courierId === bikeFast.id)!;
    expect(fastRow.deliveredOrders).toBe(2);
    expect(fastRow.avgProxyDeliveryMinutes.toFixed(2)).toBe("15.00");
    expect(fastRow.minProxyDeliveryMinutes.toFixed(2)).toBe("10.00");
    expect(fastRow.maxProxyDeliveryMinutes.toFixed(2)).toBe("20.00");
    expect(fastRow.totalDeliveredAmount.toFixed(2)).toBe("500.00");
    expect(fastRow.vehicleAvgProxyMinutes.toFixed(2)).toBe("20.00");
    expect(fastRow.vehicleRank).toBe(1);

    const retiredRow = rows.find((r) => r.courierId === bikeRetired.id)!;
    expect(retiredRow.isActive).toBe(false);
    expect(retiredRow.deliveredOrders).toBe(1);
    expect(retiredRow.avgProxyDeliveryMinutes.toFixed(2)).toBe("30.00");
    expect(retiredRow.vehicleAvgProxyMinutes.toFixed(2)).toBe("20.00");
    expect(retiredRow.vehicleRank).toBe(2);

    const carRow = rows.find((r) => r.courierId === carOne.id)!;
    expect(carRow.avgProxyDeliveryMinutes.toFixed(2)).toBe("40.00");
    expect(carRow.vehicleAvgProxyMinutes.toFixed(2)).toBe("40.00");
    expect(carRow.vehicleRank).toBe(1);
  });
});