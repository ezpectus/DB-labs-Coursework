// Owner: @sanyalovemoney
// Files: src/services/order-items-service.ts
import type { PrismaClient } from "@prisma/client";
import { AppError } from "../domain/app-error";
import type { PaymentMethod } from "../domain/order-input";
import {
  parseCustomerRetentionInput,
  parseGetOrderItemsInput,
  parseListDeliveredOrdersInput,
  parseReorderInput,
} from "../domain/order-items-input";
import { prisma } from "../repositories/db";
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
