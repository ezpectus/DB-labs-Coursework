// Owner: Denys Stepanenko (@ezpectus)
// Files: src/services/checkout-service.ts
import { Prisma, type PrismaClient } from "@prisma/client";
import { AppError } from "../domain/app-error";
import {
  parseCheckoutInput,
  type CheckoutInput,
} from "../domain/order-input";
import { prisma } from "../repositories/db";
import { withTransactionRetry } from "./tx-retry";
import * as checkoutRepository from "../repositories/checkout-repository";

export async function checkoutOrder(
  value: unknown,
  db: PrismaClient = prisma,
) {
  const input = parseCheckoutInput(value);
  return withTransactionRetry(() =>
    db.$transaction((tx) => checkoutInTransaction(tx, input)),
  );
}

export async function checkoutInTransaction(
  tx: Prisma.TransactionClient,
  input: CheckoutInput,
) {
  const customer = await checkoutRepository.findCustomer(tx, input.customerId);
  if (!customer || customer.deletedAt) {
    throw new AppError("CUSTOMER_NOT_FOUND", 404);
  }

  const restaurant = await checkoutRepository.findRestaurant(
    tx,
    input.restaurantId,
  );
  if (!restaurant || !restaurant.isActive) {
    throw new AppError("RESTAURANT_NOT_FOUND", 404);
  }

  const dishes = await checkoutRepository.findDishes(
    tx,
    input.items.map((item) => item.dishId),
  );
  if (dishes.length !== input.items.length) {
    throw new AppError("DISH_NOT_FOUND", 404);
  }

  const dishesById = new Map(dishes.map((dish) => [dish.id, dish]));
  const pricedItems = input.items.map((item) => {
    const dish = dishesById.get(item.dishId)!;
    if (dish.restaurantId !== input.restaurantId) {
      throw new AppError("DISH_RESTAURANT_MISMATCH", 409);
    }
    if (!dish.isAvailable) throw new AppError("DISH_UNAVAILABLE", 409);
    return {
      dishId: item.dishId,
      quantity: item.quantity,
      unitPrice: dish.price,
    };
  });

  const totalAmount = pricedItems.reduce(
    (total, item) => total.plus(item.unitPrice.mul(item.quantity)),
    new Prisma.Decimal(0),
  );
  const order = await checkoutRepository.createOrder(tx, {
    customerId: input.customerId,
    restaurantId: input.restaurantId,
    deliveryAddress: input.deliveryAddress,
    paymentMethod: input.paymentMethod,
    totalAmount,
  });
  await checkoutRepository.createOrderItems(tx, order.id, pricedItems);

  if (input.paymentMethod === "card") {
    await checkoutRepository.createPendingCardPayment(
      tx,
      order.id,
      totalAmount,
    );
  }

  for (const item of [...input.items].sort((a, b) => a.dishId - b.dishId)) {
    const result = await checkoutRepository.decrementDishStock(
      tx,
      item.dishId,
      item.quantity,
    );
    if (result.count !== 1) {
      throw new AppError("INSUFFICIENT_STOCK", 409);
    }
  }

  return checkoutRepository.findCreatedOrder(tx, order.id);
}
