// Owner: Oleksii Taraiev (@Jutsu78)
// Files: src/services/delivery-service.ts
import { Prisma, type PrismaClient } from "@prisma/client";
import { AppError } from "../domain/app-error";
import {
  WAITING_COURIER_STATUSES,
  canTransitionOrderStatus,
  parseActiveCouriersByVehicleInput,
  parseBatchOnboardCouriersInput,
  parseDeactivateCourierInput,
  parseOrderStatusTransitionInput,
  parseOrdersAwaitingCourierInput,
} from "../domain/delivery-input";
import { prisma } from "../repositories/db";
import { withTransactionRetry } from "./tx-retry";
import * as deliveryRepository from "../repositories/delivery-repository";

export async function batchOnboardCouriers(
  value: unknown,
  db: PrismaClient = prisma,
) {
  const input = parseBatchOnboardCouriersInput(value);

  return withTransactionRetry(() => db.$transaction(async (tx) => {
    const createdCouriers: Array<{
      id: number;
      fullName: string;
      phone: string;
      vehicleType: string;
      isActive: boolean;
      assignedOrderId: number | null;
    }> = [];

    for (const item of input.couriers) {
      let courier;
      try {
        courier = await deliveryRepository.createCourier(tx, item);
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2002"
        ) {
          throw new AppError("COURIER_PHONE_ALREADY_EXISTS", 409);
        }
        throw error;
      }

      if (item.orderId !== undefined) {
        const assigned = await deliveryRepository.assignOrderIfWaiting(
          tx,
          item.orderId,
          courier.id,
          WAITING_COURIER_STATUSES,
        );

        if (assigned.count !== 1) {
          const order = await deliveryRepository.findOrderStatusById(
            tx,
            item.orderId,
          );
          if (!order) {
            throw new AppError("ORDER_NOT_FOUND", 404);
          }
          if (order.courierId !== null) {
            throw new AppError("ORDER_ALREADY_ASSIGNED", 409);
          }
          throw new AppError("ORDER_NOT_DISPATCHABLE", 409);
        }
      }

      createdCouriers.push({
        ...courier,
        assignedOrderId: item.orderId ?? null,
      });
    }

    return { couriers: createdCouriers };
  }));
}

export async function transitionOrderStatus(
  value: unknown,
  db: PrismaClient = prisma,
) {
  const input = parseOrderStatusTransitionInput(value);

  if (!canTransitionOrderStatus(input.expectedStatus, input.nextStatus)) {
    throw new AppError("INVALID_STATUS_TRANSITION", 409);
  }

  const requireCourier =
    input.nextStatus === "delivering" || input.nextStatus === "delivered";

  // helper: перехід у cancelled повертає сток атомарно разом зі зміною
  // статусу (inc-010: checkout списує сток, а скасування його не повертало —
  // інвентар мовчки витікав). Умовний UPDATE усередині tx гарантує, що
  // повертає сток лише переможець гонки: програвший бачить count=0 і
  // відкочується разом із невиконаними інкрементами.
  const updated = input.nextStatus === "cancelled"
    ? await withTransactionRetry(async () =>
        db.$transaction(async (tx) => {
          const result = await tx.order.updateMany({
            where: { id: input.orderId, status: input.expectedStatus },
            data: { status: "cancelled" },
          });
          if (result.count === 1) {
            const items = await tx.orderItem.findMany({
              where: { orderId: input.orderId },
            });
            for (const item of items) {
              await tx.dish.update({
                where: { id: item.dishId },
                data: { stockCount: { increment: item.quantity } },
              });
            }
          }
          return { count: result.count };
        }),
      )
    : await deliveryRepository.transitionOrderStatusConditional(
        db,
        input.orderId,
        input.expectedStatus,
        input.nextStatus,
        requireCourier,
      );

  if (updated.count === 1) {
    const order = await deliveryRepository.findOrderStatusById(
      db,
      input.orderId,
    );
    return {
      orderId: input.orderId,
      previousStatus: input.expectedStatus,
      status: order ? order.status : input.nextStatus,
      courierId: order ? order.courierId : null,
      updatedAt: order ? order.updatedAt : new Date(),
    };
  }

  const order = await deliveryRepository.findOrderStatusById(db, input.orderId);
  if (!order) {
    throw new AppError("ORDER_NOT_FOUND", 404);
  }
  if (order.status !== input.expectedStatus) {
    throw new AppError("STALE_ORDER_STATUS", 409);
  }
  if (requireCourier && order.courierId === null) {
    throw new AppError("COURIER_REQUIRED", 409);
  }
  throw new AppError("STALE_ORDER_STATUS", 409);
}

export async function deactivateCourier(
  value: unknown,
  db: PrismaClient = prisma,
) {
  const input = parseDeactivateCourierInput(value);

  const updated = await deliveryRepository.deactivateCourierIfActive(
    db,
    input.courierId,
  );

  if (updated.count === 1) {
    const courier = await deliveryRepository.findCourierById(
      db,
      input.courierId,
    );
    return courier!;
  }

  const courier = await deliveryRepository.findCourierById(db, input.courierId);
  if (!courier) {
    throw new AppError("COURIER_NOT_FOUND", 404);
  }
  throw new AppError("COURIER_ALREADY_INACTIVE", 409);
}

export async function listOrdersAwaitingCourier(
  value: unknown,
  db: PrismaClient = prisma,
) {
  const input = parseOrdersAwaitingCourierInput(value);
  const statuses = input.status ? [input.status] : WAITING_COURIER_STATUSES;
  const skip = (input.page - 1) * input.limit;

  const [items, total] = await withTransactionRetry(() => db.$transaction(
    async (tx) => {
      const orders = await deliveryRepository.findOrdersAwaitingCourier(
        tx,
        statuses,
        skip,
        input.limit,
      );
      const count = await deliveryRepository.countOrdersAwaitingCourier(
        tx,
        statuses,
      );
      return [orders, count] as const;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  ));

  return {
    items,
    total,
    page: input.page,
    limit: input.limit,
  };
}

export async function listActiveCouriersByVehicle(
  value: unknown,
  db: PrismaClient = prisma,
) {
  const input = parseActiveCouriersByVehicleInput(value);
  return deliveryRepository.findActiveCouriersByVehicle(db, input.vehicleType);
}

export async function getDeliveryAnalytics(db: PrismaClient = prisma) {
  const rows = await deliveryRepository.queryDeliveryAnalytics(db);

  return rows.map((row) => ({
    courierId: row.courier_id,
    courierName: row.courier_name,
    vehicleType: row.vehicle_type,
    isActive: row.is_active,
    deliveredOrders: row.delivered_orders,
    avgProxyDeliveryMinutes: row.avg_proxy_delivery_minutes,
    minProxyDeliveryMinutes: row.min_proxy_delivery_minutes,
    maxProxyDeliveryMinutes: row.max_proxy_delivery_minutes,
    totalDeliveredAmount: row.total_delivered_amount,
    vehicleAvgProxyMinutes: row.vehicle_avg_proxy_minutes,
    vehicleRank: row.vehicle_rank,
  }));
}