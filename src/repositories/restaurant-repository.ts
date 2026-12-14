// Owner: 2YGitLeader (@2YGitLeader)
// Files: src/repositories/restaurant-repository.ts
import { Prisma, type PrismaClient } from "@prisma/client";

type Transaction = Prisma.TransactionClient;

export function createRestaurant(
  tx: Transaction,
  data: { name: string; city: string; cuisineType: string | null },
) {
  return tx.restaurant.create({ data });
}

export function createDish(tx: Transaction, data: Prisma.DishUncheckedCreateInput) {
  return tx.dish.create({ data });
}

export function findRestaurant(db: PrismaClient, id: number) {
  return db.restaurant.findUnique({ where: { id } });
}

export function updateRestaurantProfileAtomic(
  db: PrismaClient,
  input: {
    restaurantId: number;
    expectedName: string;
    expectedCity: string;
    expectedCuisineType: string | null;
    name: string;
    city: string;
    cuisineType: string | null;
  },
) {
  return db.restaurant.updateMany({
    where: {
      id: input.restaurantId,
      isActive: true,
      name: input.expectedName,
      city: input.expectedCity,
      cuisineType: input.expectedCuisineType,
    },
    data: { name: input.name, city: input.city, cuisineType: input.cuisineType },
  });
}

export function deactivateRestaurantAtomic(db: PrismaClient, id: number) {
  return db.restaurant.updateMany({ where: { id, isActive: true }, data: { isActive: false } });
}

// mode: "insensitive" перетворюється на ILIKE, тому %, _ і \ екрануємо.
function activeByCuisine(cuisine: string): Prisma.RestaurantWhereInput {
  const literal = cuisine.replace(/[\\%_]/g, "\\$&");
  return { isActive: true, cuisineType: { equals: literal, mode: "insensitive" } };
}

export function findActiveByCuisine(db: PrismaClient, cuisine: string, skip: number, take: number) {
  return db.restaurant.findMany({
    where: activeByCuisine(cuisine),
    orderBy: [{ name: "asc" }, { id: "asc" }],
    skip,
    take,
  });
}

export function countActiveByCuisine(db: PrismaClient, cuisine: string) {
  return db.restaurant.count({ where: activeByCuisine(cuisine) });
}

export function findFilteredDishes(
  db: PrismaClient,
  input: {
    restaurantId: number;
    categoryId: number | undefined;
    minPrice: string | undefined;
    maxPrice: string | undefined;
  },
) {
  const priceFilter: Prisma.DecimalFilter<"Dish"> = {};
  if (input.minPrice !== undefined) priceFilter.gte = input.minPrice;
  if (input.maxPrice !== undefined) priceFilter.lte = input.maxPrice;
  const where: Prisma.DishWhereInput = {
    restaurantId: input.restaurantId,
    isAvailable: true,
    price: priceFilter,
  };
  if (input.categoryId !== undefined) where.categoryId = input.categoryId;
  return db.dish.findMany({ where, orderBy: [{ price: "asc" }, { id: "asc" }] });
}

export function findCategory(db: PrismaClient, id: number) {
  return db.dishCategory.findUnique({ where: { id } });
}

export interface TopDishRow {
  dish_id: number;
  dish_name: string;
  total_qty: number;
  total_revenue: Prisma.Decimal;
}

export function findTopDishes(db: PrismaClient, categoryId: number) {
  return db.$queryRaw<TopDishRow[]>(Prisma.sql`
    SELECT d.id AS dish_id, d.name AS dish_name,
           SUM(oi.quantity)::int AS total_qty,
           SUM(oi.quantity * oi.unit_price) AS total_revenue
    FROM order_items oi
    JOIN orders o ON o.id = oi.order_id
    JOIN dishes d ON d.id = oi.dish_id
    WHERE o.status = 'delivered' AND d.category_id = ${categoryId}
    GROUP BY d.id, d.name
    ORDER BY total_qty DESC, total_revenue DESC, d.id ASC
    LIMIT 3
  `);
}
