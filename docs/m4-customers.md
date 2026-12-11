# M4. Клієнти й замовлення

Kyrylo ([@kirgafan](https://github.com/kirgafan))

`POST /api/customers/first-order` створює клієнта та його перше замовлення через M1. Обидві дії виконуються в одній транзакції. Якщо пошта вже є в базі або в запасі бракує якоїсь із замовлених страв, база скасовує операцію. [Контракт checkout M1](m1-checkout.md)

У Swagger вкажи ID ресторану та двох страв з його меню.

```json
{
  "customer": { "fullName": "Ірина Лис", "email": "iryna@example.test" },
  "firstOrder": {
    "restaurantId": 1,
    "deliveryAddress": "Садова, 8",
    "paymentMethod": "card",
    "items": [
      { "dishId": 1, "quantity": 2 },
      { "dishId": 2, "quantity": 1 }
    ]
  }
}
```

`PATCH /api/customers/{customerId}/contact` змінює телефон, якщо збережений номер збігається з `expectedPhone`. Щоб додати перший номер, передай `{"expectedPhone": null, "phone": "+380501112233"}`. Якщо дві вкладки одночасно змінюють один і той самий номер, одна отримає `409 STALE_CUSTOMER_CONTACT`.

Через `DELETE /api/orders/{orderId}` можна видалити замовлення зі статусом `cancelled`, якщо платежу ще немає або його статус `pending` чи `failed`. Замовлені порції кожної страви повертаються в запас. Транзакція блокує рядок замовлення, тож повторний запит не додасть ці порції вдруге. Замовлення з платежем `paid` або `refunded` залишається в базі.

- `GET /api/customers/active?date=2026-12-08` повертає активних клієнтів, які зареєструвалися 8 грудня 2026 року за UTC.
- `GET /api/customers/7/restaurants/2/orders?page=1&limit=10` повертає до 10 останніх замовлень клієнта 7 у ресторані 2. Для кожного видно суму, спосіб і статус оплати. `total` показує кількість усіх замовлень цього клієнта в цьому ресторані.
- `GET /api/analytics/customer-ltv` рахує вартість доставлених замовлень кожного клієнта. Без доставок клієнт належить до групи `new`. Якщо доставки вже були, сума менше 500 грн дає групу `regular`, а від 500 грн включно діє `vip`. [SQL запиту Q4](queries.md#q4-ltv-клієнтів)

Для запуску тестів вкажи в `TEST_DATABASE_URL` адресу окремої бази PostgreSQL. Її назва має закінчуватися на `_test`. Перед кожним сценарієм інтеграційні тести очищають дані в цій базі.

```sh
npm run db:test:migrate
npm test -- test/unit/customer-account-input.test.ts test/integration/customers-m4.test.ts
```
