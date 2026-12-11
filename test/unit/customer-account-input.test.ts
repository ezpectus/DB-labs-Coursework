// Owner: Kyrylo (@kirgafan)
// Files: test/unit/customer-account-input.test.ts
import { describe, expect, it } from "vitest";
import {
  parsePhoneChange,
  parseRegistration,
  parseRegistrationDay,
  parseRestaurantHistory,
} from "../../src/domain/customer-account-input";

const customer = { fullName: "  Ірина Лис  ", email: "  Ira@Example.Test  " };
const firstOrder = {
  restaurantId: 5, deliveryAddress: "  Садова, 8  ", paymentMethod: "card",
  items: [{ dishId: 1, quantity: 2 }],
};

describe("M4 customer inputs", () => {
  it("normalizes customer details and validates the first order", () => {
    const input = parseRegistration({ customer, firstOrder });
    expect(input.customer).toEqual({ fullName: "Ірина Лис", email: "ira@example.test", phone: null });
    expect(input.firstOrder.deliveryAddress).toBe("Садова, 8");
    expect(() => parseRegistration({ customer, firstOrder: { ...firstOrder, items: [] } }))
      .toThrow("INVALID_ITEMS");
  });

  it.each([
    [{ fullName: " " }, "INVALID_FULL_NAME"],
    [{ fullName: "a".repeat(121) }, "INVALID_FULL_NAME"],
    [{ email: "no-address" }, "INVALID_EMAIL"],
    [{ email: "a".repeat(250) + "@x.test" }, "INVALID_EMAIL"],
    [{ phone: " " }, "INVALID_PHONE"],
    [{ phone: "1".repeat(41) }, "INVALID_PHONE"],
  ])("rejects invalid customer registration data %o", (fields, code) => {
    expect(() => parseRegistration({ customer: { ...customer, ...fields }, firstOrder }))
      .toThrow(code);
  });

  it("rejects missing phone fields and accepts an explicit null", () => {
    expect(parsePhoneChange({ customerId: 1, expectedPhone: " 123 ", phone: null }))
      .toEqual({ customerId: 1, expectedPhone: " 123 ", phone: null });
    expect(() => parsePhoneChange({ customerId: 1, phone: "123" })).toThrow("INVALID_PHONE");
    expect(() => parsePhoneChange({ customerId: 1, expectedPhone: null })).toThrow("INVALID_PHONE");
    expect(() => parsePhoneChange({ customerId: 1, expectedPhone: "123", phone: " 123 " }))
      .toThrow("UNCHANGED_PHONE");
  });

  it("reads calendar days in UTC, including leap days", () => {
    expect(parseRegistrationDay("2024-02-29")).toEqual({
      start: new Date("2024-02-29T00:00:00Z"),
      end: new Date("2024-03-01T00:00:00Z"),
    });
    for (const invalid of ["2026-02-29", "2026-13-01", "2026-1-01", undefined]) {
      expect(() => parseRegistrationDay(invalid)).toThrow("INVALID_DATE");
    }
  });

  it("checks both history filters and the pagination limits", () => {
    const ids = { customerId: 1, restaurantId: 2 };
    expect(parseRestaurantHistory(ids)).toEqual({ ...ids, page: 1, limit: 20 });
    expect(() => parseRestaurantHistory({ ...ids, restaurantId: 0 })).toThrow("INVALID_RESTAURANT_ID");
    expect(() => parseRestaurantHistory({ ...ids, page: 0 })).toThrow("INVALID_PAGE");
    expect(() => parseRestaurantHistory({ ...ids, page: 2 ** 32 })).toThrow("INVALID_PAGE");
    expect(() => parseRestaurantHistory({ ...ids, page: 100_000_000, limit: 50 })).toThrow("INVALID_PAGE");
    expect(() => parseRestaurantHistory({ ...ids, limit: 51 })).toThrow("INVALID_LIMIT");
  });
});
