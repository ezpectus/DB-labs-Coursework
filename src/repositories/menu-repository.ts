// Owner: Denys Stepanenko (@ezpectus)
// Files: src/repositories/menu-repository.ts
import type { PrismaClient } from "@prisma/client";

export function findRestaurantById(db: PrismaClient, id: number) {
  return db.restaurant.findUnique({
    where: { id },
    select: { id: true, name: true, isActive: true },
  });
}

export function findMenuDishes(
  db: PrismaClient,
  restaurantId: number,
  categoryId?: number,
) {
  return db.dish.findMany({
    where: {
      restaurantId,
      isAvailable: true,
      ...(categoryId === undefined ? {} : { categoryId }),
    },
    orderBy: [{ categoryId: "asc" }, { name: "asc" }, { id: "asc" }],
    select: {
      id: true,
      name: true,
      price: true,
      stockCount: true,
      category: { select: { id: true, name: true } },
    },
  });
}
