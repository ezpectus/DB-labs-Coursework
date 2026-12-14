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
      DATE_TRUNC('month', o.created_at AT TIME ZONE 'UTC') AS month,
      COUNT(o.id)::int AS order_count,
      SUM(o.total_amount) AS revenue
    FROM orders o
    JOIN restaurants r ON r.id = o.restaurant_id
    WHERE o.status = 'delivered'
    GROUP BY r.id, r.name, DATE_TRUNC('month', o.created_at AT TIME ZONE 'UTC')
    ORDER BY month DESC, revenue DESC
  `);
}

// M5:Andrey Konkus (@konkusandrey-gif)
export interface AverageCheckRow {
  restaurant_id: number;
  restaurant_name: string;
  month: Date;
  order_count: number;
  avg_check: Prisma.Decimal;
  restaurant_overall_avg: Prisma.Decimal;
}

export function queryAverageCheckPerRestaurant(db: PrismaClient) {
  return db.$queryRaw<AverageCheckRow[]>(Prisma.sql`
    WITH monthly_stats AS (
      SELECT
        r.id AS restaurant_id,
        r.name AS restaurant_name,
        DATE_TRUNC('month', o.created_at AT TIME ZONE 'UTC') AS month,
        COUNT(o.id)::int AS order_count,
        SUM(o.total_amount) AS total_revenue,
        ROUND(AVG(o.total_amount)::numeric, 2) AS avg_check
      FROM orders o
      JOIN restaurants r ON r.id = o.restaurant_id
      WHERE o.status = 'delivered'
      GROUP BY r.id, r.name, DATE_TRUNC('month', o.created_at AT TIME ZONE 'UTC')
    )
    SELECT
      restaurant_id,
      restaurant_name,
      month,
      order_count,
      avg_check,
      ROUND(
        (SUM(total_revenue) OVER (PARTITION BY restaurant_id)
          / SUM(order_count) OVER (PARTITION BY restaurant_id))::numeric,
        2
      ) AS restaurant_overall_avg
    FROM monthly_stats
    ORDER BY month DESC, avg_check DESC
  `);
}