// Owner: Denys Stepanenko (@ezpectus)
// Files: src/services/customer-service.ts
import type { PrismaClient } from "@prisma/client";
import { AppError } from "../domain/app-error";
import { parseDeleteCustomerInput } from "../domain/customer-input";
import { prisma } from "../repositories/db";
import * as customerRepository from "../repositories/customer-repository";

export async function deleteCustomer(
  value: unknown,
  db: PrismaClient = prisma,
) {
  const input = parseDeleteCustomerInput(value);

  const deleted = await customerRepository.softDeleteCustomer(db, input.customerId);
  if (deleted.count === 1) {
    return { id: input.customerId, deleted: true };
  }

  const customer = await customerRepository.findCustomerById(db, input.customerId);
  if (!customer) {
    throw new AppError("CUSTOMER_NOT_FOUND", 404);
  }
  throw new AppError("CUSTOMER_ALREADY_DELETED", 409);
}
