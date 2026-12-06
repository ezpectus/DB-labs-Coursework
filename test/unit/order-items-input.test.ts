// Owner: @sanyalovemoney
// Files: test/unit/order-items-input.test.ts
import { describe, expect, it } from "vitest";
import {
  parseCustomerRetentionInput,
  parseGetOrderItemsInput,
  parseListDeliveredOrdersInput,
  parseReorderInput,
} from "../../src/domain/order-items-input";

describe("parseReorderInput", () => {
  it("accepts minimal reorder input", () => {
    const parsed = parseReorderInput({
      customerId: 1,
      sourceOrderId: 10,
    });

    expect(parsed).toEqual({
      customerId: 1,
      sourceOrderId: 10,
      deliveryAddress: undefined,
      paymentMethod: undefined,
    });
  });

  it("accepts optional deliveryAddress and paymentMethod overrides", () => {
    const parsed = parseReorderInput({
      customerId: 1,
      sourceOrderId: 10,
      deliveryAddress: "  45 Oak Ave  ",
      paymentMethod: "cash",
    });

    expect(parsed.deliveryAddress).toBe("45 Oak Ave");
    expect(parsed.paymentMethod).toBe("cash");
  });

  it("rejects invalid customerId or sourceOrderId", () => {
    expect(() =>
      parseReorderInput({ customerId: 0, sourceOrderId: 10 }),
    ).toThrowError("INVALID_CUSTOMER_ID");
    expect(() =>
      parseReorderInput({ customerId: 1, sourceOrderId: -2 }),
    ).toThrowError("INVALID_ORDER_ID");
  });

  it("rejects empty deliveryAddress or unsupported paymentMethod", () => {
    expect(() =>
      parseReorderInput({
        customerId: 1,
        sourceOrderId: 10,
        deliveryAddress: "   ",
      }),
    ).toThrowError("INVALID_DELIVERY_ADDRESS");

    expect(() =>
      parseReorderInput({
        customerId: 1,
        sourceOrderId: 10,
        paymentMethod: "crypto",
      }),
    ).toThrowError("INVALID_PAYMENT_METHOD");
  });
});

describe("parseGetOrderItemsInput & parseListDeliveredOrdersInput", () => {
  it("parses orderId and defaults limit/offset for delivered orders", () => {
    expect(parseGetOrderItemsInput({ orderId: 7 })).toEqual({ orderId: 7 });
    expect(parseListDeliveredOrdersInput({ customerId: 3 })).toEqual({
      customerId: 3,
      limit: 10,
      offset: 0,
    });
  });

  it("rejects out-of-range limit or negative offset", () => {
    expect(() =>
      parseListDeliveredOrdersInput({ customerId: 3, limit: 51 }),
    ).toThrowError("INVALID_LIMIT");
    expect(() =>
      parseListDeliveredOrdersInput({ customerId: 3, offset: -1 }),
    ).toThrowError("INVALID_OFFSET");
  });
});

describe("parseCustomerRetentionInput", () => {
  it("defaults to wide UTC range when omitted", () => {
    const parsed = parseCustomerRetentionInput();
    expect(parsed.from.toISOString()).toBe("2000-01-01T00:00:00.000Z");
    expect(parsed.to.toISOString()).toBe("2100-01-01T00:00:00.000Z");
  });

  it("rejects inverted date range", () => {
    expect(() =>
      parseCustomerRetentionInput({
        from: "2026-12-01T00:00:00Z",
        to: "2026-11-01T00:00:00Z",
      }),
    ).toThrowError("INVALID_DATE_RANGE");
  });
});
