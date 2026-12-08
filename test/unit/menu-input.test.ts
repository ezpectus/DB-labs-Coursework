// Owner: Denys Stepanenko (@ezpectus)
// Files: test/unit/menu-input.test.ts
import { describe, expect, it } from "vitest";
import { parseMenuInput } from "../../src/domain/menu-input";

describe("parseMenuInput", () => {
  it("accepts a restaurant id alone", () => {
    expect(parseMenuInput({ restaurantId: 5 })).toEqual({ restaurantId: 5 });
  });

  it("accepts an optional category filter", () => {
    expect(parseMenuInput({ restaurantId: 5, categoryId: 2 })).toEqual({
      restaurantId: 5,
      categoryId: 2,
    });
  });

  it("rejects a non-positive restaurant id", () => {
    expect(() => parseMenuInput({ restaurantId: 0 })).toThrowError(
      "INVALID_RESTAURANT_ID",
    );
    expect(() => parseMenuInput({})).toThrowError("INVALID_RESTAURANT_ID");
  });

  it("rejects a non-positive category id when present", () => {
    expect(() =>
      parseMenuInput({ restaurantId: 5, categoryId: 0 }),
    ).toThrowError("INVALID_CATEGORY_ID");
    expect(() =>
      parseMenuInput({ restaurantId: 5, categoryId: "x" }),
    ).toThrowError("INVALID_CATEGORY_ID");
  });

  it("rejects a non-object input", () => {
    expect(() => parseMenuInput(null)).toThrowError("INVALID_INPUT");
  });
});
