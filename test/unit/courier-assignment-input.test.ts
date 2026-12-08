// Owner: Denys Stepanenko (@ezpectus)
// Files: test/unit/courier-assignment-input.test.ts
import { describe, expect, it } from "vitest";
import { parseCourierAssignmentInput } from "../../src/domain/courier-assignment-input";

describe("parseCourierAssignmentInput", () => {
  it("accepts positive integer ids", () => {
    expect(parseCourierAssignmentInput({ orderId: 1, courierId: 2 })).toEqual({
      orderId: 1,
      courierId: 2,
    });
  });

  it("rejects a non-positive order id", () => {
    expect(() =>
      parseCourierAssignmentInput({ orderId: 0, courierId: 2 }),
    ).toThrowError("INVALID_ORDER_ID");
    expect(() =>
      parseCourierAssignmentInput({ courierId: 2 }),
    ).toThrowError("INVALID_ORDER_ID");
  });

  it("rejects a non-positive courier id", () => {
    expect(() =>
      parseCourierAssignmentInput({ orderId: 1, courierId: -1 }),
    ).toThrowError("INVALID_COURIER_ID");
    expect(() =>
      parseCourierAssignmentInput({ orderId: 1, courierId: "x" }),
    ).toThrowError("INVALID_COURIER_ID");
  });

  it("rejects a non-object input", () => {
    expect(() => parseCourierAssignmentInput(null)).toThrowError("INVALID_INPUT");
  });
});
