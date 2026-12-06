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

export function findOrderWithItemDetails(db: DbClient, orderId: number) {
  return db.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      status: true,
      totalAmount: true,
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
