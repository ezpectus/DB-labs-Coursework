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

  const courier = await courierRepository.findCourierById(db, input.courierId);
  if (!courier || !courier.isActive) {
    throw new AppError("COURIER_NOT_FOUND", 404);
  }

  const assigned = await courierRepository.assignCourierIfUnassigned(
    db,
    input.orderId,
    input.courierId,
  );
  if (assigned.count === 1) {
    return { orderId: input.orderId, courierId: input.courierId, assigned: true };
  }

  const order = await courierRepository.findOrderAssignment(db, input.orderId);
  if (!order) {
    throw new AppError("ORDER_NOT_FOUND", 404);
  }
  if (order.courierId !== null) {
    throw new AppError("ORDER_ALREADY_ASSIGNED", 409);
  }
  throw new AppError("ORDER_NOT_DISPATCHABLE", 409);
}
