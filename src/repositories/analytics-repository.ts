// Owner: Denys Stepanenko (@ezpectus)
// Files: src/repositories/analytics-repository.ts
import { Prisma, type PrismaClient } from "@prisma/client";

export interface MonthlyRevenueRow {
  restaurant_id: number;
  restaurant_name: string;
  month: Date;
  order_count: number;
  revenue: Prisma.Decimal;
}

export function queryMonthlyRevenue(db: PrismaClient) {
  return db.$queryRaw<MonthlyRevenueRow[]>(Prisma.sql`
    SELECT
      r.id AS restaurant_id,
      r.name AS restaurant_name,
      DATE_TRUNC('month', o.created_at) AS month,
      COUNT(o.id)::int AS order_count,
      SUM(o.total_amount) AS revenue
    FROM orders o
    JOIN restaurants r ON r.id = o.restaurant_id
    WHERE o.status = 'delivered'
    GROUP BY r.id, r.name, DATE_TRUNC('month', o.created_at)
    ORDER BY month DESC, revenue DESC
  `);
}
