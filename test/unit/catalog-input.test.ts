// Owner: Chakun Oleksandr
// Files: test/unit/catalog-input.test.ts
import { describe, expect, it } from "vitest";
import { parseCreateCatalogInput, parseUpdateDishInput, parseCategoryMenuInput, parseSearchDishesInput } from "../../src/domain/catalog-input";
const dish = { restaurantId: 1, name: "Soup", price: "20", stockCount: 0 };
describe("M6 input validation", () => {
  it("normalizes price and name", () => {
    expect(parseCreateCatalogInput({ categoryName: " Soups ", dishes: [dish, dish] })).toMatchObject({ categoryName: "Soups", dishes: [{ price: "20.00" }, { price: "20.00" }] });
  });
  it("requires two dishes and positive prices", () => {
    expect(() => parseCreateCatalogInput({ categoryName: "Soups", dishes: [dish] })).toThrow("INVALID_DISH_BATCH");
    expect(() => parseCreateCatalogInput({ categoryName: "Soups", dishes: [dish, { ...dish, price: "0" }] })).toThrow("INVALID_PRICE");
  });
  it("rejects negative stock and unchanged update", () => {
    const update = { dishId: 1, expectedPrice: "20", expectedStockCount: 0, price: "20.00", stockCount: 0 };
    expect(() => parseUpdateDishInput(update)).toThrow("NO_DISH_CHANGE");
    expect(() => parseUpdateDishInput({ ...update, stockCount: -1 })).toThrow("INVALID_STOCK");
  });
  it("validates search and pagination", () => {
    expect(parseCategoryMenuInput({ categoryId: 1 })).toEqual({ categoryId: 1, page: 1, limit: 20 });
    expect(() => parseCategoryMenuInput({ categoryId: 1, page: 0 })).toThrow("INVALID_PAGE");
    expect(() => parseSearchDishesInput({ name: " " })).toThrow("INVALID_DISH_NAME");
  });
});
