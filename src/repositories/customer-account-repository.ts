// Owner: Kyrylo (@kirgafan)
// Files: src/repositories/customer-account-repository.ts
import type { Customer, Prisma, PrismaClient } from "@prisma/client";

export async function insertCustomerIfNew(
  tx: Prisma.TransactionClient,
  data: { fullName: string; email: string; phone: string | null },
) {
  const existing = await tx.$queryRaw<{ id: number }[]>`
    SELECT id FROM customers WHERE LOWER(email) = ${data.email} LIMIT 1
  `;
  if (existing.length > 0) return null;

  const [customer] = await tx.$queryRaw<Customer[]>`
    INSERT INTO customers (full_name, email, phone)
    VALUES (${data.fullName}, ${data.email}, ${data.phone})
    ON CONFLICT (email) DO NOTHING
    RETURNING id, full_name AS "fullName", email, phone,
              created_at AS "createdAt", deleted_at AS "deletedAt"
  `;
  return customer ?? null;
}

export function changePhoneIfCurrent(
  tx: Prisma.TransactionClient,
  input: { customerId: number; expectedPhone: string | null; phone: string | null },
) {
  return tx.customer.updateMany({
    where: { id: input.customerId, deletedAt: null, phone: input.expectedPhone },
    data: { phone: input.phone },
  });
}

// helper: Denys Stepanenko (@ezpectus) — інтеграційний race-фікс 11.12.
// Уся операція зведена в ОДИН атомарний SQL-запит замість інтерактивної
// транзакції. Чому: інтерактивні $transaction на одному PrismaClient
// стартують серійно з ~2с кроком (заміряно, див. inc-002), тому в race
// двох видалень програвший вмирав з P2028 ще до першого запиту — у проді
// це була б невнятна 500 замість чесної 404. Один запит не потребує
// транзакції взагалі: Postgres виконує data-modifying CTE як єдину
// недільну дію — або все виконується, або нічого (overflow stock теж
// відкотить усе, як і раніше). Порядок ефектів у CTE не гарантований,
// тому позиції читаються зі знімка ДО змін (CTE items — звичайний SELECT),
// а order_items прибирає сам FK-cascade, без участі в логіці.
export async function deleteUnpaidOrderAtomic(db: PrismaClient, orderId: number) {
  // helper-note (inc-010): раніше тут був CTE restock, що повертав сток —
  // він компенсував діру, бо скасування замовлення сток НЕ повертало.
  // Тепер повернення належить самому скасуванню (transition у cancelled
  // робить це атомарно), а видалення — чисте прибирання записів. Якби
  // restock лишився й тут, ланцюжок cancel+delete створював би інвентар
  // з нічого: -1 на checkout, +1 на cancel, +1 на delete.
  const rows = await db.$queryRaw<{ deleted: number }[]>`
    WITH gone AS (
      DELETE FROM orders
      WHERE id = ${orderId} AND status = 'cancelled'
        AND NOT EXISTS (
          SELECT 1 FROM payments
          WHERE order_id = ${orderId} AND status NOT IN ('pending', 'failed')
        )
      RETURNING id
    ),
    dropped_payments AS (
      DELETE FROM payments WHERE order_id IN (SELECT id FROM gone)
    )
    SELECT count(*)::int AS deleted FROM gone
  `;
  return rows[0]?.deleted === 1;
}

export function findActiveCustomers(db: PrismaClient, start: Date, end: Date) {
  return db.customer.findMany({
    where: { deletedAt: null, createdAt: { gte: start, lt: end } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, fullName: true, email: true, phone: true, createdAt: true },
  });
}

interface CustomerOrder {
  id: number;
  createdAt: Date;
  status: string;
  totalAmount: Prisma.Decimal;
  paymentMethod: string;
  paymentStatus: string;
}

export async function findRestaurantHistory(
  db: PrismaClient,
  input: { customerId: number; restaurantId: number; page: number; limit: number },
) {
  const { customerId, restaurantId, page, limit } = input;
  const offset = (page - 1) * limit;
  return db.$transaction(async (tx) => {
    const orders = await tx.$queryRaw<CustomerOrder[]>`
      SELECT orders.id, orders.created_at AS "createdAt", orders.status,
             orders.total_amount AS "totalAmount", orders.payment_method AS "paymentMethod",
             COALESCE(payments.status, 'unpaid') AS "paymentStatus"
      FROM orders
      LEFT JOIN payments ON payments.order_id = orders.id
      WHERE orders.customer_id = ${customerId} AND orders.restaurant_id = ${restaurantId}
      ORDER BY orders.created_at DESC, orders.id DESC
      LIMIT ${limit} OFFSET ${offset}
    `;
    const total = await tx.order.count({ where: { customerId, restaurantId } });
    return { orders, total, page, limit };
  }, { isolationLevel: "RepeatableRead" });
}

interface CustomerLifetimeValue {
  customerId: number;
  fullName: string;
  deliveredOrders: number;
  ltv: Prisma.Decimal;
  tier: "new" | "regular" | "vip";
}

export function queryCustomerLifetimeValue(db: PrismaClient) {
  return db.$queryRaw<CustomerLifetimeValue[]>`
    WITH totals AS (
      SELECT customers.id AS "customerId",
             customers.full_name AS "fullName",
             COUNT(orders.id)::int AS "deliveredOrders",
             COALESCE(SUM(orders.total_amount), 0) AS ltv
      FROM customers
      LEFT JOIN orders ON orders.customer_id = customers.id
                      AND orders.status = 'delivered'
      GROUP BY customers.id, customers.full_name
    )
    SELECT totals.*,
           CASE
             WHEN "deliveredOrders" = 0 THEN 'new'
             WHEN ltv >= 500 THEN 'vip'
             ELSE 'regular'
           END AS tier
    FROM totals
    ORDER BY ltv DESC, "customerId" ASC
  `;
}
