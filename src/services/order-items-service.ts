// Owner: @sanyalovemoney
// Files: src/services/order-items-service.ts
import { Prisma, type PrismaClient } from "@prisma/client";
import { AppError } from "../domain/app-error";
import type { PaymentMethod } from "../domain/order-input";
import {
  parseCustomerRetentionInput,
  parseDeleteOrderItemInput,
  parseGetOrderItemsInput,
  parseListDeliveredOrdersInput,
  parseReorderInput,
  parseUpdateOrderItemsInput,
} from "../domain/order-items-input";
import { prisma } from "../repositories/db";
import { withTransactionRetry } from "./tx-retry";
import * as checkoutRepository from "../repositories/checkout-repository";
import * as orderItemsRepository from "../repositories/order-items-repository";
import { checkoutOrder } from "./checkout-service";

export async function reorderDeliveredOrder(
  value: unknown,
  db: PrismaClient = prisma,
) {
  const input = parseReorderInput(value);

  const sourceOrder = await orderItemsRepository.findOrderForReorder(
    db,
    input.sourceOrderId,
  );
  if (!sourceOrder || sourceOrder.customerId !== input.customerId) {
    throw new AppError("ORDER_NOT_FOUND", 404);
  }
  if (sourceOrder.status !== "delivered") {
    throw new AppError("ORDER_NOT_DELIVERED", 409);
  }
  if (sourceOrder.items.length === 0) {
    throw new AppError("ORDER_HAS_NO_ITEMS", 409);
  }

  return checkoutOrder(
    {
      customerId: input.customerId,
      restaurantId: sourceOrder.restaurantId,
      deliveryAddress: input.deliveryAddress ?? sourceOrder.deliveryAddress,
      paymentMethod:
        input.paymentMethod ?? (sourceOrder.paymentMethod as PaymentMethod),
      items: sourceOrder.items,
    },
    db,
  );
}

