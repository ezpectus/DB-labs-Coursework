// Owner: 2YGitLeader (@2YGitLeader)
// Files: src/domain/restaurant-input.ts
import { Prisma } from "@prisma/client";
import { AppError } from "./app-error";

const MAX_INT = 2147483647;
const MAX_PAGE = 1_000_000;

function object(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new AppError("INVALID_INPUT", 400);
  }
  return value as Record<string, unknown>;
}

// PostgreSQL не приймає NUL у тексті: без цієї перевірки був би 500.
function text(value: unknown, max: number, code: string): string {
  if (typeof value !== "string" || value.includes("\u0000") || !value.trim() || value.trim().length > max) {
    throw new AppError(code, 400);
  }
  return value.trim();
}

// null допустимий, але пропущене поле — ні: Prisma ігнорує undefined у WHERE,
// і expectedCuisineType тихо перестав би перевірятись.
function nullableText(value: unknown, max: number, code: string): string | null {
  return value === null ? null : text(value, max, code);
}

function integer(value: unknown, min: number, max: number, code: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw new AppError(code, 400);
  }
  return value;
}

function decimalString(value: unknown, code: string): string {
  if (typeof value !== "string" || !/^\d{1,8}(\.\d{1,2})?$/.test(value)) {
    throw new AppError(code, 400);
  }
  return new Prisma.Decimal(value).toFixed(2);
}

function price(value: unknown): string {
  const normalized = decimalString(value, "INVALID_PRICE");
  if (new Prisma.Decimal(normalized).lte(0)) throw new AppError("INVALID_PRICE", 400);
  return normalized;
}

const restaurantId = (value: unknown) => integer(value, 1, MAX_INT, "INVALID_RESTAURANT_ID");
const categoryId = (value: unknown) => integer(value, 1, MAX_INT, "INVALID_CATEGORY_ID");

export function parseCreateRestaurant(value: unknown) {
  const input = object(value);
  const name = text(input.name, 120, "INVALID_RESTAURANT_NAME");
  const city = text(input.city, 100, "INVALID_CITY");
  const cuisineType =
    input.cuisineType === undefined ? null : nullableText(input.cuisineType, 50, "INVALID_CUISINE_TYPE");
  if (!Array.isArray(input.dishes) || input.dishes.length < 2 || input.dishes.length > 50) {
    throw new AppError("INVALID_DISH_BATCH", 400);
  }
  const dishes = input.dishes.map((item: unknown) => {
    const dish = object(item);
    return {
      name: text(dish.name, 120, "INVALID_DISH_NAME"),
      price: price(dish.price),
      stockCount: integer(dish.stockCount, 0, MAX_INT, "INVALID_STOCK_COUNT"),
      categoryId: dish.categoryId === undefined || dish.categoryId === null ? null : categoryId(dish.categoryId),
    };
  });
  return { name, city, cuisineType, dishes };
}

export function parseUpdateProfile(value: unknown) {
  const input = object(value);
  const parsed = {
    restaurantId: restaurantId(input.restaurantId),
    expectedName: text(input.expectedName, 120, "INVALID_EXPECTED_NAME"),
    expectedCity: text(input.expectedCity, 100, "INVALID_EXPECTED_CITY"),
    expectedCuisineType: nullableText(input.expectedCuisineType, 50, "INVALID_EXPECTED_CUISINE_TYPE"),
    name: text(input.name, 120, "INVALID_RESTAURANT_NAME"),
    city: text(input.city, 100, "INVALID_CITY"),
    cuisineType: nullableText(input.cuisineType, 50, "INVALID_CUISINE_TYPE"),
  };
  if (
    parsed.name === parsed.expectedName &&
    parsed.city === parsed.expectedCity &&
    parsed.cuisineType === parsed.expectedCuisineType
  ) {
    throw new AppError("NO_RESTAURANT_CHANGE", 400);
  }
  return parsed;
}

export function parseDeactivate(value: unknown) {
  return { restaurantId: restaurantId(object(value).restaurantId) };
}

export function parseListByCuisine(value: unknown) {
  const input = object(value);
  return {
    cuisine: text(input.cuisine, 50, "INVALID_CUISINE_TYPE"),
    page: input.page === undefined ? 1 : integer(input.page, 1, MAX_PAGE, "INVALID_PAGE"),
    limit: input.limit === undefined ? 20 : integer(input.limit, 1, 100, "INVALID_LIMIT"),
  };
}

export function parseFilteredMenu(value: unknown) {
  const input = object(value);
  const parsed = {
    restaurantId: restaurantId(input.restaurantId),
    categoryId: input.categoryId === undefined ? undefined : categoryId(input.categoryId),
    minPrice: input.minPrice === undefined ? undefined : decimalString(input.minPrice, "INVALID_MIN_PRICE"),
    maxPrice: input.maxPrice === undefined ? undefined : decimalString(input.maxPrice, "INVALID_MAX_PRICE"),
  };
  if (
    parsed.minPrice !== undefined &&
    parsed.maxPrice !== undefined &&
    new Prisma.Decimal(parsed.minPrice).gt(parsed.maxPrice)
  ) {
    throw new AppError("INVALID_PRICE_RANGE", 400);
  }
  return parsed;
}

export function parseTopDishes(value: unknown) {
  return { categoryId: categoryId(object(value).categoryId) };
}
