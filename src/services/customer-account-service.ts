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
import { withTransactionRetry } from "./tx-retry";
import { findCustomer } from "../repositories/checkout-repository";
import * as accounts from "../repositories/customer-account-repository";
import { checkoutInTransaction } from "./checkout-service";

export async function registerWithFirstOrder(value: unknown, db: PrismaClient = prisma) {
  const input = parseRegistration(value);
  // helper: Denys Stepanenko (@ezpectus) — інтеграційний race-фікс 11.12.
  // INSERT клієнта винесено з транзакції назовні: це атомарний ГЕЙТ.
  // Унікальність email охороняє сама база (ON CONFLICT), тому в race двох
  // реєстрацій програвший дізнається про поразку за мілісекунди — без
  // відкриття інтерактивної транзакції, яка все одно не встигла б
  // стартувати (серійний старт ~2с, P2028, див. inc-002/003). Переможець
  // іде в checkout-транзакцію один — черги нема.
  // Ціна патерна: якщо checkout падає, клієнт уже в базі — тому нижче
  // компенсація (saga): видаляємо щойно створеного клієнта, але лише
  // якщо в нього немає замовлень — страховка від гонки з чужим потоком.
  const customer = await accounts.insertCustomerIfNew(db, input.customer);
  if (!customer) throw new AppError("EMAIL_ALREADY_EXISTS", 409);
  try {
    const firstOrder = { ...input.firstOrder, customerId: customer.id };
    const order = await withTransactionRetry(() =>
      db.$transaction((tx) => checkoutInTransaction(tx, firstOrder)),
    );
    return { customer, order };
  } catch (error) {
    await db.customer.deleteMany({ where: { id: customer.id, orders: { none: {} } } });
    throw error;
  }
}

export async function changeCustomerPhone(value: unknown, db: PrismaClient = prisma) {
  const input = parsePhoneChange(value);
  // helper: Denys Stepanenko (@ezpectus) — інтеграційний race-фікс 11.12.
  // Одиночний conditional UPDATE атомарний сам по собі (умова в WHERE —
  // перевірка й запис одним недільним кроком), тому tx-обгортка прибрана:
  // вона лише давала програвшому P2028 замість чесної 409. Читання для
  // класифікації помилки транзакції теж не потребує.
  const changed = await accounts.changePhoneIfCurrent(db, input);
  if (changed.count === 1) return { id: input.customerId, phone: input.phone };
  const customer = await findCustomer(db, input.customerId);
  if (!customer || customer.deletedAt) throw new AppError("CUSTOMER_NOT_FOUND", 404);
  throw new AppError("STALE_CUSTOMER_CONTACT", 409);
}

export async function deleteCancelledOrder(value: unknown, db: PrismaClient = prisma) {
  if (!isRecord(value)) throw new AppError("INVALID_INPUT", 400);
  const orderId = positiveInteger(value.orderId, "INVALID_ORDER_ID");
  // helper: Denys Stepanenko (@ezpectus) — інтеграційний race-фікс 11.12.
  // SELECT FOR UPDATE в інтерактивній транзакції замінено на один
  // атомарний CTE-запит (див. репозиторій): програвший у race отримує
  // deleted=0 за мілісекунди й класифікується нижче як ORDER_NOT_FOUND,
  // замість смерті з P2028 на старті транзакції.
  const deleted = await accounts.deleteUnpaidOrderAtomic(db, orderId);
  if (deleted) return { id: orderId, deleted: true };
  const order = await db.order.findUnique({ where: { id: orderId } });
  if (!order) throw new AppError("ORDER_NOT_FOUND", 404);
  if (order.status !== "cancelled") throw new AppError("ORDER_NOT_CANCELLED", 409);
  throw new AppError("ORDER_PAYMENT_PROTECTED", 409);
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
