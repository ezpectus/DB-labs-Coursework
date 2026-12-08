// Owner: Denys Stepanenko (@ezpectus)
// Files: src/repositories/order-history-repository.ts
import type { PrismaClient } from "@prisma/client";

export function findOrderHistoryPage(
  db: PrismaClient,
  input: { customerId: number; page: number; limit: number },
) {
  return db.order.findMany({
    where: { customerId: input.customerId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (input.page - 1) * input.limit,
    take: input.limit,
    select: {
      id: true,
      status: true,
      totalAmount: true,
      createdAt: true,
      restaurant: { select: { id: true, name: true } },
    },
  });
}

export function countCustomerOrders(db: PrismaClient, customerId: number) {
  return db.order.count({ where: { customerId } });
}
