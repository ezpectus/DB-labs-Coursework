// Owner: Chakun Oleksandr
// Files: test/integration/catalog-m6.test.ts
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { createCategoryWithDishes, updateDishPriceAndStock, deactivateDish, findDishesByName, getCategoryMenu, getStockRisk } from "../../src/services/catalog-service";

const testUrl = process.env.TEST_DATABASE_URL;
if (testUrl && !new URL(testUrl).pathname.slice(1).endsWith("_test")) {
  throw new Error("TEST_DATABASE_URL must target a database ending in _test");
}
const db = testUrl ? new PrismaClient({ datasourceUrl: testUrl }) : undefined;
const integrationDescribe = db ? describe : describe.skip;

integrationDescribe("M6 catalog", () => {
  beforeEach(async () => {
    await db!.payment.deleteMany();
    await db!.orderItem.deleteMany();
    await db!.order.deleteMany();
    await db!.dish.deleteMany();
    await db!.dishCategory.deleteMany();
    await db!.customer.deleteMany();
    await db!.restaurant.deleteMany();
  });
  afterAll(async () => { await db!.$disconnect(); });

  async function input() {
    const restaurant = await db!.restaurant.create({ data: { name: "Catalog Cafe", city: "Kyiv" } });
    return { categoryName: "Pizza", dishes: [
      { restaurantId: restaurant.id, name: "Margherita", price: "150.00", stockCount: 5 },
      { restaurantId: restaurant.id, name: "Pepperoni", price: "180.00", stockCount: 20 },
    ] };
  }
  async function seed() { return createCategoryWithDishes(await input(), db!); }
  async function order(dishId: number, restaurantId: number, quantity: number, status: string, daysAgo: number) {
    const customer = await db!.customer.upsert({ where: { email: "catalog@example.com" }, update: {}, create: { fullName: "Catalog Customer", email: "catalog@example.com" } });
    return db!.order.create({ data: {
      customerId: customer.id, restaurantId, status, paymentMethod: "cash", totalAmount: String(quantity * 150),
      deliveryAddress: "Kyiv, 1", createdAt: new Date(Date.now() - daysAgo * 86400000),
      items: { create: { dishId, quantity, unitPrice: "150.00" } },
    } });
  }

  it("creates a category and two related dishes", async () => {
    const result = await seed();
    expect(result.dishes).toHaveLength(2);
    expect(result.dishes.every(d => d.categoryId === result.id)).toBe(true);
  });
  it("rolls back category and first dish when second restaurant is missing", async () => {
    const data = await input();
    data.dishes[1].restaurantId = 2147483647;
    await expect(createCategoryWithDishes(data, db!)).rejects.toMatchObject({ code: "RESTAURANT_NOT_FOUND" });
    expect(await db!.dishCategory.count()).toBe(0);
    expect(await db!.dish.count()).toBe(0);
  });
  it("rejects invalid price without partial writes", async () => {
    const data = await input(); data.dishes[1].price = "-1";
    await expect(createCategoryWithDishes(data, db!)).rejects.toMatchObject({ code: "INVALID_PRICE" });
    expect(await db!.dishCategory.count()).toBe(0);
    expect(await db!.dish.count()).toBe(0);
  });
  it("rejects duplicate category without creating more dishes", async () => {
    const data = await input(); await createCategoryWithDishes(data, db!);
    await expect(createCategoryWithDishes(data, db!)).rejects.toMatchObject({ code: "CATEGORY_ALREADY_EXISTS" });
    expect(await db!.dish.count()).toBe(2);
  });
  it("updates price and stock, preserving historical unit price", async () => {
    const { dishes: [dish] } = await seed();
    const previous = await order(dish.id, dish.restaurantId, 1, "delivered", 1);
    const result = await updateDishPriceAndStock({ dishId: dish.id, expectedPrice: "150", expectedStockCount: 5, price: "160", stockCount: 8 }, db!);
    expect(result.price.toFixed(2)).toBe("160.00");
    expect(result.stockCount).toBe(8);
    expect((await db!.orderItem.findUniqueOrThrow({ where: { orderId_dishId: { orderId: previous.id, dishId: dish.id } } })).unitPrice.toFixed(2)).toBe("150.00");
    await expect(updateDishPriceAndStock({ dishId: dish.id, expectedPrice: "150", expectedStockCount: 5, price: "170", stockCount: 9 }, db!)).rejects.toMatchObject({ code: "STALE_DISH_UPDATE" });
  });
  it("allows only one concurrent update from the same expected state", async () => {
    const { dishes: [dish] } = await seed();
    const data = { dishId: dish.id, expectedPrice: "150", expectedStockCount: 5 };
    const results = await Promise.allSettled([
      updateDishPriceAndStock({ ...data, price: "160", stockCount: 6 }, db!),
      updateDishPriceAndStock({ ...data, price: "170", stockCount: 7 }, db!),
    ]);
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find(r => r.status === "rejected")).toMatchObject({ reason: { code: "STALE_DISH_UPDATE" } });
    const current = await db!.dish.findUniqueOrThrow({ where: { id: dish.id } });
    expect(["160:6", "170:7"]).toContain(`${current.price.toString()}:${current.stockCount}`);
  });
  it("deactivates without deleting historical order items; rejects missing dish", async () => {
    const { dishes: [dish] } = await seed();
    await order(dish.id, dish.restaurantId, 1, "delivered", 1);
    expect((await deactivateDish({ dishId: dish.id }, db!)).isAvailable).toBe(false);
    expect(await db!.orderItem.count({ where: { dishId: dish.id } })).toBe(1);
    expect(await findDishesByName({ name: "margherita" }, db!)).toEqual([]);
    await expect(deactivateDish({ dishId: 2147483647 }, db!)).rejects.toMatchObject({ code: "DISH_NOT_FOUND" });
  });
  it("searches case-insensitively and paginates category menu", async () => {
    const result = await seed();
    expect((await findDishesByName({ name: "MARGH" }, db!)).map(d => d.name)).toEqual(["Margherita"]);
    const first = await getCategoryMenu({ categoryId: result.id, page: 1, limit: 1 }, db!);
    const second = await getCategoryMenu({ categoryId: result.id, page: 2, limit: 1 }, db!);
    expect(first.total).toBe(2);
    expect(first.items[0].name).toBe("Margherita");
    expect(second.items[0].name).toBe("Pepperoni");
    await expect(getCategoryMenu({ categoryId: 2147483647 }, db!)).rejects.toMatchObject({ code: "CATEGORY_NOT_FOUND" });
  });
  it("Q7 counts only delivered orders within 30 days and handles zero demand", async () => {
    const { dishes: [dish, other] } = await seed();
    await order(dish.id, dish.restaurantId, 10, "delivered", 2);
    await order(dish.id, dish.restaurantId, 50, "delivered", 40);
    await order(dish.id, dish.restaurantId, 50, "cancelled", 2);
    const rows = await getStockRisk(db!);
    const risk = rows.find(row => row.dish_id === dish.id)!;
    expect(risk.sold_30d.toNumber()).toBe(10);
    expect(risk.days_of_stock?.toNumber()).toBe(15);
    expect(risk.risk).toBe("at_risk");
    expect(rows.find(row => row.dish_id === other.id)).toMatchObject({ risk: "no_recent_sales", days_of_stock: null });
  });
});
