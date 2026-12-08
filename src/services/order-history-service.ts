// Owner: Denys Stepanenko (@ezpectus)
// Files: src/services/order-history-service.ts
import type { PrismaClient } from "@prisma/client";
import { parseOrderHistoryInput } from "../domain/order-history-input";
import { prisma } from "../repositories/db";
import * as orderHistoryRepository from "../repositories/order-history-repository";

export async function getOrderHistory(
  value: unknown,
  db: PrismaClient = prisma,
) {
  const input = parseOrderHistoryInput(value);

  const [orders, total] = await Promise.all([
    orderHistoryRepository.findOrderHistoryPage(db, input),
    orderHistoryRepository.countCustomerOrders(db, input.customerId),
  ]);

  return {
    orders,
    total,
    page: input.page,
    limit: input.limit,
  };
}
