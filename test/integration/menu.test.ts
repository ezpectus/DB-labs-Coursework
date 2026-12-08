// Owner: Denys Stepanenko (@ezpectus)
// Files: test/integration/menu.test.ts
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { getRestaurantMenu } from "../../src/services/menu-service";

const testUrl = process.env.TEST_DATABASE_URL;

if (testUrl) {
  const databaseName = new URL(testUrl).pathname.slice(1);
  if (!databaseName.endsWith("_test")) {
    throw new Error("TEST_DATABASE_URL must target a database ending in _test");
  }
}

const db = testUrl ? new PrismaClient({ datasourceUrl: testUrl }) : undefined;
const integrationDescribe = db ? describe : describe.skip;

integrationDescribe("restaurant menu with categories", () => {
  beforeEach(async () => {
    if (!db) return;

    await db.payment.deleteMany();
    await db.orderItem.deleteMany();
    await db.order.deleteMany();
    await db.dish.deleteMany();
    await db.dishCategory.deleteMany();
    await db.customer.deleteMany();
    await db.restaurant.deleteMany();
  });

  afterAll(async () => {
    if (db) await db.$disconnect();
  });

  async function seedMenu() {
    const restaurant = await db!.restaurant.create({
      data: { name: "Menu Restaurant", city: "Kyiv" },
    });
    const pizza = await db!.dishCategory.create({ data: { name: "Pizza" } });
    const drinks = await db!.dishCategory.create({ data: { name: "Drinks" } });
    const margherita = await db!.dish.create({
      data: {
        restaurantId: restaurant.id,
        categoryId: pizza.id,
        name: "Margherita",
        price: "150.00",
        stockCount: 5,
      },
    });
    const cola = await db!.dish.create({
      data: {
        restaurantId: restaurant.id,
        categoryId: drinks.id,
        name: "Cola",
        price: "30.00",
        stockCount: 20,
      },
    });
    const special = await db!.dish.create({
      data: {
        restaurantId: restaurant.id,
        name: "Chef Special",
        price: "200.00",
        stockCount: 2,
      },
    });
    await db!.dish.create({
      data: {
        restaurantId: restaurant.id,
        categoryId: pizza.id,
        name: "Hidden Unavailable",
        price: "10.00",
        stockCount: 1,
        isAvailable: false,
      },
    });
    return { restaurant, pizza, drinks, margherita, cola, special };
  }

  it("returns available dishes with category names, uncategorized included", async () => {
    const { restaurant, margherita, cola, special } = await seedMenu();

    const menu = await getRestaurantMenu({ restaurantId: restaurant.id }, db!);

    expect(menu.restaurant.name).toBe("Menu Restaurant");
    const ids = menu.dishes.map((dish) => dish.id).sort((a, b) => a - b);
    expect(ids).toEqual([margherita.id, cola.id, special.id].sort((a, b) => a - b));

    const byId = new Map(menu.dishes.map((dish) => [dish.id, dish]));
    expect(byId.get(margherita.id)!.category!.name).toBe("Pizza");
    expect(byId.get(cola.id)!.category!.name).toBe("Drinks");
    expect(byId.get(special.id)!.category).toBeNull();
  });

  it("excludes dishes of other restaurants", async () => {
    const { restaurant } = await seedMenu();
    const other = await db!.restaurant.create({
      data: { name: "Other", city: "Lviv" },
    });
    await db!.dish.create({
      data: {
        restaurantId: other.id,
        name: "Foreign Dish",
        price: "1.00",
        stockCount: 1,
      },
    });

    const menu = await getRestaurantMenu({ restaurantId: restaurant.id }, db!);
    expect(menu.dishes.every((dish) => dish.name !== "Foreign Dish")).toBe(true);
  });

  it("filters by category when categoryId is given", async () => {
    const { restaurant, pizza, margherita } = await seedMenu();

    const menu = await getRestaurantMenu(
      { restaurantId: restaurant.id, categoryId: pizza.id },
      db!,
    );

    expect(menu.dishes).toHaveLength(1);
    expect(menu.dishes[0].id).toBe(margherita.id);
  });

  it("returns 404 for a nonexistent restaurant", async () => {
    await expect(
      getRestaurantMenu({ restaurantId: 424242 }, db!),
    ).rejects.toMatchObject({ code: "RESTAURANT_NOT_FOUND" });
  });
});
