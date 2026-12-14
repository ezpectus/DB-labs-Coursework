// Owner: Denys Stepanenko (@ezpectus)
// Files: src/repositories/courier-repository.ts
import { Prisma } from "@prisma/client";
import { WAITING_COURIER_STATUSES } from "../domain/delivery-input";

type Transaction = Prisma.TransactionClient;

export function findCourierById(db: Transaction, id: number) {
  return db.courier.findUnique({
    where: { id },
    select: { id: true, isActive: true },
  });
}

export function findOrderAssignment(db: Transaction, id: number) {
  return db.order.findUnique({
    where: { id },
    select: { id: true, courierId: true },
  });
}

export function assignCourierIfUnassigned(
  db: Transaction,
  orderId: number,
  courierId: number,
) {
  return db.order.updateMany({
    where: {
      id: orderId,
      courierId: null,
      status: { in: [...WAITING_COURIER_STATUSES] },
    },
    data: { courierId },
  });
}
