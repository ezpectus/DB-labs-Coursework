// Owner: Denys Stepanenko (@ezpectus)
// Files: test/unit/order-history-input.test.ts
import { describe, expect, it } from "vitest";
import { parseOrderHistoryInput } from "../../src/domain/order-history-input";

describe("parseOrderHistoryInput", () => {
  it("accepts a valid input and applies pagination defaults", () => {
    const parsed = parseOrderHistoryInput({ customerId: 7 });

    expect(parsed.customerId).toBe(7);
    expect(parsed.page).toBe(1);
    expect(parsed.limit).toBe(20);
  });

  it("accepts explicit page and limit within bounds", () => {
    const parsed = parseOrderHistoryInput({ customerId: 7, page: 3, limit: 50 });

    expect(parsed.page).toBe(3);
    expect(parsed.limit).toBe(50);
  });

  it("rejects a non-positive customer id", () => {
    expect(() => parseOrderHistoryInput({ customerId: 0 })).toThrowError(
      "INVALID_CUSTOMER_ID",
    );
  });

  it("rejects a non-positive or non-integer page", () => {
    expect(() =>
      parseOrderHistoryInput({ customerId: 7, page: 0 }),
    ).toThrowError("INVALID_PAGE");
    expect(() =>
      parseOrderHistoryInput({ customerId: 7, page: 1.5 }),
    ).toThrowError("INVALID_PAGE");
  });

  it("rejects a limit outside 1-50", () => {
    expect(() =>
      parseOrderHistoryInput({ customerId: 7, limit: 0 }),
    ).toThrowError("INVALID_LIMIT");
    expect(() =>
      parseOrderHistoryInput({ customerId: 7, limit: 51 }),
    ).toThrowError("INVALID_LIMIT");
  });
});
