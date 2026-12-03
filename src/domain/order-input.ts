// Owner: Denys Stepanenko (@ezpectus)
// Files: src/domain/order-input.ts
import { AppError } from "./app-error";

export type PaymentMethod = "card" | "cash";

export interface CheckoutInput {
  customerId: number;
  restaurantId: number;
  deliveryAddress: string;
  paymentMethod: PaymentMethod;
  items: Array<{ dishId: number; quantity: number }>;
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

export function parseCheckoutInput(value: unknown): CheckoutInput {
  if (!isRecord(value)) throw new AppError("INVALID_INPUT", 400);

  const customerId = positiveInteger(value.customerId, "INVALID_CUSTOMER_ID");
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
    customerId,
    restaurantId,
    deliveryAddress,
    paymentMethod: value.paymentMethod,
    items,
  };
}
