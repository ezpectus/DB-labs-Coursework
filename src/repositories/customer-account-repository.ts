// Owner: Kyrylo (@kirgafan)
// Files: src/repositories/customer-account-repository.ts
import type { Customer, Prisma, PrismaClient } from "@prisma/client";
import { incrementDishStock } from "./order-items-repository";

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

export async function deleteUnpaidOrder(tx: Prisma.TransactionClient, orderId: number) {
  await tx.payment.deleteMany({ where: { orderId, status: { in: ["pending", "failed"] } } });
  const items = await tx.orderItem.findMany({
    where: { orderId },
    orderBy: { dishId: "asc" },
    select: { dishId: true, quantity: true },
  });
  const deleted = await tx.order.deleteMany({
    where: { id: orderId, status: "cancelled", payment: null },
  });
  if (deleted.count === 0) return false;
  for (const item of items) {
    await incrementDishStock(tx, item.dishId, item.quantity);
  }
  return true;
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
