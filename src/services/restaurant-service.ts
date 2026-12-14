// Owner: 2YGitLeader (@2YGitLeader)
// Files: src/services/restaurant-service.ts
import { Prisma, type PrismaClient } from "@prisma/client";
import { AppError } from "../domain/app-error";
import * as input from "../domain/restaurant-input";
import { prisma } from "../repositories/db";
import * as restaurants from "../repositories/restaurant-repository";
import { withTransactionRetry } from "./tx-retry";

export async function createRestaurantWithMenu(value: unknown, db: PrismaClient = prisma) {
  const { dishes, ...profile } = input.parseCreateRestaurant(value);
  try {
    return await withTransactionRetry(() =>
      db.$transaction(async (tx) => {
        const restaurant = await restaurants.createRestaurant(tx, profile);
        const created = [];
        for (const dish of dishes) {
          created.push(await restaurants.createDish(tx, { ...dish, restaurantId: restaurant.id }));
        }
        return { ...restaurant, dishes: created };
      }),
    );
  } catch (error) {
    // Єдиний FK, який може порушити клієнт тут, — categoryId.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
      throw new AppError("DISH_CATEGORY_NOT_FOUND", 404);
    }
    throw error;
  }
}

export async function updateRestaurantProfile(value: unknown, db: PrismaClient = prisma) {
  const parsed = input.parseUpdateProfile(value);
  const result = await restaurants.updateRestaurantProfileAtomic(db, parsed);
  const restaurant = await restaurants.findRestaurant(db, parsed.restaurantId);
  if (result.count !== 1) {
    if (!restaurant || !restaurant.isActive) throw new AppError("RESTAURANT_NOT_FOUND", 404);
    throw new AppError("STALE_RESTAURANT_UPDATE", 409);
  }
  if (!restaurant) throw new AppError("RESTAURANT_NOT_FOUND", 404);
  return restaurant;
}

export async function deactivateRestaurant(value: unknown, db: PrismaClient = prisma) {
  const { restaurantId } = input.parseDeactivate(value);
  // Відкриті замовлення свідомо не чіпаємо: доставки, що виїхали, завершуються,
  // а історія orders зберігається повністю (рядок ресторану не видаляється).
  const result = await restaurants.deactivateRestaurantAtomic(db, restaurantId);
  const restaurant = await restaurants.findRestaurant(db, restaurantId);
  if (!restaurant) throw new AppError("RESTAURANT_NOT_FOUND", 404);
  if (result.count !== 1) throw new AppError("RESTAURANT_ALREADY_INACTIVE", 409);
  return restaurant;
}

export async function listActiveRestaurantsByCuisine(value: unknown, db: PrismaClient = prisma) {
  const { cuisine, page, limit } = input.parseListByCuisine(value);
  const [items, total] = await Promise.all([
    restaurants.findActiveByCuisine(db, cuisine, (page - 1) * limit, limit),
    restaurants.countActiveByCuisine(db, cuisine),
  ]);
  return { items, total, page, limit };
}

export async function getFilteredMenu(value: unknown, db: PrismaClient = prisma) {
  const parsed = input.parseFilteredMenu(value);
  const restaurant = await restaurants.findRestaurant(db, parsed.restaurantId);
  // Неактивний ресторан — це 404, як і в базовому меню M1: два ендпоінти
  // одного ресурсу не можуть не погодитись між собою.
  if (!restaurant || !restaurant.isActive) {
    throw new AppError("RESTAURANT_NOT_FOUND", 404);
  }
  return restaurants.findFilteredDishes(db, parsed);
}

export async function getTopDishes(value: unknown, db: PrismaClient = prisma) {
  const { categoryId } = input.parseTopDishes(value);
  if (!(await restaurants.findCategory(db, categoryId))) {
    throw new AppError("CATEGORY_NOT_FOUND", 404);
  }
  const rows = await restaurants.findTopDishes(db, categoryId);
  return rows.map((row) => ({
    dishId: row.dish_id,
    dishName: row.dish_name,
    totalQty: row.total_qty,
    totalRevenue: row.total_revenue.toFixed(2),
  }));
}
