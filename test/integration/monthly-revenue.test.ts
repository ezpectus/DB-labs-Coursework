// Owner: Denys Stepanenko (@ezpectus)
// Files: test/integration/monthly-revenue.test.ts
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { getMonthlyRevenue } from "../../src/services/analytics-service";

const testUrl = process.env.TEST_DATABASE_URL;

if (testUrl) {
  const databaseName = new URL(testUrl).pathname.slice(1);
  if (!databaseName.endsWith("_test")) {
    throw new Error("TEST_DATABASE_URL must target a database ending in _test");
  }
}

const db = testUrl ? new PrismaClient({ datasourceUrl: testUrl }) : undefined;
const integrationDescribe = db ? describe : describe.skip;

integrationDescribe("Q1 monthly revenue per restaurant", () => {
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
      data: { name: "Alpha", city: "Kyiv" },
    });
    const restaurantB = await db.restaurant.create({
      data: { name: "Beta", city: "Lviv" },
    });
    const customer = await db.customer.create({
      data: { fullName: "Revenue Customer", email: "revenue@example.test" },
    });

    restaurantAId = restaurantA.id;
    restaurantBId = restaurantB.id;

    const orders = [
      { restaurantId: restaurantA.id, status: "delivered", total: "100.00", at: new Date(Date.UTC(2026, 0, 10, 12)) },
      { restaurantId: restaurantA.id, status: "delivered", total: "50.00", at: new Date(Date.UTC(2026, 0, 20, 12)) },
      { restaurantId: restaurantA.id, status: "created", total: "999.00", at: new Date(Date.UTC(2026, 0, 15, 12)) },
      { restaurantId: restaurantA.id, status: "cancelled", total: "888.00", at: new Date(Date.UTC(2026, 0, 16, 12)) },
      { restaurantId: restaurantA.id, status: "delivered", total: "70.00", at: new Date(Date.UTC(2026, 1, 10, 12)) },
      { restaurantId: restaurantB.id, status: "delivered", total: "30.00", at: new Date(Date.UTC(2026, 0, 12, 12)) },
    ];

    for (const order of orders) {
      await db.order.create({
        data: {
          customerId: customer.id,
          restaurantId: order.restaurantId,
          status: order.status,
          paymentMethod: "cash",
          totalAmount: order.total,
          deliveryAddress: "12 Main Street",
          createdAt: order.at,
        },
      });
    }
  });

  afterAll(async () => {
    await db?.$disconnect();
  });

  it("groups revenue by restaurant and month, delivered orders only", async () => {
    const rows = await getMonthlyRevenue(db!);

    expect(rows).toHaveLength(3);

    const alphaJan = rows.find(
      (row) => row.restaurantId === restaurantAId && row.month.getUTCMonth() === 0,
    );
    const alphaFeb = rows.find(
      (row) => row.restaurantId === restaurantAId && row.month.getUTCMonth() === 1,
    );
    const betaJan = rows.find(
      (row) => row.restaurantId === restaurantBId && row.month.getUTCMonth() === 0,
    );

    expect(alphaJan).toBeDefined();
    expect(alphaJan!.orderCount).toBe(2);
    expect(alphaJan!.revenue.toString()).toBe("150");
    expect(alphaJan!.restaurantName).toBe("Alpha");

    expect(alphaFeb).toBeDefined();
    expect(alphaFeb!.orderCount).toBe(1);
    expect(alphaFeb!.revenue.toString()).toBe("70");

    expect(betaJan).toBeDefined();
    expect(betaJan!.orderCount).toBe(1);
    expect(betaJan!.revenue.toString()).toBe("30");
  });

  it("orders rows by month descending, then revenue descending", async () => {
    const rows = await getMonthlyRevenue(db!);

    expect(rows[0].month.getUTCMonth()).toBe(1);
    expect(rows[1].month.getUTCMonth()).toBe(0);
    expect(rows[1].revenue.greaterThan(rows[2].revenue)).toBe(true);
  });
});
