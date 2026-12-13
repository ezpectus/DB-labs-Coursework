// Owner: Kyrylo (@kirgafan)
// Files: test/integration/customers-m4.test.ts
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app";
import { prisma as db } from "../../src/repositories/db";
import {
  changeCustomerPhone,
  deleteCancelledOrder,
  getCustomerLifetimeValue,
  getRestaurantHistory,
  listActiveCustomers,
  registerWithFirstOrder,
} from "../../src/services/customer-account-service";

vi.mock("../../src/repositories/db", async () => {
  const { PrismaClient } = await import("@prisma/client");
  const url = process.env.TEST_DATABASE_URL;
  return { prisma: url ? new PrismaClient({ datasourceUrl: url }) : undefined };
});

const testUrl = process.env.TEST_DATABASE_URL;
if (testUrl && !new URL(testUrl).pathname.endsWith("_test")) {
  throw new Error("TEST_DATABASE_URL must target a database ending in _test");
}

describe.skipIf(!testUrl)("M4 customer operations", () => {
  let restaurantId: number;
  let soupId: number;
  let breadId: number;

  beforeEach(async () => {
    await db.payment.deleteMany();
    await db.orderItem.deleteMany();
    await db.order.deleteMany();
    await db.customer.deleteMany();
    await db.dish.deleteMany();
    await db.restaurant.deleteMany();
    const restaurant = await db.restaurant.create({ data: { name: "Вишня", city: "Київ" } });
    restaurantId = restaurant.id;
    const soup = await db.dish.create({ data: { restaurantId, name: "Борщ", price: "80.25", stockCount: 6 } });
    const bread = await db.dish.create({ data: { restaurantId, name: "Пампушка", price: "12.50", stockCount: 4 } });
    soupId = soup.id;
    breadId = bread.id;
  });

  afterAll(async () => { await db.$disconnect(); });

  function registration(email = "iryna@example.test", paymentMethod = "card") {
    return {
      customer: { fullName: "Ірина Лис", email },
      firstOrder: {
        restaurantId, deliveryAddress: "Садова, 8", paymentMethod,
        items: [{ dishId: soupId, quantity: 2 }, { dishId: breadId, quantity: 1 }],
      },
    };
  }

  async function stock() {
    const dishes = await db.dish.findMany({ where: { restaurantId }, orderBy: { id: "asc" } });
    return dishes.map((dish) => dish.stockCount);
  }

  // helper-note (inc-010): скасування йде через реальний сервіс, а не сирим
  // записом — повернення стоку тепер живе в самому переході у cancelled,
  // і тести мусять проходити той самий шлях, що й прод.
  async function cancel(id: number) {
    const { transitionOrderStatus } = await import("../../src/services/delivery-service");
    await transitionOrderStatus({ orderId: id, expectedStatus: "created", nextStatus: "cancelled" }, db);
  }

  function addCustomer(fullName: string, email: string) {
    return db.customer.create({ data: { fullName, email } });
  }

  function expectOneWinner(results: PromiseSettledResult<unknown>[], errorCode: string) {
    const winners = results.filter((result) => result.status === "fulfilled");
    const failure = results.find((result) => result.status === "rejected");
    expect(winners).toHaveLength(1);
    expect(failure).toMatchObject({ reason: { code: errorCode } });
    return winners[0].value;
  }

  it("creates a customer and a two-item order at checkout prices with a pending card payment", async () => {
    const { customer, order } = await registerWithFirstOrder(registration(), db);
    expect(order.customerId).toBe(customer.id);
    expect(order.items.map((item) => [item.quantity, item.unitPrice.toFixed(2)]))
      .toEqual([[2, "80.25"], [1, "12.50"]]);
    expect(order.totalAmount.toFixed(2)).toBe("173.00");
    expect(order.payment?.status).toBe("pending");
    expect(order.payment?.amount.toFixed(2)).toBe("173.00");
    expect(await stock()).toEqual([4, 3]);
  });

  it("rolls back the new customer, order, card payment and stock deductions when there are too few portions", async () => {
    const input = registration();
    input.firstOrder.items[1].quantity = 5;
    await expect(registerWithFirstOrder(input, db)).rejects.toMatchObject({ code: "INSUFFICIENT_STOCK" });
    expect(await db.customer.count()).toBe(0);
    expect(await db.order.count()).toBe(0);
    expect(await db.orderItem.count()).toBe(0);
    expect(await db.payment.count()).toBe(0);
    expect(await stock()).toEqual([6, 4]);
    await expect(registerWithFirstOrder(registration(), db)).resolves.toHaveProperty("order.id");
  });

  it("keeps a soft-deleted customer's mixed-case email reserved", async () => {
    await db.customer.create({
      data: { fullName: "Ірина Лис", email: "Iryna@Example.Test", deletedAt: new Date() },
    });
    await expect(registerWithFirstOrder(registration(), db)).rejects.toMatchObject({ code: "EMAIL_ALREADY_EXISTS" });
    expect(await db.customer.count()).toBe(1);
    expect(await db.order.count()).toBe(0);
    expect(await stock()).toEqual([6, 4]);
  });

  it("matches _ and % literally in email addresses", async () => {
    await addCustomer("Ірина", "Ira12@Example.Test");
    for (const email of ["ira_2@example.test", "ira%2@example.test"]) {
      const { customer } = await registerWithFirstOrder(registration(email), db);
      expect(customer.email).toBe(email);
    }
  });

  it("only one of two attempts to register with the same email succeeds", async () => {
    const results = await Promise.allSettled([
      registerWithFirstOrder(registration(), db),
      registerWithFirstOrder(registration("IRYNA@example.test"), db),
    ]);
    expectOneWinner(results, "EMAIL_ALREADY_EXISTS");
    expect(await db.customer.count()).toBe(1);
    expect(await db.order.count()).toBe(1);
    expect(await db.orderItem.count()).toBe(2);
    expect(await db.payment.count()).toBe(1);
    expect(await stock()).toEqual([4, 3]);
  });

  it("only one of two changes based on the same old phone number succeeds", async () => {
    const customer = await addCustomer("Ірина Лис", "iryna@example.test");
    const change = { customerId: customer.id, expectedPhone: null };
    const results = await Promise.allSettled([
      changeCustomerPhone({ ...change, phone: "+380501112233" }, db),
      changeCustomerPhone({ ...change, phone: "+380671112233" }, db),
    ]);
    const saved = await db.customer.findUniqueOrThrow({ where: { id: customer.id } });
    const winner = expectOneWinner(results, "STALE_CUSTOMER_CONTACT");
    expect(winner).toEqual({ id: customer.id, phone: saved.phone });
    expect(await changeCustomerPhone({ customerId: customer.id, expectedPhone: saved.phone, phone: null }, db))
      .toEqual({ id: customer.id, phone: null });
  });

  it("rejects phone changes for a deleted or missing customer", async () => {
    const customer = await addCustomer("Ірина Лис", "iryna@example.test");
    await db.customer.update({ where: { id: customer.id }, data: { deletedAt: new Date() } });
    for (const customerId of [customer.id, customer.id + 1]) {
      await expect(changeCustomerPhone({ customerId, expectedPhone: null, phone: "123" }, db))
        .rejects.toMatchObject({ code: "CUSTOMER_NOT_FOUND" });
    }
  });

  it("requires the previous phone value to match exactly as stored", async () => {
    const oldPhone = " +380 50 111 22 33 ";
    const customer = await db.customer.create({
      data: { fullName: "Ірина Лис", email: "old@example.test", phone: oldPhone },
    });
    const updated = await changeCustomerPhone({ customerId: customer.id, expectedPhone: oldPhone, phone: null }, db);
    expect(updated).toEqual({ id: customer.id, phone: null });
  });

  it.each(["pending", "failed", "unpaid"])("deletes a cancelled order with %s payment status and restores stock once", async (status) => {
    const { order } = await registerWithFirstOrder(registration(undefined, status === "unpaid" ? "cash" : "card"), db);
    await cancel(order.id);
    if (status === "failed") await db.payment.update({ where: { orderId: order.id }, data: { status } });
    const remove = () => deleteCancelledOrder({ orderId: order.id }, db);
    const results = await Promise.allSettled([remove(), remove()]);
    expectOneWinner(results, "ORDER_NOT_FOUND");
    expect(await stock()).toEqual([6, 4]);
    expect(await db.order.count()).toBe(0);
    expect(await db.orderItem.count()).toBe(0);
    expect(await db.payment.count()).toBe(0);
    expect(await db.customer.count()).toBe(1);
  });

  it.each(["paid", "refunded"])("keeps the order when its payment status is %s", async (status) => {
    const { order } = await registerWithFirstOrder(registration(), db);
    await cancel(order.id);
    await db.payment.update({ where: { orderId: order.id }, data: { status } });
    await expect(deleteCancelledOrder({ orderId: order.id }, db)).rejects.toMatchObject({ code: "ORDER_PAYMENT_PROTECTED" });
    expect(await db.order.count()).toBe(1);
    expect(await db.orderItem.count()).toBe(2);
    expect(await db.payment.findUnique({ where: { orderId: order.id } })).toMatchObject({ status });
    // inc-010: сток повернуло саме скасування, видалення його не чіпає
    expect(await stock()).toEqual([6, 4]);
  });

  it("keeps an open order and rolls back a failed stock return on cancellation", async () => {
    const { order } = await registerWithFirstOrder(registration(), db);
    await expect(deleteCancelledOrder({ orderId: order.id }, db)).rejects.toMatchObject({ code: "ORDER_NOT_CANCELLED" });
    // inc-010: повернення стоку живе у скасуванні — отже і overflow-захист
    // перевіряється там. Сток на INT4-максимумі + повернення кількості =
    // переповнення колонки, транзакція скасування відкочується цілком:
    // статус лишається created, жоден інкремент не застосовано.
    await db.dish.update({ where: { id: breadId }, data: { stockCount: 2_147_483_647 } });
    await expect(cancel(order.id)).rejects.toThrow();
    const orderAfter = await db.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(orderAfter.status).toBe("created");
    expect(await db.orderItem.count()).toBe(2);
    expect(await db.payment.count()).toBe(1);
    expect(await stock()).toEqual([4, 2_147_483_647]);
  });

  it("keeps a captured payment or deletes the order before the payment is captured", async () => {
    const { order } = await registerWithFirstOrder(registration(), db);
    await cancel(order.id);
    const [capture, deletion] = await Promise.allSettled([
      db.payment.updateMany({ where: { orderId: order.id, status: "pending" }, data: { status: "paid" } }),
      deleteCancelledOrder({ orderId: order.id }, db),
    ]);
    if (capture.status === "rejected") throw capture.reason;
    if (capture.value.count === 1) {
      expect(deletion).toMatchObject({ status: "rejected", reason: { code: "ORDER_PAYMENT_PROTECTED" } });
      expect(await db.payment.findUniqueOrThrow({ where: { orderId: order.id } })).toMatchObject({ status: "paid" });
      // inc-010: сток повернено скасуванням у будь-якій гілці гонки
      expect(await stock()).toEqual([6, 4]);
    } else {
      expect(deletion).toMatchObject({ status: "fulfilled" });
      expect(await db.order.count()).toBe(0);
      expect(await db.payment.count()).toBe(0);
      expect(await stock()).toEqual([6, 4]);
    }
  });

  it("returns active customers registered on the specified UTC day", async () => {
    const midnight = new Date("2026-03-01T00:00:00Z");
    await db.customer.createMany({ data: [
      { fullName: "Леся", email: "before@example.test", createdAt: new Date("2026-02-28T23:59:59.999Z") },
      { fullName: "Олена", email: "start@example.test", createdAt: midnight },
      { fullName: "Ірина", email: "end@example.test", createdAt: new Date("2026-03-01T23:59:59.999Z") },
      { fullName: "Петро", email: "after@example.test", createdAt: new Date("2026-03-02T00:00:00Z") },
      { fullName: "Іван", email: "deleted@example.test", createdAt: midnight, deletedAt: new Date() },
    ] });
    const customers = await listActiveCustomers("2026-03-01", db);
    expect(customers.map((customer) => customer.email)).toEqual(["start@example.test", "end@example.test"]);
  });

  it("pages through one customer's orders at one restaurant, including unpaid cash orders", async () => {
    const { customer, order: first } = await registerWithFirstOrder(registration(), db);
    const sameTime = new Date("2026-03-01T12:00:00Z");
    await db.order.update({ where: { id: first.id }, data: { createdAt: sameTime } });
    const purchase = {
      customerId: customer.id, restaurantId, createdAt: sameTime,
      deliveryAddress: "Садова, 8", totalAmount: "10.35", paymentMethod: "cash",
    };
    const second = await db.order.create({ data: purchase });
    const other = await db.restaurant.create({ data: { name: "Груша", city: "Київ" } });
    await db.order.create({ data: { ...purchase, restaurantId: other.id } });
    await registerWithFirstOrder(registration("another@example.test"), db);
    const filter = { customerId: customer.id, restaurantId, limit: 1 };
    expect(await getRestaurantHistory(filter, db)).toEqual({
      page: 1, limit: 1, total: 2,
      orders: [{
        id: second.id, createdAt: sameTime, status: second.status, totalAmount: second.totalAmount,
        paymentMethod: "cash", paymentStatus: "unpaid",
      }],
    });
    expect(await getRestaurantHistory({ ...filter, page: 2 }, db)).toMatchObject({
      page: 2, total: 2, orders: [{ id: first.id, paymentStatus: "pending", paymentMethod: "card" }],
    });
    expect(await getRestaurantHistory({ ...filter, page: 3 }, db)).toMatchObject({ total: 2, orders: [] });
  });

  it("totals delivered orders, includes customers without a delivery and checks the VIP threshold", async () => {
    const vip = await addCustomer("Олена", "olena@example.test");
    const regular = await addCustomer("Іван", "ivan@example.test");
    const cancelled = await addCustomer("Леся", "lesia@example.test");
    const newCustomer = await addCustomer("Петро", "petro@example.test");
    const order = { restaurantId, deliveryAddress: "Садова, 8", paymentMethod: "cash", status: "delivered" };
    const refunded = await db.order.create({ data: { ...order, customerId: vip.id, totalAmount: "123.45" } });
    await db.order.createMany({ data: [
      { ...order, customerId: vip.id, totalAmount: "376.55" },
      { ...order, customerId: regular.id, totalAmount: "499.99" },
      { ...order, customerId: regular.id, totalAmount: "1000", status: "created" },
      { ...order, customerId: cancelled.id, totalAmount: "800", status: "cancelled" },
    ] });
    await db.customer.update({ where: { id: vip.id }, data: { deletedAt: new Date() } });
    await db.payment.create({ data: {
      orderId: refunded.id, status: "refunded", amount: refunded.totalAmount, method: "cash",
    } });
    const rows = await getCustomerLifetimeValue(db);
    expect(rows.map((r) => [r.customerId, r.deliveredOrders, r.ltv.toFixed(2), r.tier])).toEqual([
      [vip.id, 2, "500.00", "vip"],
      [regular.id, 1, "499.99", "regular"],
      [cancelled.id, 0, "0.00", "new"],
      [newCustomer.id, 0, "0.00", "new"],
    ]);
  });

  it("makes all six M4 operations available over HTTP and describes them in OpenAPI", async () => {
    const server = createApp().listen(0, "127.0.0.1");
    try {
      await once(server, "listening");
      const { port } = server.address() as AddressInfo;
      const base = `http://127.0.0.1:${port}`;
      async function api(path: string, method = "GET", body?: unknown) {
        const response = await fetch(`${base}/api${path}`, {
          method,
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        });
        return { status: response.status, data: await response.json() };
      }
      const specResponse = await fetch(`${base}/openapi.json`);
      const spec = await specResponse.json();
      for (const [path, method] of [
        ["/customers/first-order", "post"], ["/customers/{customerId}/contact", "patch"],
        ["/orders/{orderId}", "delete"], ["/customers/active", "get"],
        ["/customers/{customerId}/restaurants/{restaurantId}/orders", "get"], ["/analytics/customer-ltv", "get"],
      ]) {
        expect(spec.paths[path][method]).toHaveProperty("responses");
      }
      const created = await api("/customers/first-order", "POST", registration());
      expect(created.status).toBe(201);
      const { customer, order } = created.data;
      const duplicate = await api("/customers/first-order", "POST", registration());
      expect(duplicate).toEqual({ status: 409, data: { error: "EMAIL_ALREADY_EXISTS" } });
      const contact = { expectedPhone: null, phone: "123" };
      const path = `/customers/${customer.id}/contact`;
      const updated = await api(path, "PATCH", contact);
      expect(updated).toEqual({ status: 200, data: { id: customer.id, phone: "123" } });
      const stale = await api(path, "PATCH", contact);
      expect(stale).toEqual({ status: 409, data: { error: "STALE_CUSTOMER_CONTACT" } });
      const active = await api(`/customers/active?date=${customer.createdAt.slice(0, 10)}`);
      expect(active.data).toMatchObject([{ id: customer.id, phone: "123" }]);
      const badDate = await api("/customers/active?date=2026-02-30");
      expect(badDate).toEqual({ status: 400, data: { error: "INVALID_DATE" } });
      const historyPath = `/customers/${customer.id}/restaurants/${restaurantId}/orders`;
      const history = await api(`${historyPath}?page=1&limit=1`);
      expect(history.data).toMatchObject({ total: 1, orders: [{ id: order.id, paymentStatus: "pending" }] });
      const badPage = await api(`${historyPath}?limit=51`);
      expect(badPage).toEqual({ status: 400, data: { error: "INVALID_LIMIT" } });
      const ltv = await api("/analytics/customer-ltv");
      expect(ltv.data).toMatchObject([
        { customerId: customer.id, deliveredOrders: 0, ltv: "0", tier: "new" },
      ]);
      const openOrder = await api(`/orders/${order.id}`, "DELETE");
      expect(openOrder).toEqual({ status: 409, data: { error: "ORDER_NOT_CANCELLED" } });
      await cancel(order.id);
      const removed = await api(`/orders/${order.id}`, "DELETE");
      expect(removed).toEqual({ status: 200, data: { id: order.id, deleted: true } });
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });
});
