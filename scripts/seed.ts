// Owner: Denys Stepanenko (@ezpectus)
// Files: scripts/seed.ts
import { existsSync } from "node:fs";
import { PrismaClient } from "@prisma/client";

if (existsSync(".env")) {
  process.loadEnvFile();
}

const prisma = new PrismaClient();

async function main() {
  await prisma.payment.deleteMany();
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.dish.deleteMany();
  await prisma.dishCategory.deleteMany();
  await prisma.customer.deleteMany();
  await prisma.restaurant.deleteMany();
  await prisma.courier.deleteMany();

  const pizza = await prisma.dishCategory.create({ data: { name: "Pizza" } });
  const sushi = await prisma.dishCategory.create({ data: { name: "Sushi" } });
  const drinks = await prisma.dishCategory.create({ data: { name: "Drinks" } });
  const desserts = await prisma.dishCategory.create({ data: { name: "Desserts" } });

  const amici = await prisma.restaurant.create({
    data: { name: "Amici Pizza", city: "Kyiv", cuisineType: "italian" },
  });
  const sushiya = await prisma.restaurant.create({
    data: { name: "Sushiya", city: "Kyiv", cuisineType: "japanese" },
  });

  const margherita = await prisma.dish.create({
    data: { restaurantId: amici.id, categoryId: pizza.id, name: "Margherita", price: "165.00", stockCount: 30 },
  });
  const quattro = await prisma.dish.create({
    data: { restaurantId: amici.id, categoryId: pizza.id, name: "Quattro Formaggi", price: "215.00", stockCount: 25 },
  });
  const tiramisu = await prisma.dish.create({
    data: { restaurantId: amici.id, categoryId: desserts.id, name: "Tiramisu", price: "95.00", stockCount: 15 },
  });
  const philadelphia = await prisma.dish.create({
    data: { restaurantId: sushiya.id, categoryId: sushi.id, name: "Philadelphia Roll", price: "240.00", stockCount: 40 },
  });
  const california = await prisma.dish.create({
    data: { restaurantId: sushiya.id, categoryId: sushi.id, name: "California Roll", price: "210.00", stockCount: 35 },
  });
  const cola = await prisma.dish.create({
    data: { restaurantId: amici.id, categoryId: drinks.id, name: "Cola 0.5", price: "35.00", stockCount: 100 },
  });

  const customers = await Promise.all(
    [
      { fullName: "Oleksandr Shevchenko", email: "oleksandr@example.com", phone: "+380501111111" },
      { fullName: "Maria Kovalenko", email: "maria@example.com", phone: "+380502222222" },
      { fullName: "Ivan Bondar", email: "ivan@example.com", phone: "+380503333333" },
    ].map((data) => prisma.customer.create({ data })),
  );

  await Promise.all(
    [
      { fullName: "Dmytro Rider", phone: "+380671111111", vehicleType: "bike" },
      { fullName: "Serhiy Fast", phone: "+380672222222", vehicleType: "scooter" },
      { fullName: "Andriy Car", phone: "+380673333333", vehicleType: "car" },
    ].map((data) => prisma.courier.create({ data })),
  );

  const ordersData = [
    { customer: customers[0], restaurant: amici, items: [{ dish: margherita, qty: 2 }, { dish: cola, qty: 2 }], status: "delivered", month: 0, day: 12 },
    { customer: customers[1], restaurant: amici, items: [{ dish: quattro, qty: 1 }, { dish: tiramisu, qty: 1 }], status: "delivered", month: 0, day: 25 },
    { customer: customers[2], restaurant: sushiya, items: [{ dish: philadelphia, qty: 1 }], status: "delivered", month: 1, day: 3 },
    { customer: customers[0], restaurant: sushiya, items: [{ dish: california, qty: 2 }], status: "delivered", month: 1, day: 14 },
    { customer: customers[1], restaurant: amici, items: [{ dish: margherita, qty: 1 }], status: "created", month: 2, day: 2 },
  ];

  for (const data of ordersData) {
    const total = data.items.reduce(
      (sum, item) => sum + Number(item.dish.price) * item.qty,
      0,
    );
    const createdAt = new Date(Date.UTC(2026, data.month, data.day, 12));
    const order = await prisma.order.create({
      data: {
        customerId: data.customer.id,
        restaurantId: data.restaurant.id,
        paymentMethod: "cash",
        totalAmount: total.toFixed(2),
        deliveryAddress: "Kyiv, Khreshchatyk 1",
        status: data.status,
        createdAt,
      },
    });
    for (const item of data.items) {
      await prisma.orderItem.create({
        data: {
          orderId: order.id,
          dishId: item.dish.id,
          quantity: item.qty,
          unitPrice: item.dish.price,
        },
      });
    }
  }

  const counts = {
    restaurants: await prisma.restaurant.count(),
    dishes: await prisma.dish.count(),
    categories: await prisma.dishCategory.count(),
    customers: await prisma.customer.count(),
    couriers: await prisma.courier.count(),
    orders: await prisma.order.count(),
    orderItems: await prisma.orderItem.count(),
  };
  console.log("seed complete:", counts);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
