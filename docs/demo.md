# Демонстрація — покроковий сценарій

## Підняття з нуля (copy-paste)

```bash
docker compose up -d     # PostgreSQL 17: бази fooddelivery + fooddelivery_test
cp .env.example .env     # один раз після клонування
npm ci
npx prisma migrate deploy   # схема в dev-базу
npm run db:seed             # демо-дані: ресторани, страви, кур'єри, замовлення
npm start                   # API на http://localhost:3000/api
```

Перевірка: `http://localhost:3000/docs` — Swagger UI, звідти всі запити
кнопкою Try it out. Тести: `npm test` (unit + integration на `fooddelivery_test`,
усі зелені).

## pgAdmin

Реєстрація сервера (один раз): Servers → Register → Server →
General: `fooddelivery-docker` → Connection: host `localhost`, port `5433`,
maintenance db `postgres`, username `postgres`. **Важливо: спочатку увімкнути
тумблер Save password — лише тоді поле пароля стає активним** — ввести
`postgres` → Save. Без цього pgAdmin падає з `fe_sendauth: no password supplied`.

Далі в дереві: Databases → `fooddelivery` → Schemas → public → Tables —
видно всі таблиці з живими даними. У pgAdmin лише читаємо, не редагуємо:
так видно, що зміни зробив саме backend.

## Демо-сценарій M1 checkout (головний)

1. **Показати сток до**: pgAdmin → таблиця `dishes` → Margherita
   `stock_count` (у сиді 30).
2. **Надіслати замовлення через Swagger**: POST `/api/orders` з тілом:

   ```json
   {
     "customerId": 7,
     "restaurantId": 5,
     "deliveryAddress": "Kyiv, Khreshchatyk 5",
     "paymentMethod": "card",
     "items": [
       { "dishId": 13, "quantity": 2 },
       { "dishId": 18, "quantity": 1 }
     ]
   }
   ```

   (id залежать від реседа — підставити актуальні з pgAdmin.)
3. **Показати відповідь 201**: замовлення з позиціями, `total_amount`
   порахований на сервері (2×165 + 1×35 = 365), для card — `payment` зі
   статусом `pending`.
4. **Показати сток після**: refresh у pgAdmin — `stock_count` зменшився
   рівно на кількість у замовленні. Ключова фраза: *«Списання — це
   умовний UPDATE з перевіркою достатності в самому WHERE, а не
   read-modify-write. Тому конкурентні замовлення не можуть увести
   сток у мінус»*.
5. **Показати rollback**: надіслати замовлення з `quantity` більшим за
   сток → відповідь 409 `INSUFFICIENT_STOCK`. У pgAdmin показати, що
   жодного рядка не з'явилось: ні замовлення, ні позицій, ні платежу,
   сток незмінний. Ключова фраза: *«Помилка викидається всередині
   транзакції, PostgreSQL відкочує все одним шматком — часткових
   змін не існує»*. Це доведено integration-тестом
   `test/integration/checkout-success.test.ts`.
6. **Звірити аналітику**: GET `/api/analytics/monthly-revenue` —
   суми збігаються з ручним перерахунком сиду (наприклад Amici/січень
   710, Sushiya/лютий 660). Ключова фраза: *«Це сирий SQL через
   `$queryRaw`: DATE_TRUNC по місяцю, GROUP BY рестораном, тільки
   delivered — ось він у `analytics-repository.ts»*.

## Інші сценарії в Swagger

- GET `/api/restaurants/{id}/menu` — меню з категоріями (LEFT JOIN:
   страва без категорії приходить з `category: null`).
- GET `/api/customers/{id}/orders?page=1&limit=2` — пагінація історії.
- POST `/api/orders/{id}/courier` — призначення кур'єра; повторний запит
   дає 409 `ORDER_ALREADY_ASSIGNED` (умовний UPDATE `WHERE courier_id
   IS NULL` — race-доказ у `test/integration/courier-assignment.test.ts`).
- DELETE `/api/customers/{id}` — soft-delete; після нього checkout цим
   клієнтом дає 404, а історія замовлень у pgAdmin на місці.
