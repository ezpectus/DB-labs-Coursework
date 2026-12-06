// Owner: Denys Stepanenko (@ezpectus)
// Files: src/services/courier-service.ts
import type { PrismaClient } from "@prisma/client";
import { AppError } from "../domain/app-error";
import { parseCourierAssignmentInput } from "../domain/courier-assignment-input";
import { prisma } from "../repositories/db";
import * as courierRepository from "../repositories/courier-repository";

export async function assignCourier(
  value: unknown,
  db: PrismaClient = prisma,
) {
  const input = parseCourierAssignmentInput(value);

  return db.$transaction(async (tx) => {
    const courier = await courierRepository.findCourierById(
      tx,
      input.courierId,
    );
    if (!courier || !courier.isActive) {
      throw new AppError("COURIER_NOT_FOUND", 404);
    }

    const assigned = await courierRepository.assignCourierIfUnassigned(
      tx,
      input.orderId,
      input.courierId,
    );
    if (assigned.count === 1) {
      return { orderId: input.orderId, courierId: input.courierId, assigned: true };
    }

    const order = await courierRepository.findOrderAssignment(
      tx,
      input.orderId,
    );
    if (!order) {
      throw new AppError("ORDER_NOT_FOUND", 404);
    }
    throw new AppError("ORDER_ALREADY_ASSIGNED", 409);
  });
}
