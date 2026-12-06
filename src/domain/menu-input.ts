// Owner: Denys Stepanenko (@ezpectus)
// Files: src/domain/menu-input.ts
import { AppError } from "./app-error";

export interface MenuInput {
  restaurantId: number;
  categoryId?: number;
}

function positiveInteger(value: unknown, code: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
    throw new AppError(code, 400);
  }
  return value;
}

export function parseMenuInput(value: unknown): MenuInput {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new AppError("INVALID_INPUT", 400);
  }
  const input = value as Record<string, unknown>;
  const restaurantId = positiveInteger(input.restaurantId, "INVALID_RESTAURANT_ID");

  if (input.categoryId === undefined) {
    return { restaurantId };
  }
  return {
    restaurantId,
    categoryId: positiveInteger(input.categoryId, "INVALID_CATEGORY_ID"),
  };
}
