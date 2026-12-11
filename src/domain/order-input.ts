// Owner: Denys Stepanenko (@ezpectus)
// Files: src/domain/order-input.ts
import { AppError } from "./app-error";

export type PaymentMethod = "card" | "cash";

export interface CheckoutDetails {
  restaurantId: number;
  deliveryAddress: string;
  paymentMethod: PaymentMethod;
  items: Array<{ dishId: number; quantity: number }>;
}

export interface CheckoutInput extends CheckoutDetails {
  customerId: number;
}

export const MAX_INT32 = 2_147_483_647;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function positiveInteger(value: unknown, code: string): number {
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

export function parseCheckoutDetails(value: unknown): CheckoutDetails {
  if (!isRecord(value)) throw new AppError("INVALID_INPUT", 400);

  const restaurantId = positiveInteger(
    value.restaurantId,
    "INVALID_RESTAURANT_ID",
  );
  const deliveryAddress =
    typeof value.deliveryAddress === "string" ? value.deliveryAddress.trim() : "";
  if (deliveryAddress.length === 0 || deliveryAddress.length > 255) {
    throw new AppError("INVALID_DELIVERY_ADDRESS", 400);
  }

  if (value.paymentMethod !== "card" && value.paymentMethod !== "cash") {
    throw new AppError("INVALID_PAYMENT_METHOD", 400);
  }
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
    restaurantId,
    deliveryAddress,
    paymentMethod: value.paymentMethod,
    items,
  };
}

export function parseCheckoutInput(value: unknown): CheckoutInput {
  if (!isRecord(value)) throw new AppError("INVALID_INPUT", 400);
  const customerId = positiveInteger(value.customerId, "INVALID_CUSTOMER_ID");
  return { customerId, ...parseCheckoutDetails(value) };
}
