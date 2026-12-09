// Owner: Chakun Oleksandr
// Files: src/domain/catalog-input.ts
import { AppError } from "./app-error";

function object(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new AppError("INVALID_INPUT", 400);
  }
  return value as Record<string, unknown>;
}

function text(value: unknown, max: number, code: string): string {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) {
    throw new AppError(code, 400);
  }
  return value.trim();
}

function integer(value: unknown, min: number, max: number, code: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw new AppError(code, 400);
  }
  return value;
}

function id(value: unknown, code: string): number {
  return integer(value, 1, 2147483647, code);
}

function stock(value: unknown): number {
  return integer(value, 0, 2147483647, "INVALID_STOCK");
}

function price(value: unknown): string {
  if (typeof value !== "string" || !/^\d{1,8}(\.\d{1,2})?$/.test(value) || Number(value) <= 0) {
    throw new AppError("INVALID_PRICE", 400);
  }
  return Number(value).toFixed(2);
}

export function parseCreateCatalogInput(value: unknown) {
  const input = object(value);
  const categoryName = text(input.categoryName, 50, "INVALID_CATEGORY_NAME");
  if (!Array.isArray(input.dishes) || input.dishes.length < 2 || input.dishes.length > 100) {
    throw new AppError("INVALID_DISH_BATCH", 400);
  }
  const dishes = input.dishes.map((value: unknown) => {
    const dish = object(value);
    return {
      restaurantId: id(dish.restaurantId, "INVALID_RESTAURANT_ID"),
      name: text(dish.name, 120, "INVALID_DISH_NAME"),
      price: price(dish.price),
      stockCount: stock(dish.stockCount),
    };
  });
  return { categoryName, dishes };
}

export function parseUpdateDishInput(value: unknown) {
  const input = object(value);
  const result = {
    dishId: id(input.dishId, "INVALID_DISH_ID"),
    expectedPrice: price(input.expectedPrice),
    expectedStockCount: stock(input.expectedStockCount),
    price: price(input.price),
    stockCount: stock(input.stockCount),
  };
  if (result.price === result.expectedPrice && result.stockCount === result.expectedStockCount) {
    throw new AppError("NO_DISH_CHANGE", 400);
  }
  return result;
}

export function parseDishIdInput(value: unknown) {
  return { dishId: id(object(value).dishId, "INVALID_DISH_ID") };
}

export function parseSearchDishesInput(value: unknown) {
  const input = object(value);
  return {
    name: text(input.name, 120, "INVALID_DISH_NAME"),
    limit: integer(input.limit ?? 20, 1, 100, "INVALID_LIMIT"),
  };
}

export function parseCategoryMenuInput(value: unknown) {
  const input = object(value);
  return {
    categoryId: id(input.categoryId, "INVALID_CATEGORY_ID"),
    page: integer(input.page ?? 1, 1, 1000000, "INVALID_PAGE"),
    limit: integer(input.limit ?? 20, 1, 100, "INVALID_LIMIT"),
  };
}

export type CreateCatalogInput = ReturnType<typeof parseCreateCatalogInput>;
export type UpdateDishInput = ReturnType<typeof parseUpdateDishInput>;
export type CategoryMenuInput = ReturnType<typeof parseCategoryMenuInput>;
