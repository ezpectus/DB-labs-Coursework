// Owner: @sanyalovemoney
// Files: src/repositories/order-items-repository.ts
import type { Prisma, PrismaClient } from "@prisma/client";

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
