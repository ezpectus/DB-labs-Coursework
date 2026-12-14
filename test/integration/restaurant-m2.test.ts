// Owner: 2YGitLeader (@2YGitLeader)
// Files: test/integration/restaurant-m2.test.ts
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import * as service from "../../src/services/restaurant-service";

const testUrl = process.env.TEST_DATABASE_URL;
if (testUrl) {
  const databaseName = new URL(testUrl).pathname.slice(1);
  if (!databaseName.endsWith("_test")) {
    throw new Error("TEST_DATABASE_URL must target a database ending in _test");
  }
}
const db = testUrl ? new PrismaClient({ datasourceUrl: testUrl }) : undefined;
const integrationDescribe = db ? describe : describe.skip;

integrationDescribe("M2 restaurants", () => {
  const client = db as PrismaClient;

  beforeEach(async () => {
    if (!db) return;
    await db.payment.deleteMany();
    await db.orderItem.deleteMany();
    await db.order.deleteMany();
    await db.dish.deleteMany();
    await db.dishCategory.deleteMany();
    await db.restaurant.deleteMany();
    await db.courier.deleteMany();
    await db.customer.deleteMany();
  });

  afterAll(async () => { await db?.$disconnect(); });

  const category = () => client.dishCategory.create({ data: { name: "Main" } });

  const restaurant = (name = "Trattoria", cuisineType: string | null = "italian") =>
    client.restaurant.create({ data: { name, city: "Kyiv", cuisineType } });

  const dish = (restaurantId: number, name: string, price: string, categoryId: number | null = null, isAvailable = true) =>
    client.dish.create({ data: { restaurantId, name, price, categoryId, isAvailable, stockCount: 100 } });

  async function order(restaurantId: number, status: string, items: [number, number, string][]) {
    const customer = await client.customer.upsert({
      where: { email: "m2@test.local" },
      update: {},
      create: { email: "m2@test.local", fullName: "M2" },
    });
    return client.order.create({
      data: {
        customerId: customer.id,
        restaurantId,
        status,
        paymentMethod: "card",
        totalAmount: "1.00",
        deliveryAddress: "Addr",
        items: { create: items.map(([dishId, quantity, unitPrice]) => ({ dishId, quantity, unitPrice })) },
      },
    });
  }

  const profile = (restaurantId: number, name: string) => ({
    restaurantId,
    expectedName: "Trattoria",
    expectedCity: "Kyiv",
    expectedCuisineType: "italian",
    name,
    city: "Lviv",
    cuisineType: "italian",
  });

  describe("M2.1 create with menu", () => {
    const item = (name: string, categoryId?: number) => ({ name, price: "180.5", stockCount: 7, categoryId });

    it("creates restaurant and 3 dishes", async () => {
      const c = await category();
      const created = await service.createRestaurantWithMenu(
        { name: "New", city: "Kyiv", dishes: [item("A", c.id), item("B"), item("C", c.id)] },
        client,
      );
      const stored = await client.dish.findMany({ where: { restaurantId: created.id }, orderBy: { id: "asc" } });
      expect(stored.map((d) => [d.id, d.name, d.price.toFixed(2), d.stockCount])).toEqual(
        created.dishes.map((d, i) => [d.id, ["A", "B", "C"][i], "180.50", 7]),
      );
      expect((await client.restaurant.findUnique({ where: { id: created.id } }))?.cuisineType).toBeNull();
    });

    it("rolls everything back on unknown category", async () => {
      const c = await category();
      await expect(
        service.createRestaurantWithMenu(
          { name: "Ghost", city: "Kyiv", dishes: [item("A", c.id), item("B", 999999)] },
          client,
        ),
      ).rejects.toMatchObject({ code: "DISH_CATEGORY_NOT_FOUND", statusCode: 404 });
      expect(await client.restaurant.count({ where: { name: "Ghost" } })).toBe(0);
      expect(await client.dish.count()).toBe(0);
    });

    it.each([
      [[item("A")], "INVALID_DISH_BATCH"],
      [Array.from({ length: 51 }, () => item("A")), "INVALID_DISH_BATCH"],
      [[item("A"), item("B", 0)], "INVALID_CATEGORY_ID"],
      [[item("A"), { ...item("B"), price: "0.00" }], "INVALID_PRICE"],
      [[item("A"), item("B\u0000")], "INVALID_DISH_NAME"],
    ])("rejects bad batch %#", async (dishes, code) => {
      await expect(
        service.createRestaurantWithMenu({ name: "X", city: "Kyiv", dishes }, client),
      ).rejects.toMatchObject({ code, statusCode: 400 });
      expect(await client.restaurant.count()).toBe(0);
    });
  });

  describe("M2.2 profile update", () => {
    it("lets exactly one of two parallel updates win", async () => {
      const r = await restaurant();
      const results = await Promise.allSettled([
        service.updateRestaurantProfile(profile(r.id, "First"), client),
        service.updateRestaurantProfile(profile(r.id, "Second"), client),
      ]);
      const won = results.flatMap((x) => (x.status === "fulfilled" ? [x.value] : []));
      const lost = results.flatMap((x) => (x.status === "rejected" ? [x.reason] : []));
      expect(won).toHaveLength(1);
      expect(lost).toHaveLength(1);
      expect(lost[0]).toMatchObject({ code: "STALE_RESTAURANT_UPDATE", statusCode: 409 });
      expect((await client.restaurant.findUnique({ where: { id: r.id } }))?.name).toBe(won[0]?.name);
    });

    it("matches a null cuisineType", async () => {
      const r = await restaurant("Trattoria", null);
      const updated = await service.updateRestaurantProfile(
        { ...profile(r.id, "N"), expectedCuisineType: null },
        client,
      );
      expect(updated).toMatchObject({ name: "N", city: "Lviv", cuisineType: "italian" });
    });

    it("rejects omitted expectedCuisineType, no-op and missing restaurant", async () => {
      const r = await restaurant();
      const { expectedCuisineType: _omitted, ...partial } = profile(r.id, "N");
      await expect(service.updateRestaurantProfile(partial, client)).rejects.toMatchObject({
        code: "INVALID_EXPECTED_CUISINE_TYPE",
      });
      await expect(
        service.updateRestaurantProfile({ ...profile(r.id, "Trattoria"), city: "Kyiv" }, client),
      ).rejects.toMatchObject({ code: "NO_RESTAURANT_CHANGE" });
      await expect(service.updateRestaurantProfile(profile(999999, "N"), client)).rejects.toMatchObject({
        code: "RESTAURANT_NOT_FOUND",
      });
    });
  });

  describe("M2.3 deactivate", () => {
    it("keeps order history and hides the restaurant", async () => {
      const r = await restaurant();
      const d = await dish(r.id, "A", "10.00");
      const o = await order(r.id, "delivered", [[d.id, 1, "10.00"]]);
      expect((await service.deactivateRestaurant({ restaurantId: r.id }, client)).isActive).toBe(false);
      const history = await client.order.findUnique({ where: { id: o.id }, include: { items: true } });
      expect(history?.items).toHaveLength(1);
      expect(await client.order.count()).toBe(1);
      expect((await service.listActiveRestaurantsByCuisine({ cuisine: "italian" }, client)).total).toBe(0);
    });

    it("gives one success and one 409 in parallel, 404 for unknown", async () => {
      const r = await restaurant();
      const results = await Promise.allSettled([
        service.deactivateRestaurant({ restaurantId: r.id }, client),
        service.deactivateRestaurant({ restaurantId: r.id }, client),
      ]);
      expect(results.filter((x) => x.status === "fulfilled")).toHaveLength(1);
      expect(results.flatMap((x) => (x.status === "rejected" ? [x.reason.code] : []))).toEqual([
        "RESTAURANT_ALREADY_INACTIVE",
      ]);
      await expect(service.deactivateRestaurant({ restaurantId: 999999 }, client)).rejects.toMatchObject({
        code: "RESTAURANT_NOT_FOUND",
      });
    });
  });

  describe("M2.4 list by cuisine", () => {
    it("filters case-insensitively, paginates and orders", async () => {
      const ids: number[] = [];
      for (const name of ["E", "A", "C", "B", "D"]) ids.push((await restaurant(name)).id);
      await restaurant("Borsch", "ukrainian");
      const page = await service.listActiveRestaurantsByCuisine({ cuisine: "ITALIAN", page: 2, limit: 2 }, client);
      expect(page).toMatchObject({ total: 5, page: 2, limit: 2 });
      expect(page.items.map((x) => x.name)).toEqual(["C", "D"]);
    });

    it("treats wildcards literally and rejects page=0", async () => {
      await restaurant();
      for (const cuisine of ["%", "ital_an", "ital%"]) {
        expect((await service.listActiveRestaurantsByCuisine({ cuisine }, client)).total).toBe(0);
      }
      await expect(
        service.listActiveRestaurantsByCuisine({ cuisine: "italian", page: 0 }, client),
      ).rejects.toMatchObject({ code: "INVALID_PAGE", statusCode: 400 });
    });
  });

  describe("M2.5 filtered menu", () => {
    it("filters and orders by price then id", async () => {
      const c = await category();
      const r = await restaurant();
      const a = await dish(r.id, "A", "30.00", c.id);
      const b = await dish(r.id, "B", "10.00", c.id);
      const d = await dish(r.id, "C", "10.00");
      await dish(r.id, "Hidden", "10.00", c.id, false);
      const ids = async (filter: object) =>
        (await service.getFilteredMenu({ restaurantId: r.id, ...filter }, client)).map((x) => x.id);
      expect(await ids({})).toEqual([b.id, d.id, a.id]);
      expect(await ids({ categoryId: c.id })).toEqual([b.id, a.id]);
      expect(await ids({ minPrice: "10", maxPrice: "10.00" })).toEqual([b.id, d.id]);
      expect(await ids({ categoryId: c.id, minPrice: "11" })).toEqual([a.id]);
      await expect(ids({ minPrice: "20", maxPrice: "10" })).rejects.toMatchObject({ code: "INVALID_PRICE_RANGE" });
      await expect(service.getFilteredMenu({ restaurantId: 999999 }, client)).rejects.toMatchObject({
        code: "RESTAURANT_NOT_FOUND",
      });
    });

    it("treats inactive restaurant as not found, same as the base menu endpoint", async () => {
      const r = await restaurant();
      await dish(r.id, "A", "30.00");
      await service.deactivateRestaurant({ restaurantId: r.id }, client);
      await expect(service.getFilteredMenu({ restaurantId: r.id }, client)).rejects.toMatchObject({
        code: "RESTAURANT_NOT_FOUND",
      });
    });
  });

  describe("M2.6 top dishes", () => {
    it("orders by qty, then revenue, then id and ignores non-delivered", async () => {
      const c = await category();
      const r = await restaurant();
      const low = await dish(r.id, "LowRevenue", "10.00", c.id);
      const tieFirst = await dish(r.id, "TieFirst", "20.00", c.id);
      const tieSecond = await dish(r.id, "TieSecond", "20.00", c.id);
      const best = await dish(r.id, "Best", "1.00", c.id);
      await order(r.id, "delivered", [
        [low.id, 2, "10.00"], [tieSecond.id, 2, "20.00"], [tieFirst.id, 2, "20.00"], [best.id, 3, "1.00"],
      ]);
      await order(r.id, "created", [[low.id, 50, "10.00"]]);
      await order(r.id, "cancelled", [[low.id, 50, "10.00"]]);
      const top = await service.getTopDishes({ categoryId: c.id }, client);
      expect(top.map((x) => [x.dishId, x.totalQty, x.totalRevenue])).toEqual([
        [best.id, 3, "3.00"], [tieFirst.id, 2, "40.00"], [tieSecond.id, 2, "40.00"],
      ]);
    });

    it("handles one dish, empty and unknown category", async () => {
      const c = await category();
      expect(await service.getTopDishes({ categoryId: c.id }, client)).toEqual([]);
      const r = await restaurant();
      const d = await dish(r.id, "Solo", "5.00", c.id);
      await order(r.id, "delivered", [[d.id, 1, "5.00"]]);
      expect(await service.getTopDishes({ categoryId: c.id }, client)).toHaveLength(1);
      await expect(service.getTopDishes({ categoryId: 999999 }, client)).rejects.toMatchObject({
        code: "CATEGORY_NOT_FOUND",
      });
    });
  });
});
