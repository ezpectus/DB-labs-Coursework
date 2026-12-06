// Owner: Denys Stepanenko (@ezpectus)
// Files: test/integration/customer-soft-delete.test.ts
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { checkoutOrder } from "../../src/services/checkout-service";
import { deleteCustomer } from "../../src/services/customer-service";

const testUrl = process.env.TEST_DATABASE_URL;

if (testUrl) {
  const databaseName = new URL(testUrl).pathname.slice(1);
  if (!databaseName.endsWith("_test")) {
    throw new Error("TEST_DATABASE_URL must target a database ending in _test");
  }
}

const db = testUrl ? new PrismaClient({ datasourceUrl: testUrl }) : undefined;
const integrationDescribe = db ? describe : describe.skip;

integrationDescribe("customer soft delete", () => {
  beforeEach(async () => {
    if (!db) return;

    await db.payment.deleteMany();
    await db.orderItem.deleteMany();
    await db.order.deleteMany();
    await db.dish.deleteMany();
    await db.customer.deleteMany();
    await db.restaurant.deleteMany();
  });

  afterAll(async () => {
    if (db) await db.$disconnect();
  });

  async function seedCustomerWithDish() {
    const customer = await db!.customer.create({
      data: { fullName: "Soft Delete", email: "soft@example.com", phone: "100" },
    });
    const restaurant = await db!.restaurant.create({
      data: { name: "Soft Restaurant", city: "Kyiv" },
    });
    const dish = await db!.dish.create({
      data: {
        restaurantId: restaurant.id,
        name: "Soft Dish",
        price: "25.00",
        stockCount: 10,
      },
    });
    return { customer, restaurant, dish };
  }

  it("soft-deletes a customer while keeping order history rows intact", async () => {
    const { customer, restaurant, dish } = await seedCustomerWithDish();
    const order = await checkoutOrder(
      {
        customerId: customer.id,
        restaurantId: restaurant.id,
        deliveryAddress: "A",
        paymentMethod: "cash",
        items: [{ dishId: dish.id, quantity: 1 }],
      },
      db!,
    );

    const result = await deleteCustomer({ customerId: customer.id }, db!);
    expect(result).toEqual({ id: customer.id, deleted: true });

    const reloaded = await db!.customer.findUnique({ where: { id: customer.id } });
    expect(reloaded).not.toBeNull();
    expect(reloaded!.deletedAt).not.toBeNull();

    const keptOrder = await db!.order.findUnique({ where: { id: order!.id } });
    expect(keptOrder).not.toBeNull();
    expect(keptOrder!.customerId).toBe(customer.id);
  });

  it("rejects checkout for a soft-deleted customer as CUSTOMER_NOT_FOUND", async () => {
    const { customer, restaurant, dish } = await seedCustomerWithDish();
    await deleteCustomer({ customerId: customer.id }, db!);

    await expect(
      checkoutOrder(
        {
          customerId: customer.id,
          restaurantId: restaurant.id,
          deliveryAddress: "A",
          paymentMethod: "cash",
          items: [{ dishId: dish.id, quantity: 1 }],
        },
        db!,
      ),
    ).rejects.toMatchObject({ code: "CUSTOMER_NOT_FOUND" });
  });

  it("returns 404 for a nonexistent customer", async () => {
    await expect(
      deleteCustomer({ customerId: 424242 }, db!),
    ).rejects.toMatchObject({ code: "CUSTOMER_NOT_FOUND" });
  });

  it("returns 409 on a repeated delete of the same customer", async () => {
    const { customer } = await seedCustomerWithDish();
    await deleteCustomer({ customerId: customer.id }, db!);

    await expect(
      deleteCustomer({ customerId: customer.id }, db!),
    ).rejects.toMatchObject({ code: "CUSTOMER_ALREADY_DELETED" });
  });
});
