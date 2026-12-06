// Owner: Andrey Konkus (@konkusandrey-gif)
// Files: test/unit/payment-input.test.ts
import { describe, expect, it } from "vitest";
import { AppError } from "../../src/domain/app-error";
import {
  parseBatchSettleCodInput,
  parseDeletePendingPaymentInput,
  parseListOrdersWithPaymentInput,
  parseListPaymentsInput,
  parsePaymentIdInput,
} from "../../src/domain/payment-input";

describe("payment input validation", () => {
  it("parses valid batch COD orderIds", () => {
    expect(parseBatchSettleCodInput({ orderIds: [1, 2, 5] })).toEqual({
      orderIds: [1, 2, 5],
    });
  });

  it("rejects empty or duplicate orderIds in batch COD", () => {
    expect(() => parseBatchSettleCodInput({ orderIds: [] })).toThrow(AppError);
    expect(() => parseBatchSettleCodInput({ orderIds: [3, 3] })).toThrow(
      "DUPLICATE_ORDER_ID",
    );
  });

  it("validates paymentId and optional olderThanMinutes", () => {
    expect(parsePaymentIdInput({ paymentId: 10 })).toEqual({ paymentId: 10 });
    expect(() => parsePaymentIdInput({ paymentId: -1 })).toThrow(
      "INVALID_PAYMENT_ID",
    );

    expect(
      parseDeletePendingPaymentInput({ paymentId: 10, olderThanMinutes: 30 }),
    ).toEqual({ paymentId: 10, olderThanMinutes: 30 });
  });

  it("validates payment list filters and pagination bounds", () => {
    expect(parseListPaymentsInput({ method: "card", status: "paid" })).toEqual({
      method: "card",
      status: "paid",
      page: 1,
      limit: 20,
    });

    expect(() => parseListPaymentsInput({ limit: 51 })).toThrow(
      "INVALID_LIMIT",
    );
    expect(() => parseListPaymentsInput({ status: "unknown" })).toThrow(
      "INVALID_PAYMENT_STATUS",
    );
  });

  it("validates orders date range and paymentStatus filter", () => {
    const res = parseListOrdersWithPaymentInput({
      from: "2026-12-01T00:00:00Z",
      to: "2026-12-10T00:00:00Z",
      paymentStatus: "unpaid",
    });
    expect(res.paymentStatus).toBe("unpaid");
    expect(res.from).toBeInstanceOf(Date);

    expect(() =>
      parseListOrdersWithPaymentInput({
        from: "2026-12-10T00:00:00Z",
        to: "2026-12-01T00:00:00Z",
      }),
    ).toThrow("INVALID_DATE_RANGE");
  });
});
