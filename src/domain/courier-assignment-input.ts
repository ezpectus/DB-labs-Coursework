// Owner: Denys Stepanenko (@ezpectus)
// Files: src/domain/courier-assignment-input.ts
import { AppError } from "./app-error";

export interface CourierAssignmentInput {
  orderId: number;
  courierId: number;
}

function positiveInteger(value: unknown, code: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
    throw new AppError(code, 400);
  }
  return value;
}

export function parseCourierAssignmentInput(value: unknown): CourierAssignmentInput {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new AppError("INVALID_INPUT", 400);
  }
  const input = value as Record<string, unknown>;
  return {
    orderId: positiveInteger(input.orderId, "INVALID_ORDER_ID"),
    courierId: positiveInteger(input.courierId, "INVALID_COURIER_ID"),
  };
}
