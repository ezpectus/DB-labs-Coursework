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
