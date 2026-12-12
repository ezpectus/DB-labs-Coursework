// Owner: Oleksii Taraiev (@Jutsu78)
// Files: src/domain/delivery-input.ts
import { AppError } from "./app-error";

export const ORDER_STATUSES = [
  "created",
  "preparing",
  "ready_for_pickup",
  "in_delivery",
  "delivered",
  "cancelled",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const WAITING_COURIER_STATUSES = [
  "created",
  "preparing",
  "ready_for_pickup",
] as const;

export type WaitingCourierStatus = (typeof WAITING_COURIER_STATUSES)[number];

export const VEHICLE_TYPES = ["foot", "bike", "scooter", "car"] as const;

export type VehicleType = (typeof VEHICLE_TYPES)[number];

export const ALLOWED_STATUS_TRANSITIONS: Record<
  OrderStatus,
  readonly OrderStatus[]
> = {
  created: ["preparing", "cancelled"],
  preparing: ["ready_for_pickup", "cancelled"],
  ready_for_pickup: ["in_delivery", "cancelled"],
  in_delivery: ["delivered"],
  delivered: [],
  cancelled: [],
};

const MAX_INT32 = 2147483647;
const MAX_BATCH_SIZE = 100;
const MAX_PAGE_LIMIT = 50;

export interface BatchCourierItemInput {
  fullName: string;
  phone: string;
  vehicleType: VehicleType;
  orderId?: number;
}

export interface BatchOnboardCouriersInput {
  couriers: BatchCourierItemInput[];
}

export interface OrderStatusTransitionInput {
  orderId: number;
  expectedStatus: OrderStatus;
  nextStatus: OrderStatus;
}

export interface DeactivateCourierInput {
  courierId: number;
}

export interface OrdersAwaitingCourierInput {
  status?: WaitingCourierStatus;
  page: number;
  limit: number;
}

export interface ActiveCouriersByVehicleInput {
  vehicleType: VehicleType;
}

function asObject(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new AppError("INVALID_INPUT", 400);
  }
  return value as Record<string, unknown>;
}

function positiveInt32(value: unknown, code: string): number {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value <= 0 ||
    value > MAX_INT32
  ) {
    throw new AppError(code, 400);
  }
  return value;
}

function nonEmptyString(
  value: unknown,
  maxLength: number,
  code: string,
): string {
  if (typeof value !== "string") {
    throw new AppError(code, 400);
  }
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > maxLength) {
    throw new AppError(code, 400);
  }
  return trimmed;
}

function parseVehicleType(value: unknown): VehicleType {
  if (
    typeof value !== "string" ||
    !(VEHICLE_TYPES as readonly string[]).includes(value)
  ) {
    throw new AppError("INVALID_VEHICLE_TYPE", 400);
  }
  return value as VehicleType;
}

function parseOrderStatus(value: unknown, code: string): OrderStatus {
  if (
    typeof value !== "string" ||
    !(ORDER_STATUSES as readonly string[]).includes(value)
  ) {
    throw new AppError(code, 400);
  }
  return value as OrderStatus;
}

export function canTransitionOrderStatus(
  from: OrderStatus,
  to: OrderStatus,
): boolean {
  return ALLOWED_STATUS_TRANSITIONS[from].includes(to);
}

export function parseBatchOnboardCouriersInput(
  value: unknown,
): BatchOnboardCouriersInput {
  const input = asObject(value);
  if (
    !Array.isArray(input.couriers) ||
    input.couriers.length === 0 ||
    input.couriers.length > MAX_BATCH_SIZE
  ) {
    throw new AppError("INVALID_COURIERS_BATCH", 400);
  }

  const seenPhones = new Set<string>();
  const seenOrderIds = new Set<number>();
  const couriers: BatchCourierItemInput[] = [];

  for (const rawItem of input.couriers) {
    const item = asObject(rawItem);
    const fullName = nonEmptyString(item.fullName, 120, "INVALID_FULL_NAME");
    const phone = nonEmptyString(item.phone, 20, "INVALID_PHONE");
    const vehicleType = parseVehicleType(item.vehicleType);

    if (seenPhones.has(phone)) {
      throw new AppError("DUPLICATE_COURIER_PHONE", 400);
    }
    seenPhones.add(phone);

    let orderId: number | undefined;
    if (item.orderId !== undefined) {
      orderId = positiveInt32(item.orderId, "INVALID_ORDER_ID");
      if (seenOrderIds.has(orderId)) {
        throw new AppError("DUPLICATE_ORDER_ID", 400);
      }
      seenOrderIds.add(orderId);
    }

    couriers.push({
      fullName,
      phone,
      vehicleType,
      ...(orderId === undefined ? {} : { orderId }),
    });
  }

  return { couriers };
}

export function parseOrderStatusTransitionInput(
  value: unknown,
): OrderStatusTransitionInput {
  const input = asObject(value);
  return {
    orderId: positiveInt32(input.orderId, "INVALID_ORDER_ID"),
    expectedStatus: parseOrderStatus(
      input.expectedStatus,
      "INVALID_EXPECTED_STATUS",
    ),
    nextStatus: parseOrderStatus(input.nextStatus, "INVALID_NEXT_STATUS"),
  };
}

export function parseDeactivateCourierInput(
  value: unknown,
): DeactivateCourierInput {
  const input = asObject(value);
  return {
    courierId: positiveInt32(input.courierId, "INVALID_COURIER_ID"),
  };
}

export function parseOrdersAwaitingCourierInput(
  value: unknown,
): OrdersAwaitingCourierInput {
  const input = asObject(value);
  let status: WaitingCourierStatus | undefined;

  if (input.status !== undefined) {
    if (
      typeof input.status !== "string" ||
      !(WAITING_COURIER_STATUSES as readonly string[]).includes(input.status)
    ) {
      throw new AppError("INVALID_WAITING_STATUS", 400);
    }
    status = input.status as WaitingCourierStatus;
  }

  const page =
    input.page === undefined
      ? 1
      : positiveInt32(input.page, "INVALID_PAGE");
  const limit =
    input.limit === undefined
      ? 20
      : positiveInt32(input.limit, "INVALID_LIMIT");

  if (limit > MAX_PAGE_LIMIT) {
    throw new AppError("INVALID_LIMIT", 400);
  }

  return {
    ...(status === undefined ? {} : { status }),
    page,
    limit,
  };
}

export function parseActiveCouriersByVehicleInput(
  value: unknown,
): ActiveCouriersByVehicleInput {
  const input = asObject(value);
  return {
    vehicleType: parseVehicleType(input.vehicleType),
  };
}