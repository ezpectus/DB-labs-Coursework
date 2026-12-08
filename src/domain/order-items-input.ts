// Owner: @sanyalovemoney
// Files: src/domain/order-items-input.ts
import { AppError } from "./app-error";
import type { PaymentMethod } from "./order-input";

export interface ReorderInput {
  customerId: number;
  sourceOrderId: number;
  deliveryAddress?: string;
  paymentMethod?: PaymentMethod;
}

export interface UpdateOrderItemsInput {
  orderId: number;
  expectedUpdatedAt: Date;
  items: Array<{ dishId: number; quantity: number }>;
}

export interface DeleteOrderItemInput {
  orderId: number;
  dishId: number;
  expectedUpdatedAt?: Date;
}

export interface GetOrderItemsInput {
  orderId: number;
}

export interface ListDeliveredOrdersInput {
  customerId: number;
  limit: number;
  offset: number;
}

export interface CustomerRetentionInput {
  from: Date;
  to: Date;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function positiveInteger(value: unknown, code: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
    throw new AppError(code, 400);
  }
  return value;
}

export function parseReorderInput(value: unknown): ReorderInput {
  if (!isRecord(value)) throw new AppError("INVALID_INPUT", 400);

  const customerId = positiveInteger(value.customerId, "INVALID_CUSTOMER_ID");
  const sourceOrderId = positiveInteger(value.sourceOrderId, "INVALID_ORDER_ID");

  let deliveryAddress: string | undefined;
  if (value.deliveryAddress !== undefined) {
    const trimmed =
      typeof value.deliveryAddress === "string"
        ? value.deliveryAddress.trim()
        : "";
    if (trimmed.length === 0 || trimmed.length > 255) {
      throw new AppError("INVALID_DELIVERY_ADDRESS", 400);
    }
    deliveryAddress = trimmed;
  }

  let paymentMethod: PaymentMethod | undefined;
  if (value.paymentMethod !== undefined) {
    if (value.paymentMethod !== "card" && value.paymentMethod !== "cash") {
      throw new AppError("INVALID_PAYMENT_METHOD", 400);
    }
    paymentMethod = value.paymentMethod;
  }

  return {
    customerId,
    sourceOrderId,
    deliveryAddress,
    paymentMethod,
  };
}

export function parseGetOrderItemsInput(value: unknown): GetOrderItemsInput {
  if (!isRecord(value)) throw new AppError("INVALID_INPUT", 400);
  return {
    orderId: positiveInteger(value.orderId, "INVALID_ORDER_ID"),
  };
}

export function parseListDeliveredOrdersInput(
  value: unknown,
): ListDeliveredOrdersInput {
  if (!isRecord(value)) throw new AppError("INVALID_INPUT", 400);

  const customerId = positiveInteger(value.customerId, "INVALID_CUSTOMER_ID");

  let limit = 10;
  if (value.limit !== undefined) {
    limit = positiveInteger(value.limit, "INVALID_LIMIT");
    if (limit > 50) throw new AppError("INVALID_LIMIT", 400);
  }

  let offset = 0;
  if (value.offset !== undefined) {
    if (
      typeof value.offset !== "number" ||
      !Number.isInteger(value.offset) ||
      value.offset < 0
    ) {
      throw new AppError("INVALID_OFFSET", 400);
    }
    offset = value.offset;
  }

  return { customerId, limit, offset };
}

function parseDateValue(value: unknown, code: string): Date {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) throw new AppError(code, 400);
    return value;
  }
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  throw new AppError(code, 400);
}

export function parseCustomerRetentionInput(
  value: unknown = {},
): CustomerRetentionInput {
  if (!isRecord(value)) throw new AppError("INVALID_INPUT", 400);

  const from =
    value.from !== undefined
      ? parseDateValue(value.from, "INVALID_FROM_DATE")
      : new Date("2000-01-01T00:00:00.000Z");
  const to =
    value.to !== undefined
      ? parseDateValue(value.to, "INVALID_TO_DATE")
      : new Date("2100-01-01T00:00:00.000Z");

  if (from >= to) {
    throw new AppError("INVALID_DATE_RANGE", 400);
  }

  return { from, to };
}

export function parseUpdateOrderItemsInput(
  value: unknown,
): UpdateOrderItemsInput {
  if (!isRecord(value)) throw new AppError("INVALID_INPUT", 400);

  const orderId = positiveInteger(value.orderId, "INVALID_ORDER_ID");
  const expectedUpdatedAt = parseDateValue(
    value.expectedUpdatedAt,
    "INVALID_EXPECTED_UPDATED_AT",
  );

  if (!Array.isArray(value.items) || value.items.length === 0) {
    throw new AppError("INVALID_ITEMS", 400);
  }

  const seenDishIds = new Set<number>();
  const items = value.items.map((item) => {
    if (!isRecord(item)) throw new AppError("INVALID_ITEM", 400);
    const dishId = positiveInteger(item.dishId, "INVALID_DISH_ID");
    const quantity = positiveInteger(item.quantity, "INVALID_QUANTITY");
    if (seenDishIds.has(dishId)) throw new AppError("DUPLICATE_DISH", 400);
    seenDishIds.add(dishId);
    return { dishId, quantity };
  });

  return {
    orderId,
    expectedUpdatedAt,
    items,
  };
}

export function parseDeleteOrderItemInput(
  value: unknown,
): DeleteOrderItemInput {
  if (!isRecord(value)) throw new AppError("INVALID_INPUT", 400);

  const orderId = positiveInteger(value.orderId, "INVALID_ORDER_ID");
  const dishId = positiveInteger(value.dishId, "INVALID_DISH_ID");

  let expectedUpdatedAt: Date | undefined;
  if (value.expectedUpdatedAt !== undefined) {
    expectedUpdatedAt = parseDateValue(
      value.expectedUpdatedAt,
      "INVALID_EXPECTED_UPDATED_AT",
    );
  }

  return {
    orderId,
    dishId,
    expectedUpdatedAt,
  };
}
