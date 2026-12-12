// Owner: Oleksii Taraiev (@Jutsu78)
// Files: test/unit/delivery-input.test.ts
import { describe, expect, it } from "vitest";
import {
  canTransitionOrderStatus,
  parseActiveCouriersByVehicleInput,
  parseBatchOnboardCouriersInput,
  parseDeactivateCourierInput,
  parseOrderStatusTransitionInput,
  parseOrdersAwaitingCourierInput,
} from "../../src/domain/delivery-input";

describe("M3 delivery input validation", () => {
  it("parses valid courier batch with optional dispatch orderId", () => {
    const parsed = parseBatchOnboardCouriersInput({
      couriers: [
        { fullName: "  Ivan Petrenko ", phone: " +380991112233 ", vehicleType: "bike", orderId: 5 },
        { fullName: "Olena Koval", phone: "+380991112244", vehicleType: "car" },
      ],
    });

    expect(parsed.couriers).toEqual([
      { fullName: "Ivan Petrenko", phone: "+380991112233", vehicleType: "bike", orderId: 5 },
      { fullName: "Olena Koval", phone: "+380991112244", vehicleType: "car" },
    ]);
  });

  it("rejects empty batch, duplicate phones, duplicate orderIds, and invalid vehicles", () => {
    expect(() => parseBatchOnboardCouriersInput({ couriers: [] })).toThrow(
      "INVALID_COURIERS_BATCH",
    );
    expect(() =>
      parseBatchOnboardCouriersInput({
        couriers: [
          { fullName: "A", phone: "+380501", vehicleType: "bike" },
          { fullName: "B", phone: "+380501", vehicleType: "car" },
        ],
      }),
    ).toThrow("DUPLICATE_COURIER_PHONE");
    expect(() =>
      parseBatchOnboardCouriersInput({
        couriers: [
          { fullName: "A", phone: "+380501", vehicleType: "bike", orderId: 10 },
          { fullName: "B", phone: "+380502", vehicleType: "car", orderId: 10 },
        ],
      }),
    ).toThrow("DUPLICATE_ORDER_ID");
    expect(() =>
      parseBatchOnboardCouriersInput({
        couriers: [{ fullName: "A", phone: "+380501", vehicleType: "helicopter" }],
      }),
    ).toThrow("INVALID_VEHICLE_TYPE");
  });

  it("validates order status transition input and canonical state machine paths", () => {
    expect(
      parseOrderStatusTransitionInput({
        orderId: 1,
        expectedStatus: "created",
        nextStatus: "confirmed",
      }),
    ).toEqual({
      orderId: 1,
      expectedStatus: "created",
      nextStatus: "confirmed",
    });

    expect(() =>
      parseOrderStatusTransitionInput({
        orderId: 0,
        expectedStatus: "created",
        nextStatus: "confirmed",
      }),
    ).toThrow("INVALID_ORDER_ID");

    expect(() =>
      parseOrderStatusTransitionInput({
        orderId: 1,
        expectedStatus: "unknown",
        nextStatus: "confirmed",
      }),
    ).toThrow("INVALID_EXPECTED_STATUS");

    expect(canTransitionOrderStatus("created", "confirmed")).toBe(true);
    expect(canTransitionOrderStatus("created", "cancelled")).toBe(true);
    expect(canTransitionOrderStatus("confirmed", "delivering")).toBe(true);
    expect(canTransitionOrderStatus("confirmed", "cancelled")).toBe(true);
    expect(canTransitionOrderStatus("delivering", "delivered")).toBe(true);

    expect(canTransitionOrderStatus("created", "delivering")).toBe(false);
    expect(canTransitionOrderStatus("created", "delivered")).toBe(false);
    expect(canTransitionOrderStatus("delivering", "cancelled")).toBe(false);
    expect(canTransitionOrderStatus("delivered", "cancelled")).toBe(false);
    expect(canTransitionOrderStatus("delivered", "confirmed")).toBe(false);
    expect(canTransitionOrderStatus("cancelled", "confirmed")).toBe(false);
  });

  it("validates deactivate courier, awaiting orders, and active vehicle filters", () => {
    expect(parseDeactivateCourierInput({ courierId: 7 })).toEqual({ courierId: 7 });
    expect(() => parseDeactivateCourierInput({ courierId: -1 })).toThrow("INVALID_COURIER_ID");

    expect(parseOrdersAwaitingCourierInput({})).toEqual({ page: 1, limit: 20 });
    expect(
      parseOrdersAwaitingCourierInput({ status: "confirmed", page: 2, limit: 10 }),
    ).toEqual({ status: "confirmed", page: 2, limit: 10 });
    expect(() =>
      parseOrdersAwaitingCourierInput({ status: "delivering" }),
    ).toThrow("INVALID_WAITING_STATUS");
    expect(() => parseOrdersAwaitingCourierInput({ limit: 51 })).toThrow("INVALID_LIMIT");

    expect(parseActiveCouriersByVehicleInput({ vehicleType: "scooter" })).toEqual({
      vehicleType: "scooter",
    });
    expect(() =>
      parseActiveCouriersByVehicleInput({ vehicleType: "train" }),
    ).toThrow("INVALID_VEHICLE_TYPE");
  });
});