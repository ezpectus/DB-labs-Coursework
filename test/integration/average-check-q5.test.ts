// Owner: Andrey Konkus (@konkusandrey-gif)
// Files: test/integration/average-check-q5.test.ts
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { getAverageCheckPerRestaurant } from "../../src/services/analytics-service";

const testUrl = process.env.TEST_DATABASE_URL;

if (testUrl) {
  const databaseName = new URL(testUrl).pathname.slice(1);
  if (!databaseName.endsWith("_test")) {
    throw new Error("TEST_DATABASE_URL must target a database ending in _test");
  }
}

const db = testUrl ? new PrismaClient({ datasourceUrl: testUrl }) : undefined;
const integrationDescribe = db ? describe : describe.skip;

integrationDescribe("Q5 average check per restaurant and month", () => {
  let restaurantAId: number;
  let restaurantBId: number;

  beforeEach(async () => {
    if (!db) return;

    await db.payment.deleteMany();
    await db.orderItem.deleteMany();
    await db.order.deleteMany();
    await db.dish.deleteMany();
    await db.customer.deleteMany();
    await db.restaurant.deleteMany();

    const restaurantA = await db.restaurant.create({
      data: { name: "Alpha Bistro", city: "Kyiv" },
    });
    const restaurantB = await db.restaurant.create({
      data: { name: "Beta Sushi", city: "Lviv" },
    });
    const customer = await db.customer.create({
      data: { fullName: "Analytics Customer", email: "avg@example.test" },
    });

    restaurantAId = restaurantA.id;
    restaurantBId = restaurantB.id;

    const orders = [
      {
        restaurantId: restaurantA.id,
        status: "delivered",
        total: "100.00",
        at: new Date(Date.UTC(2026, 0, 10, 12)),
      },
      {
        restaurantId: restaurantA.id,
        status: "delivered",
        total: "200.00",
        at: new Date(Date.UTC(2026, 0, 20, 12)),
      },
      {
        restaurantId: restaurantA.id,
        status: "cancelled",
        total: "999.00",
        at: new Date(Date.UTC(2026, 0, 22, 12)),
      },
      {
        restaurantId: restaurantA.id,
        status: "delivered",
        total: "300.00",
        at: new Date(Date.UTC(2026, 1, 15, 12)),
      },
      {
        restaurantId: restaurantB.id,
        status: "delivered",
        total: "120.00",
        at: new Date(Date.UTC(2026, 0, 12, 12)),
      },
    ];

    for (const order of orders) {
      await db.order.create({
        data: {
          customerId: customer.id,
          restaurantId: order.restaurantId,
          status: order.status,
          paymentMethod: "card",
          totalAmount: order.total,
          deliveryAddress: "15 Main Street",
          createdAt: order.at,
        },
      });
    }
  });

  afterAll(async () => {
    if (db) await db.$disconnect();
  });

  it("computes monthly average check and overall restaurant average via window function", async () => {
    const rows = await getAverageCheckPerRestaurant(db!);

    expect(rows).toHaveLength(3);

    const alphaJan = rows.find(
      (r) => r.restaurantId === restaurantAId && r.month.getUTCMonth() === 0,
    );
    const alphaFeb = rows.find(
      (r) => r.restaurantId === restaurantAId && r.month.getUTCMonth() === 1,
    );
    const betaJan = rows.find(
      (r) => r.restaurantId === restaurantBId && r.month.getUTCMonth() === 0,
    );

    expect(alphaJan).toBeDefined();
    expect(alphaJan!.orderCount).toBe(2);
    expect(alphaJan!.avgCheck.toString()).toBe("150");
    // Overall Alpha: (100 + 200 + 300) / 3 = 200
    expect(alphaJan!.restaurantOverallAvg.toString()).toBe("200");

    expect(alphaFeb).toBeDefined();
    expect(alphaFeb!.orderCount).toBe(1);
    expect(alphaFeb!.avgCheck.toString()).toBe("300");
    expect(alphaFeb!.restaurantOverallAvg.toString()).toBe("200");

    expect(betaJan).toBeDefined();
    expect(betaJan!.orderCount).toBe(1);
    expect(betaJan!.avgCheck.toString()).toBe("120");
    expect(betaJan!.restaurantOverallAvg.toString()).toBe("120");
  });
});
