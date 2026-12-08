// Owner: Denys Stepanenko (@ezpectus)
// Files: src/domain/customer-input.ts
import { AppError } from "./app-error";

export interface DeleteCustomerInput {
  customerId: number;
}

export function parseDeleteCustomerInput(value: unknown): DeleteCustomerInput {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new AppError("INVALID_INPUT", 400);
  }
  const { customerId } = value as Record<string, unknown>;
  if (
    typeof customerId !== "number" ||
    !Number.isInteger(customerId) ||
    customerId <= 0
  ) {
    throw new AppError("INVALID_CUSTOMER_ID", 400);
  }
  return { customerId };
}