export async function updateOrderItems(
  value: unknown,
  db: PrismaClient = prisma,
) {
  const input = parseUpdateOrderItemsInput(value);

  const claimTimestamp = new Date();
  const claimed = await orderItemsRepository.claimOrderForUpdate(
    db,
    input.orderId,
    input.expectedUpdatedAt,
    claimTimestamp,
  );
  if (claimed !== 1) {
    const order = await orderItemsRepository.findOrderWithItemsAndPayment(
      db,
      input.orderId,
    );
    if (!order) throw new AppError("ORDER_NOT_FOUND", 404);
    if (order.status !== "created") {
      throw new AppError("ORDER_NOT_EDITABLE", 409);
    }
    if (order.payment?.status === "paid") {
      throw new AppError("ORDER_ALREADY_PAID", 409);
    }
    throw new AppError("STALE_ORDER_UPDATE", 409);
  }

  return withTransactionRetry(() => db.$transaction(async (tx) => {
    const order = await orderItemsRepository.findOrderWithItemsAndPayment(
      tx,
      input.orderId,
    );
    if (!order) throw new AppError("ORDER_NOT_FOUND", 404);
    if (order.status !== "created") {
      throw new AppError("ORDER_NOT_EDITABLE", 409);
    }
    if (order.payment?.status === "paid") {
      throw new AppError("ORDER_ALREADY_PAID", 409);
    }

    const dishes = await checkoutRepository.findDishes(
      tx,
      input.items.map((item) => item.dishId),
    );
    if (dishes.length !== input.items.length) {
      throw new AppError("DISH_NOT_FOUND", 404);
    }

    const oldItemsById = new Map(
      order.items.map((item) => [item.dishId, item]),
    );
    const dishesById = new Map(dishes.map((dish) => [dish.id, dish]));
    for (const item of input.items) {
      const dish = dishesById.get(item.dishId)!;
      if (dish.restaurantId !== order.restaurantId) {
        throw new AppError("DISH_RESTAURANT_MISMATCH", 409);
      }
      const oldQty = oldItemsById.get(item.dishId)?.quantity ?? 0;
      if (item.quantity > oldQty && !dish.isAvailable) {
        throw new AppError("DISH_UNAVAILABLE", 409);
      }
    }

    const newItemsById = new Map(
      input.items.map((item) => [item.dishId, item]),
    );

    const allDishIds = Array.from(
      new Set([...oldItemsById.keys(), ...newItemsById.keys()]),
    ).sort((a, b) => a - b);

    for (const dishId of allDishIds) {
      const oldQty = oldItemsById.get(dishId)?.quantity ?? 0;
      const newQty = newItemsById.get(dishId)?.quantity ?? 0;
      const delta = newQty - oldQty;

      if (delta > 0) {
        const decremented = await checkoutRepository.decrementDishStock(
          tx,
          dishId,
          delta,
        );
        if (decremented.count !== 1) {
          throw new AppError("INSUFFICIENT_STOCK", 409);
        }
      } else if (delta < 0) {
        await orderItemsRepository.incrementDishStock(tx, dishId, -delta);
      }
    }

    const removedDishIds = order.items
      .filter((item) => !newItemsById.has(item.dishId))
      .map((item) => item.dishId);
    if (removedDishIds.length > 0) {
      await orderItemsRepository.deleteOrderItemsByDishIds(
        tx,
        order.id,
        removedDishIds,
      );
    }

    const itemsToCreate: Array<{
      dishId: number;
      quantity: number;
      unitPrice: Prisma.Decimal;
    }> = [];
    const pricedItems: Array<{
      dishId: number;
      quantity: number;
      unitPrice: Prisma.Decimal;
    }> = [];

    for (const item of input.items) {
      const existing = oldItemsById.get(item.dishId);
      if (existing) {
        if (existing.quantity !== item.quantity) {
          await orderItemsRepository.updateOrderItemQuantity(
            tx,
            order.id,
            item.dishId,
            item.quantity,
          );
        }
        pricedItems.push({
          dishId: item.dishId,
          quantity: item.quantity,
          unitPrice: existing.unitPrice,
        });
      } else {
        const unitPrice = dishesById.get(item.dishId)!.price;
        itemsToCreate.push({
          dishId: item.dishId,
          quantity: item.quantity,
          unitPrice,
        });
        pricedItems.push({
          dishId: item.dishId,
          quantity: item.quantity,
          unitPrice,
        });
      }
    }

    if (itemsToCreate.length > 0) {
      await checkoutRepository.createOrderItems(tx, order.id, itemsToCreate);
    }

    const newTotalAmount = pricedItems.reduce(
      (total, item) => total.plus(item.unitPrice.mul(item.quantity)),
      new Prisma.Decimal(0),
    );
    const nextUpdatedAt = new Date(
      Math.max(Date.now(), order.updatedAt.getTime() + 1),
    );

    const updatedCount =
      await orderItemsRepository.updateOrderTotalIfVersionMatches(
        tx,
        order.id,
        order.updatedAt,
        newTotalAmount,
        nextUpdatedAt,
      );
    if (updatedCount !== 1) {
      throw new AppError("STALE_ORDER_UPDATE", 409);
    }

    if (order.payment?.status === "pending") {
      await orderItemsRepository.updatePendingPaymentAmount(
        tx,
        order.id,
        newTotalAmount,
      );
    }

    return checkoutRepository.findCreatedOrder(tx, order.id);
  }));
}

