// Owner: @sanyalovemoney
// Files: src/repositories/order-items-repository.ts
import { Prisma, type PrismaClient } from "@prisma/client";

type DbClient = PrismaClient | Prisma.TransactionClient;

export function findOrderForReorder(db: DbClient, orderId: number) {
  return db.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      customerId: true,
      restaurantId: true,
      status: true,
      deliveryAddress: true,
      paymentMethod: true,
      items: {
        orderBy: { dishId: "asc" },
        select: {
          dishId: true,
          quantity: true,
        },
      },
    },
  });
}

// helper: Denys Stepanenko (@ezpectus) — інтеграційний фікс 13.12.
// Клас дефекту: timestamp-precision aliasing в optimistic gate.
// Trunc-порівняння йде до мілісекунд (JS Date мікросекунд не несе),
// тому якщо claim потрапляв у ТУ САМУ мілісекунду що й попередній запис
// рядка, записане значення було для гейта невідмінним від старого —
// і другий претендент теж проходив. Удвох вони входили в tx, програвший
// ловив сирий P2002 на unique order_items замість чесної 409 (поймано
// на машині тімейта; локально вікно вмс — відтворюється рідко).
// Лікування: запис монотонний — GREATEST(переданий час, updated_at+1ms).
// floor(x+1мс) завжди СТРОГО більше floor(x), тому trunc-версія
// просувається гарантовано незалежно від точності годинника.
// Фінальний write усередині tx перевіряє версію, ПРОЧИТАНУ В ТІЙ ЖЕ tx
// (order.updatedAt) — вона завжди дорівнює фактично записаній гейтом,
// тому ланцюг версій не розривається навіть в alias-випадку.
export function claimOrderForUpdate(
  db: PrismaClient,
  orderId: number,
  expectedUpdatedAt: Date,
  claimTimestamp: Date,
) {
  return db.$executeRaw(Prisma.sql`
    UPDATE orders
    SET updated_at = GREATEST(
      ${claimTimestamp}::timestamptz,
      updated_at + interval '1 millisecond'
    )
    WHERE id = ${orderId}
      AND DATE_TRUNC('milliseconds', updated_at) = DATE_TRUNC('milliseconds', ${expectedUpdatedAt}::timestamptz)
  `);
}

export function lockOrderForUpdate(
  tx: Prisma.TransactionClient,
  orderId: number,
) {
  return tx.$queryRaw<Array<{ id: number; status: string }>>(
    Prisma.sql`SELECT id, status FROM orders WHERE id = ${orderId} FOR UPDATE`,
  );
}

export function findOrderWithItemsAndPayment(
  tx: Prisma.TransactionClient,
  orderId: number,
) {
  return tx.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      restaurantId: true,
      status: true,
      totalAmount: true,
      updatedAt: true,
      items: {
        orderBy: { dishId: "asc" },
        select: {
          dishId: true,
          quantity: true,
          unitPrice: true,
        },
      },
      payment: {
        select: {
          id: true,
          status: true,
        },
      },
    },
  });
}

export function incrementDishStock(
  tx: Prisma.TransactionClient,
  dishId: number,
  quantity: number,
) {
  return tx.dish.update({
    where: { id: dishId },
    data: { stockCount: { increment: quantity } },
  });
}

export function deleteOrderItemsByDishIds(
  tx: Prisma.TransactionClient,
  orderId: number,
  dishIds: number[],
) {
  return tx.orderItem.deleteMany({
    where: {
      orderId,
      dishId: { in: dishIds },
    },
  });
}

export function updateOrderItemQuantity(
  tx: Prisma.TransactionClient,
  orderId: number,
  dishId: number,
  quantity: number,
) {
  return tx.orderItem.update({
    where: { orderId_dishId: { orderId, dishId } },
    data: { quantity },
  });
}

export function updateOrderTotalIfVersionMatches(
  tx: Prisma.TransactionClient,
  orderId: number,
  expectedUpdatedAt: Date,
  newTotalAmount: Prisma.Decimal,
  nextUpdatedAt: Date,
) {
  // Truncate to ms so JS Date matches Postgres TIMESTAMPTZ(6) defaults.
  return tx.$executeRaw(Prisma.sql`
    UPDATE orders
    SET total_amount = ${newTotalAmount}, updated_at = ${nextUpdatedAt}
    WHERE id = ${orderId}
      AND status = 'created'
      AND DATE_TRUNC('milliseconds', updated_at) = DATE_TRUNC('milliseconds', ${expectedUpdatedAt}::timestamptz)
  `);
}

