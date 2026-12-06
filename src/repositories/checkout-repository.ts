// Owner: Denys Stepanenko (@ezpectus)
// Files: src/repositories/checkout-repository.ts
import { Prisma } from "@prisma/client";

type Transaction = Prisma.TransactionClient;

export function findCustomer(tx: Transaction, id: number) {
  return tx.customer.findUnique({
    where: { id },
    select: { id: true, deletedAt: true },
  });
}

export function findRestaurant(tx: Transaction, id: number) {
  return tx.restaurant.findUnique({
    where: { id },
    select: { id: true, isActive: true },
  });
}

export function findDishes(tx: Transaction, ids: number[]) {
  return tx.dish.findMany({
    where: { id: { in: ids } },
    orderBy: { id: "asc" },
    select: {
      id: true,
      restaurantId: true,
      price: true,
      isAvailable: true,
    },
  });
}

export function createOrder(
  tx: Transaction,
  data: {
    customerId: number;
    restaurantId: number;
    deliveryAddress: string;
    paymentMethod: string;
    totalAmount: Prisma.Decimal;
  },
) {
  return tx.order.create({ data, select: { id: true } });
}

export function createOrderItems(
  tx: Transaction,
  orderId: number,
  items: Array<{ dishId: number; quantity: number; unitPrice: Prisma.Decimal }>,
) {
  return tx.orderItem.createMany({
    data: items.map((item) => ({ ...item, orderId })),
  });
}

export function decrementDishStock(
  tx: Transaction,
  dishId: number,
  quantity: number,
) {
  return tx.dish.updateMany({
    where: {
      id: dishId,
      isAvailable: true,
      stockCount: { gte: quantity },
    },
    data: { stockCount: { decrement: quantity } },
  });
}

export function createPendingCardPayment(
  tx: Transaction,
  orderId: number,
  amount: Prisma.Decimal,
) {
  return tx.payment.create({
    data: { orderId, amount, method: "card", status: "pending" },
  });
}

export function findCreatedOrder(tx: Transaction, id: number) {
  return tx.order.findUniqueOrThrow({
    where: { id },
    include: {
      items: { orderBy: { dishId: "asc" } },
      payment: true,
    },
  });
}
