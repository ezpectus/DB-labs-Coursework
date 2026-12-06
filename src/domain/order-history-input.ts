// Owner: Denys Stepanenko (@ezpectus)
// Files: src/domain/order-history-input.ts
import { AppError } from "./app-error";

export const ORDER_HISTORY_MAX_LIMIT = 50;

export interface OrderHistoryInput {
  customerId: number;
  page: number;
  limit: number;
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

export function parseOrderHistoryInput(value: unknown): OrderHistoryInput {
  if (!isRecord(value)) throw new AppError("INVALID_INPUT", 400);

  const customerId = positiveInteger(value.customerId, "INVALID_CUSTOMER_ID");

  const page =
    value.page === undefined
      ? 1
      : positiveInteger(value.page, "INVALID_PAGE");

  if (value.limit === undefined) {
    return { customerId, page, limit: 20 };
  }
  const limit = positiveInteger(value.limit, "INVALID_LIMIT");
  if (limit > ORDER_HISTORY_MAX_LIMIT) throw new AppError("INVALID_LIMIT", 400);

  return { customerId, page, limit };
}
