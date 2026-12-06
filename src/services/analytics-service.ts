// Owner: Denys Stepanenko (@ezpectus)
// Files: src/services/analytics-service.ts
import type { PrismaClient } from "@prisma/client";
import { prisma } from "../repositories/db";
import { queryMonthlyRevenue } from "../repositories/analytics-repository";

export async function getMonthlyRevenue(db: PrismaClient = prisma) {
  const rows = await queryMonthlyRevenue(db);

  return rows.map((row) => ({
    restaurantId: row.restaurant_id,
    restaurantName: row.restaurant_name,
    month: row.month,
    orderCount: row.order_count,
    revenue: row.revenue,
  }));
}
