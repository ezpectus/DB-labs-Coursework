// Owner: Oleksii Taraiev (@Jutsu78)
// Files: src/repositories/delivery-repository.ts
import { Prisma, type PrismaClient } from "@prisma/client";
import type {
  OrderStatus,
  VehicleType,
  WaitingCourierStatus,
} from "../domain/delivery-input";

type DbClient = PrismaClient | Prisma.TransactionClient;

export interface DeliveryAnalyticsRow {
  courier_id: number;
  courier_name: string;
  vehicle_type: string;
  is_active: boolean;
  delivered_orders: number;
  avg_proxy_delivery_minutes: Prisma.Decimal;
  min_proxy_delivery_minutes: Prisma.Decimal;
  max_proxy_delivery_minutes: Prisma.Decimal;
  total_delivered_amount: Prisma.Decimal;
  vehicle_avg_proxy_minutes: Prisma.Decimal;
  vehicle_rank: number;
}

export function createCourier(
  db: DbClient,
  data: { fullName: string; phone: string; vehicleType: VehicleType },
) {
  return db.courier.create({
    data: {
      fullName: data.fullName,
      phone: data.phone,
      vehicleType: data.vehicleType,
      isActive: true,
    },
    select: {
      id: true,
      fullName: true,
      phone: true,
      vehicleType: true,
      isActive: true,
    },
  });
}

export function assignOrderIfWaiting(
  db: DbClient,
  orderId: number,
  courierId: number,
  waitingStatuses: readonly WaitingCourierStatus[],
) {
  return db.order.updateMany({
    where: {
      id: orderId,
      courierId: null,
      status: { in: [...waitingStatuses] },
    },
    data: {
      courierId,
      updatedAt: new Date(),
    },
  });
}

export function findOrderStatusById(db: DbClient, orderId: number) {
  return db.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      status: true,
      courierId: true,
      updatedAt: true,
    },
  });
}

export function transitionOrderStatusConditional(
  db: DbClient,
  orderId: number,
  expectedStatus: OrderStatus,
  nextStatus: OrderStatus,
  requireCourier: boolean,
) {
  return db.order.updateMany({
    where: {
      id: orderId,
      status: expectedStatus,
      ...(requireCourier ? { courierId: { not: null } } : {}),
    },
    data: {
      status: nextStatus,
      updatedAt: new Date(),
    },
  });
}

export function deactivateCourierIfActive(db: DbClient, courierId: number) {
  return db.courier.updateMany({
    where: { id: courierId, isActive: true },
    data: { isActive: false },
  });
}

export function findCourierById(db: DbClient, courierId: number) {
  return db.courier.findUnique({
    where: { id: courierId },
    select: {
      id: true,
      fullName: true,
      phone: true,
      vehicleType: true,
      isActive: true,
    },
  });
}

export function findOrdersAwaitingCourier(
  db: DbClient,
  statuses: readonly WaitingCourierStatus[],
  skip: number,
  take: number,
) {
  return db.order.findMany({
    where: {
      courierId: null,
      status: { in: [...statuses] },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    skip,
    take,
    select: {
      id: true,
      status: true,
      totalAmount: true,
      deliveryAddress: true,
      createdAt: true,
      restaurant: {
        select: { id: true, name: true, city: true },
      },
      customer: {
        select: { id: true, fullName: true },
      },
    },
  });
}

export function countOrdersAwaitingCourier(
  db: DbClient,
  statuses: readonly WaitingCourierStatus[],
) {
  return db.order.count({
    where: {
      courierId: null,
      status: { in: [...statuses] },
    },
  });
}

export function findActiveCouriersByVehicle(
  db: DbClient,
  vehicleType: VehicleType,
) {
  return db.courier.findMany({
    where: {
      isActive: true,
      vehicleType,
    },
    orderBy: [{ id: "asc" }],
    select: {
      id: true,
      fullName: true,
      phone: true,
      vehicleType: true,
      isActive: true,
    },
  });
}

export function queryDeliveryAnalytics(db: PrismaClient) {
  return db.$queryRaw<DeliveryAnalyticsRow[]>(Prisma.sql`
    WITH courier_deliveries AS (
      SELECT
        c.id AS courier_id,
        c.full_name AS courier_name,
        c.vehicle_type,
        c.is_active,
        COUNT(o.id)::int AS delivered_orders,
        SUM(EXTRACT(EPOCH FROM (o.updated_at - o.created_at)) / 60.0) AS total_proxy_minutes,
        ROUND(
          AVG(EXTRACT(EPOCH FROM (o.updated_at - o.created_at)) / 60.0)::numeric,
          2
        ) AS avg_proxy_delivery_minutes,
        ROUND(
          MIN(EXTRACT(EPOCH FROM (o.updated_at - o.created_at)) / 60.0)::numeric,
          2
        ) AS min_proxy_delivery_minutes,
        ROUND(
          MAX(EXTRACT(EPOCH FROM (o.updated_at - o.created_at)) / 60.0)::numeric,
          2
        ) AS max_proxy_delivery_minutes,
        SUM(o.total_amount) AS total_delivered_amount
      FROM couriers c
      JOIN orders o ON o.courier_id = c.id
      WHERE o.status = 'delivered'
        AND o.updated_at >= o.created_at
      GROUP BY c.id, c.full_name, c.vehicle_type, c.is_active
    )
    SELECT
      courier_id,
      courier_name,
      vehicle_type,
      is_active,
      delivered_orders,
      avg_proxy_delivery_minutes,
      min_proxy_delivery_minutes,
      max_proxy_delivery_minutes,
      total_delivered_amount,
      ROUND(
        (SUM(total_proxy_minutes) OVER (PARTITION BY vehicle_type)
          / SUM(delivered_orders) OVER (PARTITION BY vehicle_type))::numeric,
        2
      ) AS vehicle_avg_proxy_minutes,
      RANK() OVER (
        PARTITION BY vehicle_type
        ORDER BY delivered_orders DESC, avg_proxy_delivery_minutes ASC, courier_id ASC
      )::int AS vehicle_rank
    FROM courier_deliveries
    ORDER BY delivered_orders DESC, avg_proxy_delivery_minutes ASC, courier_id ASC
  `);
}