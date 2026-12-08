// Owner: Andrey Konkus (@konkusandrey-gif)
// Files: src/domain/payment-input.ts
import { AppError } from "./app-error";

export const PAYMENT_METHODS = ["card", "cash"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_STATUSES = [
  "pending",
  "paid",
  "failed",
  "refunded",
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export interface BatchSettleCodInput {
  orderIds: number[];
}

export interface PaymentIdInput {
  paymentId: number;
}

export interface DeletePendingPaymentInput {
  paymentId: number;
  olderThanMinutes?: number;
}

export interface ListPaymentsInput {
  method?: PaymentMethod;
  status?: PaymentStatus;
  page: number;
  limit: number;
}

export interface ListOrdersWithPaymentInput {
  from?: Date;
  to?: Date;
  paymentStatus?: PaymentStatus | "unpaid";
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

function parsePagination(record: Record<string, unknown>): {
  page: number;
  limit: number;
} {
  const page =
    record.page === undefined
      ? 1
      : positiveInteger(record.page, "INVALID_PAGE");
  const limit =
    record.limit === undefined
      ? 20
      : positiveInteger(record.limit, "INVALID_LIMIT");

  if (limit > 50) {
    throw new AppError("INVALID_LIMIT", 400);
  }

  return { page, limit };
}

function parseDate(value: unknown, code: string): Date {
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

export function parseBatchSettleCodInput(value: unknown): BatchSettleCodInput {
  if (!isRecord(value)) throw new AppError("INVALID_INPUT", 400);
  if (!Array.isArray(value.orderIds) || value.orderIds.length === 0) {
    throw new AppError("INVALID_ORDER_IDS", 400);
  }

  const seen = new Set<number>();
  const orderIds = value.orderIds.map((rawId) => {
    const id = positiveInteger(rawId, "INVALID_ORDER_ID");
    if (seen.has(id)) {
      throw new AppError("DUPLICATE_ORDER_ID", 400);
    }
    seen.add(id);
    return id;
  });

  return { orderIds };
}

export function parsePaymentIdInput(value: unknown): PaymentIdInput {
  if (!isRecord(value)) throw new AppError("INVALID_INPUT", 400);
  const paymentId = positiveInteger(value.paymentId, "INVALID_PAYMENT_ID");
  return { paymentId };
}

export function parseDeletePendingPaymentInput(
  value: unknown,
): DeletePendingPaymentInput {
  if (!isRecord(value)) throw new AppError("INVALID_INPUT", 400);
  const paymentId = positiveInteger(value.paymentId, "INVALID_PAYMENT_ID");

  let olderThanMinutes: number | undefined;
  if (value.olderThanMinutes !== undefined) {
    olderThanMinutes = positiveInteger(
      value.olderThanMinutes,
      "INVALID_OLDER_THAN_MINUTES",
    );
  }

  return { paymentId, olderThanMinutes };
}

export function parseListPaymentsInput(value: unknown): ListPaymentsInput {
  if (!isRecord(value)) throw new AppError("INVALID_INPUT", 400);

  let method: PaymentMethod | undefined;
  if (value.method !== undefined) {
    if (
      typeof value.method !== "string" ||
      !(PAYMENT_METHODS as readonly string[]).includes(value.method)
    ) {
      throw new AppError("INVALID_PAYMENT_METHOD", 400);
    }
    method = value.method as PaymentMethod;
  }

  let status: PaymentStatus | undefined;
  if (value.status !== undefined) {
    if (
      typeof value.status !== "string" ||
      !(PAYMENT_STATUSES as readonly string[]).includes(value.status)
    ) {
      throw new AppError("INVALID_PAYMENT_STATUS", 400);
    }
    status = value.status as PaymentStatus;
  }

  const { page, limit } = parsePagination(value);
  return { method, status, page, limit };
}

export function parseListOrdersWithPaymentInput(
  value: unknown,
): ListOrdersWithPaymentInput {
  if (!isRecord(value)) throw new AppError("INVALID_INPUT", 400);

  const from =
    value.from !== undefined ? parseDate(value.from, "INVALID_FROM_DATE") : undefined;
  const to =
    value.to !== undefined ? parseDate(value.to, "INVALID_TO_DATE") : undefined;

  if (from && to && from.getTime() > to.getTime()) {
    throw new AppError("INVALID_DATE_RANGE", 400);
  }

  let paymentStatus: PaymentStatus | "unpaid" | undefined;
  if (value.paymentStatus !== undefined) {
    const allowed: readonly string[] = [...PAYMENT_STATUSES, "unpaid"];
    if (
      typeof value.paymentStatus !== "string" ||
      !allowed.includes(value.paymentStatus)
    ) {
      throw new AppError("INVALID_PAYMENT_STATUS", 400);
    }
    paymentStatus = value.paymentStatus as PaymentStatus | "unpaid";
  }

  const { page, limit } = parsePagination(value);
  return { from, to, paymentStatus, page, limit };
}
