// Owner: Denys Stepanenko (@ezpectus)
// Files: src/services/menu-service.ts
import type { PrismaClient } from "@prisma/client";
import { AppError } from "../domain/app-error";
import { parseMenuInput } from "../domain/menu-input";
import { prisma } from "../repositories/db";
import * as menuRepository from "../repositories/menu-repository";

export async function getRestaurantMenu(
  value: unknown,
  db: PrismaClient = prisma,
) {
  const input = parseMenuInput(value);

  const restaurant = await menuRepository.findRestaurantById(db, input.restaurantId);
  if (!restaurant || !restaurant.isActive) {
    throw new AppError("RESTAURANT_NOT_FOUND", 404);
  }

  const dishes = await menuRepository.findMenuDishes(
    db,
    input.restaurantId,
    input.categoryId,
  );

  return {
    restaurant: { id: restaurant.id, name: restaurant.name },
    dishes: dishes.map((dish) => ({
      id: dish.id,
      name: dish.name,
      price: dish.price,
      stockCount: dish.stockCount,
      category: dish.category,
    })),
  };
}
