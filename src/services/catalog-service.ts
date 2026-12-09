// Owner: Chakun Oleksandr
// Files: src/services/catalog-service.ts
import { Prisma, type PrismaClient } from "@prisma/client";
import { AppError } from "../domain/app-error";
import { parseCreateCatalogInput, parseUpdateDishInput, parseDishIdInput, parseSearchDishesInput, parseCategoryMenuInput } from "../domain/catalog-input";
import { prisma } from "../repositories/db";
import * as catalog from "../repositories/catalog-repository";

export async function createCategoryWithDishes(value: unknown, db: PrismaClient = prisma) {
  const input = parseCreateCatalogInput(value);
  try {
    return await db.$transaction(async (tx) => {
      const category = await catalog.createCategory(tx, input.categoryName);
      for (const dish of input.dishes) {
        const restaurant = await catalog.findRestaurant(tx, dish.restaurantId);
        if (!restaurant || !restaurant.isActive) throw new AppError("RESTAURANT_NOT_FOUND", 404);
        await catalog.createDish(tx, category.id, dish);
      }
      return catalog.findCategoryWithDishes(tx, category.id);
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002") throw new AppError("CATEGORY_ALREADY_EXISTS", 409);
      if (error.code === "P2003") throw new AppError("RESTAURANT_NOT_FOUND", 404);
    }
    throw error;
  }
}

export async function updateDishPriceAndStock(value: unknown, db: PrismaClient = prisma) {
  const input = parseUpdateDishInput(value);
  return db.$transaction(async (tx) => {
    const result = await catalog.updateDishAtomic(tx, input);
    const dish = await catalog.findDish(tx, input.dishId);
    if (!dish) throw new AppError("DISH_NOT_FOUND", 404);
    if (result.count !== 1) {
      if (!dish.isAvailable) throw new AppError("DISH_UNAVAILABLE", 409);
      throw new AppError("STALE_DISH_UPDATE", 409);
    }
    return dish;
  });
}

export async function deactivateDish(value: unknown, db: PrismaClient = prisma) {
  const { dishId } = parseDishIdInput(value);
  return db.$transaction(async (tx) => {
    await catalog.deactivateDishAtomic(tx, dishId);
    const dish = await catalog.findDish(tx, dishId);
    if (!dish) throw new AppError("DISH_NOT_FOUND", 404);
    return dish;
  });
}

export async function findDishesByName(value: unknown, db: PrismaClient = prisma) {
  const { name, limit } = parseSearchDishesInput(value);
  return catalog.searchDishes(db, name, limit);
}

export async function getCategoryMenu(value: unknown, db: PrismaClient = prisma) {
  const input = parseCategoryMenuInput(value);
  return db.$transaction(async (tx) => {
    const category = await catalog.findCategory(tx, input.categoryId);
    if (!category) throw new AppError("CATEGORY_NOT_FOUND", 404);
    const [items, total] = await catalog.findCategoryMenu(tx, input);
    return { category, items, page: input.page, limit: input.limit, total };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

export function getStockRisk(db: PrismaClient = prisma) {
  return catalog.queryStockRisk(db);
}
