// Owner: Kyrylo (@kirgafan)
// Files: src/services/customer-account-service.ts
import type { PrismaClient } from "@prisma/client";
import { AppError } from "../domain/app-error";
import {
  parsePhoneChange,
  parseRegistration,
  parseRegistrationDay,
  parseRestaurantHistory,
} from "../domain/customer-account-input";
import { isRecord, positiveInteger } from "../domain/order-input";
import { prisma } from "../repositories/db";
import { findCustomer } from "../repositories/checkout-repository";
import * as accounts from "../repositories/customer-account-repository";
import { lockOrderForUpdate } from "../repositories/order-items-repository";
import { checkoutInTransaction } from "./checkout-service";

export async function registerWithFirstOrder(value: unknown, db: PrismaClient = prisma) {
  const input = parseRegistration(value);
  return db.$transaction(async (tx) => {
    const customer = await accounts.insertCustomerIfNew(tx, input.customer);
    if (!customer) throw new AppError("EMAIL_ALREADY_EXISTS", 409);
    const firstOrder = { ...input.firstOrder, customerId: customer.id };
    const order = await checkoutInTransaction(tx, firstOrder);
    return { customer, order };
  });
}

export async function changeCustomerPhone(value: unknown, db: PrismaClient = prisma) {
  const input = parsePhoneChange(value);
  return db.$transaction(async (tx) => {
    const changed = await accounts.changePhoneIfCurrent(tx, input);
    if (changed.count === 1) return { id: input.customerId, phone: input.phone };
    const customer = await findCustomer(tx, input.customerId);
    if (!customer || customer.deletedAt) throw new AppError("CUSTOMER_NOT_FOUND", 404);
    throw new AppError("STALE_CUSTOMER_CONTACT", 409);
  });
}

export async function deleteCancelledOrder(value: unknown, db: PrismaClient = prisma) {
  if (!isRecord(value)) throw new AppError("INVALID_INPUT", 400);
  const orderId = positiveInteger(value.orderId, "INVALID_ORDER_ID");
  return db.$transaction(async (tx) => {
    const [order] = await lockOrderForUpdate(tx, orderId);
    if (!order) throw new AppError("ORDER_NOT_FOUND", 404);
    if (order.status !== "cancelled") throw new AppError("ORDER_NOT_CANCELLED", 409);
    const deleted = await accounts.deleteUnpaidOrder(tx, orderId);
    if (!deleted) throw new AppError("ORDER_PAYMENT_PROTECTED", 409);
    return { id: orderId, deleted: true };
  });
}

export async function listActiveCustomers(date: unknown, db: PrismaClient = prisma) {
  const { start, end } = parseRegistrationDay(date);
  return accounts.findActiveCustomers(db, start, end);
}

export async function getRestaurantHistory(value: unknown, db: PrismaClient = prisma) {
  const input = parseRestaurantHistory(value);
  return accounts.findRestaurantHistory(db, input);
}

export async function getCustomerLifetimeValue(db: PrismaClient = prisma) {
  return accounts.queryCustomerLifetimeValue(db);
}
