// Owner: Andrey Konkus (@konkusandrey-gif)
// Files: src/repositories/payment-repository.ts
import { Prisma, type PrismaClient } from "@prisma/client";
import type {
  PaymentMethod,
  PaymentStatus,
} from "../domain/payment-input";

export type DbClient = Prisma.TransactionClient | PrismaClient;

export function findOrdersForCodSettlement(db: DbClient, orderIds: number[]) {
  return db.order.findMany({
    where: { id: { in: orderIds } },
    select: {
      id: true,
      status: true,
      paymentMethod: true,
      totalAmount: true,
      payment: {
        select: { id: true, status: true },
      },
    },
  });
}

export function createPaidCashPayment(
  db: DbClient,
  orderId: number,
  amount: Prisma.Decimal,
) {
  return db.payment.create({
    data: {
      orderId,
      amount,
      method: "cash",
      status: "paid",
    },
  });
}

export function findPaymentWithOrder(db: DbClient, paymentId: number) {
  return db.payment.findUnique({
    where: { id: paymentId },
    select: {
      id: true,
      orderId: true,
      amount: true,
      method: true,
      status: true,
      createdAt: true,
      order: {
        select: { id: true, status: true },
      },
    },
  });
}

export function markPaymentRefundedIfPaid(db: DbClient, paymentId: number) {
  return db.payment.updateMany({
    where: {
      id: paymentId,
      status: "paid",
    },
    data: {
      status: "refunded",
    },
  });
}

export function deleteStalePendingPaymentAtomic(
  db: DbClient,
  paymentId: number,
  cutoffDate?: Date,
) {
  const staleConditions: Prisma.PaymentWhereInput[] = [
    { order: { status: "cancelled" } },
  ];

  if (cutoffDate) {
    staleConditions.push({ createdAt: { lt: cutoffDate } });
  }

  return db.payment.deleteMany({
    where: {
      id: paymentId,
      status: "pending",
      OR: staleConditions,
    },
  });
}

export async function selectPayments(
  db: DbClient,
  filters: {
    method?: PaymentMethod;
    status?: PaymentStatus;
    page: number;
    limit: number;
  },
) {
  const where: Prisma.PaymentWhereInput = {
    ...(filters.method ? { method: filters.method } : {}),
    ...(filters.status ? { status: filters.status } : {}),
  };

  const skip = (filters.page - 1) * filters.limit;

  const [items, total] = await Promise.all([
    db.payment.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip,
      take: filters.limit,
    }),
    db.payment.count({ where }),
  ]);

  return { items, total };
}

export async function selectOrdersWithPaymentStatus(
  db: DbClient,
  filters: {
    from?: Date;
    to?: Date;
    paymentStatus?: PaymentStatus | "unpaid";
    page: number;
    limit: number;
  },
) {
  const createdAtFilter: Prisma.DateTimeFilter = {
    ...(filters.from ? { gte: filters.from } : {}),
    ...(filters.to ? { lte: filters.to } : {}),
  };

  const paymentFilter: Prisma.OrderWhereInput =
    filters.paymentStatus === undefined
      ? {}
      : filters.paymentStatus === "unpaid"
        ? { payment: { is: null } }
        : { payment: { is: { status: filters.paymentStatus } } };

  const where: Prisma.OrderWhereInput = {
    ...(filters.from || filters.to ? { createdAt: createdAtFilter } : {}),
    ...paymentFilter,
  };

  const skip = (filters.page - 1) * filters.limit;

  const [orders, total] = await Promise.all([
    db.order.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip,
      take: filters.limit,
      select: {
        id: true,
        customerId: true,
        restaurantId: true,
        status: true,
        paymentMethod: true,
        totalAmount: true,
        createdAt: true,
        payment: {
          select: {
            id: true,
            status: true,
            method: true,
            amount: true,
            createdAt: true,
          },
        },
      },
    }),
    db.order.count({ where }),
  ]);

  const items = orders.map((order) => ({
    id: order.id,
    customerId: order.customerId,
    restaurantId: order.restaurantId,
    orderStatus: order.status,
    paymentMethod: order.paymentMethod,
    totalAmount: order.totalAmount,
    createdAt: order.createdAt,
    paymentStatus: order.payment?.status ?? "unpaid",
    payment: order.payment,
  }));

  return { items, total };
}
