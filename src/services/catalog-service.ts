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
  // helper: Denys Stepanenko (@ezpectus) — інтеграційний race-фікс 09.12.
  // Клас інциденту той самий, що в M1.2/M7 (P2028): інтерактивні
  // $transaction на одному PrismaClient стартують серійно з ~2с кроком,
  // тому в race-тесті програвший вмирав ще на старті tx і не дійходив
  // до свого conditional UPDATE — у проді клієнт отримав би незрозумілу
  // 500 замість чесної 409. Одиночний updateMany атомарний сам по собі,
  // tx-обгортка зайва: gate-first, програвший падає за мілісекунди
  // зі STALE_DISH_UPDATE.
  const result = await catalog.updateDishAtomic(db, input);
  if (result.count !== 1) {
    const dish = await catalog.findDish(db, input.dishId);
    if (!dish) throw new AppError("DISH_NOT_FOUND", 404);
    if (!dish.isAvailable) throw new AppError("DISH_UNAVAILABLE", 409);
    throw new AppError("STALE_DISH_UPDATE", 409);
  }
  return catalog.findDishOrThrow(db, input.dishId);
}

export async function deactivateDish(value: unknown, db: PrismaClient = prisma) {
  const { dishId } = parseDishIdInput(value);
  // helper: Denys Stepanenko (@ezpectus) — та сама інтеграційна правка,
  // що в updateDishPriceAndStock (див. коментар нижче): деактивація —
  // одиночний conditional UPDATE, tx-обгортка нічого не атомить, але
  // під конкуренцією дає той самий серійний ~2с старт і зайві P2028.
  await catalog.deactivateDishAtomic(db, dishId);
  const dish = await catalog.findDish(db, dishId);
  if (!dish) throw new AppError("DISH_NOT_FOUND", 404);
  return dish;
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
