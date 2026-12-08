// Owner: Kyrylo (@kirgafan)
// Files: src/domain/customer-account-input.ts
import { AppError } from "./app-error";
import { isRecord, MAX_INT32, parseCheckoutDetails, positiveInteger } from "./order-input";
import { parseOrderHistoryInput } from "./order-history-input";

function trimmedText(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.trim();
}

function phoneNumber(value: unknown): string | null {
  if (value === null) return null;
  const phone = trimmedText(value);
  if (phone.length === 0 || phone.length > 40) {
    throw new AppError("INVALID_PHONE", 400);
  }
  return phone;
}

export function parseRegistration(value: unknown) {
  if (!isRecord(value) || !isRecord(value.customer)) {
    throw new AppError("INVALID_INPUT", 400);
  }
  const fullName = trimmedText(value.customer.fullName);
  if (fullName.length === 0 || fullName.length > 120) {
    throw new AppError("INVALID_FULL_NAME", 400);
  }
  const email = trimmedText(value.customer.email).toLowerCase();
  if (email.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new AppError("INVALID_EMAIL", 400);
  }
  const phone = phoneNumber(value.customer.phone ?? null);
  const firstOrder = parseCheckoutDetails(value.firstOrder);
  return { customer: { fullName, email, phone }, firstOrder };
}

export function parsePhoneChange(value: unknown) {
  if (!isRecord(value)) throw new AppError("INVALID_INPUT", 400);
  const customerId = positiveInteger(value.customerId, "INVALID_CUSTOMER_ID");
  const { expectedPhone } = value;
  if (expectedPhone !== null && (typeof expectedPhone !== "string" || expectedPhone.length > 40)) {
    throw new AppError("INVALID_PHONE", 400);
  }
  const phone = phoneNumber(value.phone);
  if (phone === expectedPhone) throw new AppError("UNCHANGED_PHONE", 400);
  return { customerId, expectedPhone, phone };
}

export function parseRegistrationDay(value: unknown) {
  if (typeof value !== "string" || value.length !== 10) {
    throw new AppError("INVALID_DATE", 400);
  }
  const midnight = value + "T00:00:00.000Z";
  const start = new Date(midnight);
  if (start.toJSON() !== midnight || start.getUTCFullYear() < 1) {
    throw new AppError("INVALID_DATE", 400);
  }
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 1);
  return { start, end };
}

export function parseRestaurantHistory(value: unknown) {
  if (!isRecord(value)) throw new AppError("INVALID_INPUT", 400);
  const restaurantId = positiveInteger(value.restaurantId, "INVALID_RESTAURANT_ID");
  const history = parseOrderHistoryInput(value);
  if ((history.page - 1) * history.limit > MAX_INT32) throw new AppError("INVALID_PAGE", 400);
  return { ...history, restaurantId };
}