export function updatePendingPaymentAmount(
  tx: Prisma.TransactionClient,
  orderId: number,
  amount: Prisma.Decimal,
) {
  return tx.payment.updateMany({
    where: {
      orderId,
      status: "pending",
    },
    data: { amount },
  });
}

export function findOrderWithItemDetails(db: DbClient, orderId: number) {
  return db.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      status: true,
      totalAmount: true,
      updatedAt: true,
      items: {
        orderBy: { dishId: "asc" },
        select: {
          dishId: true,
          quantity: true,
          unitPrice: true,
          dish: {
            select: {
              name: true,
              price: true,
              isAvailable: true,
              stockCount: true,
            },
          },
        },
      },
    },
  });
}

export function findDeliveredOrdersForReorder(
  db: DbClient,
  customerId: number,
  limit: number,
  offset: number,
) {
  return db.order.findMany({
    where: {
      customerId,
      status: "delivered",
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit,
    skip: offset,
    select: {
      id: true,
      restaurantId: true,
      totalAmount: true,
      deliveryAddress: true,
      paymentMethod: true,
      createdAt: true,
      restaurant: {
        select: {
          id: true,
          name: true,
          isActive: true,
        },
      },
      items: {
        orderBy: { dishId: "asc" },
        select: {
          dishId: true,
          quantity: true,
          unitPrice: true,
          dish: {
            select: {
              name: true,
              price: true,
              isAvailable: true,
              stockCount: true,
            },
          },
        },
      },
    },
  });
}

export interface CustomerRetentionRow {
  cohortMonth: string;
  cohortCustomers: number;
  retainedCustomers: number;
  retentionRatePct: string;
  avgDaysToSecondOrder: string | null;
}

export async function findCustomerRetentionCohorts(
  db: DbClient,
  from: Date,
  to: Date,
): Promise<CustomerRetentionRow[]> {
  const rows = await db.$queryRaw<
    Array<{
      cohort_month: string;
      cohort_customers: number;
      retained_customers: number;
      retention_rate_pct: Prisma.Decimal;
      avg_days_to_second_order: Prisma.Decimal | null;
    }>
  >(Prisma.sql`
    WITH delivered_orders AS (
      SELECT
        o.customer_id,
        o.created_at,
        -- UTC buckets avoid session-timezone shifts across environments.
        -- Sequencing spans ALL delivered orders (no date window): a cohort is
        -- the first-EVER order month; windowing here would silently re-cohort
        -- repeat customers. The window filters cohort months at the end.
        MIN(DATE_TRUNC('month', o.created_at AT TIME ZONE 'UTC')) OVER (
          PARTITION BY o.customer_id
        ) AS cohort_month,
        ROW_NUMBER() OVER (
          PARTITION BY o.customer_id
          ORDER BY o.created_at ASC, o.id ASC
        ) AS order_seq,
        MIN(o.created_at) OVER (PARTITION BY o.customer_id) AS first_order_at
      FROM orders o
      WHERE o.status = 'delivered'
    ),
    customer_retention AS (
      SELECT
        cohort_month,
        customer_id,
        MAX(CASE WHEN order_seq > 1 THEN 1 ELSE 0 END) AS is_retained,
        MIN(
          CASE
            WHEN order_seq = 2
            THEN EXTRACT(EPOCH FROM (created_at - first_order_at)) / 86400.0
          END
        ) AS days_to_second_order
      FROM delivered_orders
      GROUP BY cohort_month, customer_id
    )
    SELECT
      TO_CHAR(cohort_month, 'YYYY-MM') AS cohort_month,
      COUNT(*)::int AS cohort_customers,
      SUM(is_retained)::int AS retained_customers,
      ROUND((SUM(is_retained)::numeric / COUNT(*)) * 100, 2) AS retention_rate_pct,
      ROUND(AVG(days_to_second_order)::numeric, 2) AS avg_days_to_second_order
    FROM customer_retention
    WHERE cohort_month >= DATE_TRUNC('month', ${from} AT TIME ZONE 'UTC')
      AND cohort_month < DATE_TRUNC('month', ${to} AT TIME ZONE 'UTC')
    GROUP BY cohort_month
    ORDER BY cohort_month ASC
  `);

  return rows.map((row) => ({
    cohortMonth: row.cohort_month,
    cohortCustomers: row.cohort_customers,
    retainedCustomers: row.retained_customers,
    retentionRatePct: row.retention_rate_pct.toString(),
    avgDaysToSecondOrder: row.avg_days_to_second_order?.toString() ?? null,
  }));
}
