// Owner: Chakun Oleksandr
// Files: src/repositories/catalog-repository.ts
import { Prisma, type PrismaClient } from "@prisma/client";
import type { CategoryMenuInput, CreateCatalogInput, UpdateDishInput } from "../domain/catalog-input";

type Transaction = Prisma.TransactionClient;

export function createCategory(tx: Transaction, name: string) {
  return tx.dishCategory.create({ data: { name } });
}

export function findRestaurant(tx: Transaction, id: number) {
  return tx.restaurant.findUnique({ where: { id }, select: { id: true, isActive: true } });
}

export function createDish(tx: Transaction, categoryId: number, dish: CreateCatalogInput["dishes"][number]) {
  return tx.dish.create({ data: { ...dish, categoryId } });
}

export function findCategoryWithDishes(tx: Transaction, id: number) {
  return tx.dishCategory.findUniqueOrThrow({
    where: { id },
    include: { dishes: { orderBy: { id: "asc" } } },
  });
}

// helper: Denys Stepanenko (@ezpectus) — сигнатура на PrismaClient,
// бо гейт викликається поза транзакцією (див. коментар у catalog-service).
export function updateDishAtomic(db: PrismaClient, input: UpdateDishInput) {
  return db.dish.updateMany({
    where: {
      id: input.dishId,
      isAvailable: true,
      price: input.expectedPrice,
      stockCount: input.expectedStockCount,
    },
    data: { price: input.price, stockCount: input.stockCount },
  });
}

export function deactivateDishAtomic(tx: Transaction, id: number) {
  return tx.dish.updateMany({ where: { id, isAvailable: true }, data: { isAvailable: false } });
}

export function findDish(tx: Transaction, id: number) {
  return tx.dish.findUnique({ where: { id } });
}

// helper: Denys Stepanenko (@ezpectus) — non-null варіант для success-path
// гейта: після count === 1 рядок гарантовано існує, nullable тут зайвий.
export function findDishOrThrow(db: PrismaClient, id: number) {
  return db.dish.findUniqueOrThrow({ where: { id } });
}

const publicDish = {
  id: true, name: true, price: true, stockCount: true,
  category: { select: { id: true, name: true } },
  restaurant: { select: { id: true, name: true } },
} satisfies Prisma.DishSelect;

export function searchDishes(db: PrismaClient, name: string, limit: number) {
  // Escape LIKE wildcards so the query searches for a literal substring.
  const literal = name.replace(/[\\%_]/g, "\\$&");
  return db.dish.findMany({
    where: { name: { contains: literal, mode: "insensitive" }, isAvailable: true, restaurant: { isActive: true } },
    orderBy: [{ name: "asc" }, { id: "asc" }], take: limit, select: publicDish,
  });
}

export function findCategoryMenu(tx: Transaction, input: CategoryMenuInput) {
  const where: Prisma.DishWhereInput = {
    categoryId: input.categoryId, isAvailable: true, restaurant: { isActive: true },
  };
  return Promise.all([
    tx.dish.findMany({ where, orderBy: [{ name: "asc" }, { id: "asc" }], skip: (input.page - 1) * input.limit, take: input.limit, select: publicDish }),
    tx.dish.count({ where }),
  ]);
}

export function findCategory(tx: Transaction, id: number) {
  return tx.dishCategory.findUnique({ where: { id } });
}

export interface StockRiskRow {
  dish_id: number;
  dish_name: string;
  restaurant_id: number;
  stock_count: number;
  sold_30d: Prisma.Decimal;
  avg_daily_sales: Prisma.Decimal;
  days_of_stock: Prisma.Decimal | null;
  risk: "out_of_stock" | "at_risk" | "sufficient" | "no_recent_sales";
}

export function queryStockRisk(db: PrismaClient) {
  return db.$queryRaw<StockRiskRow[]>(Prisma.sql`
    WITH recent_sales AS (
      SELECT oi.dish_id, SUM(oi.quantity)::numeric AS sold_30d
      FROM order_items oi
      JOIN orders o ON o.id = oi.order_id
      WHERE o.status = 'delivered'
        AND o.created_at >= NOW() - INTERVAL '30 days'
        AND o.created_at <= NOW()
      GROUP BY oi.dish_id
    )
    SELECT d.id AS dish_id, d.name AS dish_name, d.restaurant_id,
      d.stock_count, COALESCE(s.sold_30d, 0) AS sold_30d,
      ROUND(COALESCE(s.sold_30d, 0) / 30, 2) AS avg_daily_sales,
      ROUND(d.stock_count::numeric * 30 / NULLIF(s.sold_30d, 0), 2) AS days_of_stock,
      CASE WHEN d.stock_count = 0 THEN 'out_of_stock'
           WHEN COALESCE(s.sold_30d, 0) = 0 THEN 'no_recent_sales'
           WHEN d.stock_count <= s.sold_30d THEN 'at_risk'
           ELSE 'sufficient' END AS risk
    FROM dishes d
    JOIN restaurants r ON r.id = d.restaurant_id
    LEFT JOIN recent_sales s ON s.dish_id = d.id
    WHERE d.is_available AND r.is_active
    ORDER BY CASE WHEN d.stock_count = 0 THEN 0
                  WHEN d.stock_count <= COALESCE(s.sold_30d, 0) THEN 1
                  WHEN COALESCE(s.sold_30d, 0) = 0 THEN 3 ELSE 2 END,
             days_of_stock ASC NULLS LAST, d.id ASC
  `);
}
