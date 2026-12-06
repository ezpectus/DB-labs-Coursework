// Owner: @sanyalovemoney
// Files: test/unit/order-items-input.test.ts
import { describe, expect, it } from "vitest";
import { parseReorderInput } from "../../src/domain/order-items-input";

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
