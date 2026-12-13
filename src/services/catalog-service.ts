// Owner: Chakun Oleksandr
// Files: src/services/catalog-service.ts
import { Prisma, type PrismaClient } from "@prisma/client";
import { AppError } from "../domain/app-error";
import { parseCreateCatalogInput, parseUpdateDishInput, parseDishIdInput, parseSearchDishesInput, parseCategoryMenuInput } from "../domain/catalog-input";
import { withTransactionRetry } from "./tx-retry";
import { prisma } from "../repositories/db";
import * as catalog from "../repositories/catalog-repository";

export async function createCategoryWithDishes(value: unknown, db: PrismaClient = prisma) {
  const input = parseCreateCatalogInput(value);
  try {
    return await withTransactionRetry(() => db.$transaction(async (tx) => {
      const category = await catalog.createCategory(tx, input.categoryName);
      for (const dish of input.dishes) {
        const restaurant = await catalog.findRestaurant(tx, dish.restaurantId);
        if (!restaurant || !restaurant.isActive) throw new AppError("RESTAURANT_NOT_FOUND", 404);
        await catalog.createDish(tx, category.id, dish);
      }
      return catalog.findCategoryWithDishes(tx, category.id);
    }));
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
  //
  // БУЛО (версія власника, лишена для розбору — не виконується):
  //   return db.$transaction(async (tx) => {
  //     const result = await catalog.updateDishAtomic(tx, input);
  //     ...той самий код нижче, але всередині транзакції...
  //   });
  //
  // ЧОМУ ЦЕ ПАДАЛО. Спочатку що таке race: два клієнти майже одночасно
  // міняють ту саму страву. Хтось має перемогти, хтось — чесно програти.
  // Програш має виглядати як 409 "хтось тебе випередив". Але в Prisma
  // інтерактивні $transaction на одному з'єднанні стартують не паралельно,
  // а по черзі — близько 2 секунди на старт кожної (заміряно на порожніх
  // транзакціях). Поки перша транзакція працює, друга чекає дозволу
  // стартувати — і не встигає за maxWait=2000мс. Вона вмирає з P2028
  // ЩЕ ДО свого першого запиту. Тобто той, хто програв, навіть не доходить
  // до UPDATE, який мав йому сказати "ти програв" — клієнт отримує 500.
  //
  // ЧОМУ ТРАНЗАКЦІЯ ТУТ ВЗАГАЛІ НЕ ПОТРІБНА. Вона захищає ГРУПУ запитів
  // ("всі або ніхто"), а тут запит один. Один UPDATE з умовою в WHERE
  // атомарний сам по собі — база виконує перевірку й запис одним
  // нерозривним кроком, між ними нікому не втиснутись. Тому нижче гейт
  // без tx: програвший падає за мілісекунди зі зрозумілим STALE_DISH_UPDATE.
  // Повний розбор — .devin/incidents/inc-003, той же клас був у M1.2/M7.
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
