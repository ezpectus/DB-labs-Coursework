// Owner: Andrey Konkus (@konkusandrey-gif)
// Files: src/services/payment-service.ts
import { Prisma, type PrismaClient } from "@prisma/client";
import { AppError } from "../domain/app-error";
import {
  parseBatchSettleCodInput,
  parseDeletePendingPaymentInput,
  parseListOrdersWithPaymentInput,
  parseListPaymentsInput,
  parsePaymentIdInput,
} from "../domain/payment-input";
import { prisma } from "../repositories/db";
import { withTransactionRetry } from "./tx-retry";
import * as paymentRepository from "../repositories/payment-repository";

export async function batchSettleCodOrders(
  value: unknown,
  db: PrismaClient = prisma,
) {
  const input = parseBatchSettleCodInput(value);
  const sortedOrderIds = [...input.orderIds].sort((a, b) => a - b);

  try {
    return await withTransactionRetry(() => db.$transaction(async (tx) => {
      const orders = await paymentRepository.findOrdersForCodSettlement(
        tx,
        sortedOrderIds,
      );

      if (orders.length !== sortedOrderIds.length) {
        throw new AppError("ORDER_NOT_FOUND", 404);
      }

      const ordersById = new Map(orders.map((order) => [order.id, order]));
      const createdPayments = [];

      for (const orderId of sortedOrderIds) {
        const order = ordersById.get(orderId)!;

        if (order.paymentMethod !== "cash") {
          throw new AppError("ORDER_NOT_CASH", 409);
        }
        if (order.status !== "delivered") {
          throw new AppError("ORDER_NOT_DELIVERED", 409);
        }
        if (order.payment !== null) {
          throw new AppError("PAYMENT_ALREADY_EXISTS", 409);
        }

        const payment = await paymentRepository.createPaidCashPayment(
          tx,
          order.id,
          order.totalAmount,
        );
        createdPayments.push(payment);
      }

      return createdPayments;
    }));
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new AppError("PAYMENT_ALREADY_EXISTS", 409);
    }
    throw error;
  }
}

export async function refundPayment(
  value: unknown,
  db: PrismaClient = prisma,
) {
  const { paymentId } = parsePaymentIdInput(value);

  const updated = await paymentRepository.markPaymentRefundedIfPaid(
    db,
    paymentId,
  );

  if (updated.count === 1) {
    return paymentRepository.findPaymentWithOrder(db, paymentId);
  }

  const existing = await paymentRepository.findPaymentWithOrder(db, paymentId);
  if (!existing) {
    throw new AppError("PAYMENT_NOT_FOUND", 404);
  }

  if (existing.status === "refunded") {
    throw new AppError("PAYMENT_ALREADY_REFUNDED", 409);
  }

  throw new AppError("PAYMENT_NOT_PAID", 409);
}

export async function deletePendingPayment(
  value: unknown,
  db: PrismaClient = prisma,
) {
  const { paymentId, olderThanMinutes } = parseDeletePendingPaymentInput(value);

  const cutoffDate =
    olderThanMinutes !== undefined
      ? new Date(Date.now() - olderThanMinutes * 60_000)
      : undefined;

  const deleted = await paymentRepository.deleteStalePendingPaymentAtomic(
    db,
    paymentId,
    cutoffDate,
  );

  if (deleted.count === 1) {
    return { deletedId: paymentId };
  }

  const existing = await paymentRepository.findPaymentWithOrder(db, paymentId);
  if (!existing) {
    throw new AppError("PAYMENT_NOT_FOUND", 404);
  }

  if (existing.status !== "pending") {
    throw new AppError("PAYMENT_NOT_PENDING", 409);
  }

  throw new AppError("PAYMENT_NOT_STALE", 409);
}

export async function listPayments(
  value: unknown,
  db: PrismaClient = prisma,
) {
  const filters = parseListPaymentsInput(value);
  const { items, total } = await paymentRepository.selectPayments(db, filters);

  return {
    items,
    page: filters.page,
    limit: filters.limit,
    total,
  };
}

export async function listOrdersWithPaymentStatus(
  value: unknown,
  db: PrismaClient = prisma,
) {
  const filters = parseListOrdersWithPaymentInput(value);
  const { items, total } = await paymentRepository.selectOrdersWithPaymentStatus(
    db,
    filters,
  );

  return {
    items,
    page: filters.page,
    limit: filters.limit,
    total,
  };
}
