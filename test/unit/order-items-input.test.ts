// Owner: @sanyalovemoney
// Files: test/unit/order-items-input.test.ts
import { describe, expect, it } from "vitest";
import {
  parseCustomerRetentionInput,
  parseDeleteOrderItemInput,
  parseGetOrderItemsInput,
  parseListDeliveredOrdersInput,
  parseReorderInput,
  parseUpdateOrderItemsInput,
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

describe("parseUpdateOrderItemsInput", () => {
  it("accepts valid update items input with expectedUpdatedAt", () => {
    const parsed = parseUpdateOrderItemsInput({
      orderId: 5,
      expectedUpdatedAt: "2026-12-06T12:00:00.000Z",
      items: [
        { dishId: 1, quantity: 2 },
        { dishId: 2, quantity: 1 },
      ],
    });

    expect(parsed.orderId).toBe(5);
    expect(parsed.expectedUpdatedAt.toISOString()).toBe(
      "2026-12-06T12:00:00.000Z",
    );
    expect(parsed.items).toHaveLength(2);
  });

  it("rejects invalid expectedUpdatedAt, empty items, or duplicate dishId", () => {
    expect(() =>
      parseUpdateOrderItemsInput({
        orderId: 5,
        expectedUpdatedAt: "not-a-date",
        items: [{ dishId: 1, quantity: 1 }],
      }),
    ).toThrowError("INVALID_EXPECTED_UPDATED_AT");

    expect(() =>
      parseUpdateOrderItemsInput({
        orderId: 5,
        expectedUpdatedAt: "2026-12-06T12:00:00.000Z",
        items: [],
      }),
    ).toThrowError("INVALID_ITEMS");

    expect(() =>
      parseUpdateOrderItemsInput({
        orderId: 5,
        expectedUpdatedAt: "2026-12-06T12:00:00.000Z",
        items: [
          { dishId: 1, quantity: 1 },
          { dishId: 1, quantity: 2 },
        ],
      }),
    ).toThrowError("DUPLICATE_DISH");
  });
});

describe("parseDeleteOrderItemInput", () => {
  it("accepts valid delete item input", () => {
    const parsed = parseDeleteOrderItemInput({
      orderId: 5,
      dishId: 2,
    });

    expect(parsed).toEqual({
      orderId: 5,
      dishId: 2,
      expectedUpdatedAt: undefined,
    });
  });

  it("rejects invalid orderId or dishId", () => {
    expect(() =>
      parseDeleteOrderItemInput({ orderId: 0, dishId: 2 }),
    ).toThrowError("INVALID_ORDER_ID");
    expect(() =>
      parseDeleteOrderItemInput({ orderId: 5, dishId: -1 }),
    ).toThrowError("INVALID_DISH_ID");
  });
});