export async function deleteOrderItem(
  value: unknown,
  db: PrismaClient = prisma,
) {
  const input = parseDeleteOrderItemInput(value);

  if (input.expectedUpdatedAt) {
    const claimTimestamp = new Date();
    const claimed = await orderItemsRepository.claimOrderForUpdate(
      db,
      input.orderId,
      input.expectedUpdatedAt,
      claimTimestamp,
    );
    if (claimed !== 1) {
      const order = await orderItemsRepository.findOrderWithItemsAndPayment(
        db,
        input.orderId,
      );
      if (!order) throw new AppError("ORDER_NOT_FOUND", 404);
      if (order.status !== "created") {
        throw new AppError("ORDER_NOT_EDITABLE", 409);
      }
      if (order.payment?.status === "paid") {
        throw new AppError("ORDER_ALREADY_PAID", 409);
      }
      throw new AppError("STALE_ORDER_UPDATE", 409);
    }
  }

  return withTransactionRetry(() => db.$transaction(async (tx) => {
    if (!input.expectedUpdatedAt) {
      await orderItemsRepository.lockOrderForUpdate(tx, input.orderId);
    }

    const order = await orderItemsRepository.findOrderWithItemsAndPayment(
      tx,
      input.orderId,
    );
    if (!order) throw new AppError("ORDER_NOT_FOUND", 404);
    if (order.status !== "created") {
      throw new AppError("ORDER_NOT_EDITABLE", 409);
    }
    if (order.payment?.status === "paid") {
      throw new AppError("ORDER_ALREADY_PAID", 409);
    }

    const targetItem = order.items.find((item) => item.dishId === input.dishId);
    if (!targetItem) {
      throw new AppError("ORDER_ITEM_NOT_FOUND", 404);
    }
    if (order.items.length <= 1) {
      throw new AppError("LAST_ORDER_ITEM_FORBIDDEN", 409);
    }

    const deleted = await orderItemsRepository.deleteOrderItemsByDishIds(
      tx,
      order.id,
      [input.dishId],
    );
    if (deleted.count !== 1) {
      throw new AppError("STALE_ORDER_UPDATE", 409);
    }

    await orderItemsRepository.incrementDishStock(
      tx,
      input.dishId,
      targetItem.quantity,
    );

    const remainingItems = order.items.filter(
      (item) => item.dishId !== input.dishId,
    );
    const newTotalAmount = remainingItems.reduce(
      (total, item) => total.plus(item.unitPrice.mul(item.quantity)),
      new Prisma.Decimal(0),
    );
    const nextUpdatedAt = new Date(
      Math.max(Date.now(), order.updatedAt.getTime() + 1),
    );

    const updatedCount =
      await orderItemsRepository.updateOrderTotalIfVersionMatches(
        tx,
        order.id,
        order.updatedAt,
        newTotalAmount,
        nextUpdatedAt,
      );
    if (updatedCount !== 1) {
      throw new AppError("STALE_ORDER_UPDATE", 409);
    }

    if (order.payment?.status === "pending") {
      await orderItemsRepository.updatePendingPaymentAmount(
        tx,
        order.id,
        newTotalAmount,
      );
    }

    return checkoutRepository.findCreatedOrder(tx, order.id);
  }));
}

export async function getOrderItems(
  value: unknown,
  db: PrismaClient = prisma,
) {
  const input = parseGetOrderItemsInput(value);

  const order = await orderItemsRepository.findOrderWithItemDetails(
    db,
    input.orderId,
  );
  if (!order) throw new AppError("ORDER_NOT_FOUND", 404);

  return {
    orderId: order.id,
    status: order.status,
    totalAmount: order.totalAmount,
    // inc-015: оптимістичний гейт редагування вимагає expectedUpdatedAt —
    // токен версії має читатись з representation ресурсу, інакше edit
    // неможливий для будь-якого замовлення, яке клієнт не створив щойно сам
    updatedAt: order.updatedAt,
    items: order.items.map((item) => ({
      dishId: item.dishId,
      dishName: item.dish.name,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      lineTotal: item.unitPrice.mul(item.quantity),
      currentPrice: item.dish.price,
      isAvailable: item.dish.isAvailable,
      stockCount: item.dish.stockCount,
    })),
  };
}

export async function listDeliveredOrdersForReorder(
  value: unknown,
  db: PrismaClient = prisma,
) {
  const input = parseListDeliveredOrdersInput(value);

  return orderItemsRepository.findDeliveredOrdersForReorder(
    db,
    input.customerId,
    input.limit,
    input.offset,
  );
}

export async function getCustomerRetention(
  value: unknown = {},
  db: PrismaClient = prisma,
) {
  const input = parseCustomerRetentionInput(value);

  return orderItemsRepository.findCustomerRetentionCohorts(
    db,
    input.from,
    input.to,
  );
}
