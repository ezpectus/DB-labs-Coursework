// Owner: Denys Stepanenko (@ezpectus)
// Files: test/unit/customer-input.test.ts
import { describe, expect, it } from "vitest";
import { parseDeleteCustomerInput } from "../../src/domain/customer-input";

describe("parseDeleteCustomerInput", () => {
  it("accepts a positive integer customerId", () => {
    expect(parseDeleteCustomerInput({ customerId: 3 })).toEqual({ customerId: 3 });
  });

  it("rejects a missing or non-object input", () => {
    expect(() => parseDeleteCustomerInput(null)).toThrowError("INVALID_INPUT");
    expect(() => parseDeleteCustomerInput(5)).toThrowError("INVALID_INPUT");
  });

  it("rejects a non-positive or non-integer customer id", () => {
    expect(() => parseDeleteCustomerInput({ customerId: 0 })).toThrowError(
      "INVALID_CUSTOMER_ID",
    );
    expect(() => parseDeleteCustomerInput({ customerId: -2 })).toThrowError(
      "INVALID_CUSTOMER_ID",
    );
    expect(() => parseDeleteCustomerInput({ customerId: 1.5 })).toThrowError(
      "INVALID_CUSTOMER_ID",
    );
    expect(() => parseDeleteCustomerInput({ customerId: "3" })).toThrowError(
      "INVALID_CUSTOMER_ID",
    );
    expect(() => parseDeleteCustomerInput({})).toThrowError(
      "INVALID_CUSTOMER_ID",
    );
  });
});
