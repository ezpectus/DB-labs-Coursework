// Owner: Denys Stepanenko (@ezpectus)
// Files: test/unit/order-input.test.ts
import { describe, expect, it } from "vitest";
import { parseCheckoutInput } from "../../src/domain/order-input";

describe("parseCheckoutInput", () => {
  it("accepts a valid multi-item checkout", () => {
    const parsed = parseCheckoutInput({
      customerId: 1,
      restaurantId: 2,
      deliveryAddress: "12 Main Street",
      paymentMethod: "card",
      items: [
        { dishId: 3, quantity: 2 },
        { dishId: 4, quantity: 1 },
      ],
    });

    expect(parsed.items).toHaveLength(2);
    expect(parsed.paymentMethod).toBe("card");
  });

  it("rejects duplicate dishes before database writes", () => {
    expect(() =>
      parseCheckoutInput({
        customerId: 1,
        restaurantId: 2,
        deliveryAddress: "12 Main Street",
        paymentMethod: "cash",
        items: [
          { dishId: 3, quantity: 1 },
          { dishId: 3, quantity: 2 },
        ],
      }),
    ).toThrowError("DUPLICATE_DISH");
  });

  it("rejects non-positive quantities", () => {
    expect(() =>
      parseCheckoutInput({
        customerId: 1,
        restaurantId: 2,
        deliveryAddress: "12 Main Street",
        paymentMethod: "cash",
        items: [{ dishId: 3, quantity: 0 }],
      }),
    ).toThrowError("INVALID_QUANTITY");
  });
});
