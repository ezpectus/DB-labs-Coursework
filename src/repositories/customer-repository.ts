// Owner: Denys Stepanenko (@ezpectus)
// Files: src/repositories/customer-repository.ts
import type { PrismaClient } from "@prisma/client";

export function findCustomerById(db: PrismaClient, id: number) {
  return db.customer.findUnique({
    where: { id },
    select: { id: true, deletedAt: true },
  });
}

export function softDeleteCustomer(db: PrismaClient, id: number) {
  return db.customer.updateMany({
    where: { id, deletedAt: null },
    data: { deletedAt: new Date() },
  });
}

export function countCustomerOrders(db: PrismaClient, customerId: number) {
  return db.order.count({ where: { customerId } });
}
