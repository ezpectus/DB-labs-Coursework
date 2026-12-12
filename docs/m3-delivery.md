# M3 — Кур'єри та життєвий цикл доставки

## Межі

M3 відповідає за онбординг/диспетчеризацію кур'єрів, канонічну машину станів `orders.status`, деактивацію кур'єрів без втрати історії та аналітику доставок Q3. Схема БД (`prisma/schema.prisma`) та міграції не змінювались; HTTP-маршрути винесено в окремий роутер `src/http/delivery-routes.ts`. Редагування позицій у `created` залишається в M7, повернення коштів після доставки — у M5.

| Пункт | API | Поведінка |
|---|---|---|
| M3.1 | `POST /api/couriers/batch` | Пакетне створення кур'єрів (і опційне призначення на замовлення) в одній транзакції; помилка відкочує весь batch |
| M3.2 | `PATCH /api/orders/:orderId/status` | Умовний UPDATE `WHERE id = ... AND status = expectedStatus`; 409 при гонці (`STALE_ORDER_STATUS`) або забороненому переході (`INVALID_STATUS_TRANSITION`) |
| M3.3 | `DELETE /api/couriers/:courierId` | Soft-delete (`is_active = false`); історичні `orders.courier_id` не затираються |
| M3.4 | `GET /api/orders/awaiting-courier` | Непризначені замовлення у статусах очікування (`created`, `confirmed`), FIFO |
| M3.5 | `GET /api/couriers/active?vehicleType=bike` | Активні кур'єри за типом транспорту (`foot`, `bike`, `scooter`, `car`) |
| M3.6 | `GET /api/analytics/delivery-performance` | Q3: аналітика доставок із proxy-метрикою `updated_at - created_at` |

## Канонічний ланцюжок статусів замовлення

Поле `orders.status` має тип `VARCHAR(20)` із дефолтом `created` (checkout M1). Погоджені переходи зафіксовані в `src/domain/delivery-input.ts`:

| Поточний статус | Дозволені наступні статуси | Додаткові умови |
|---|---|---|
| `created` | `confirmed`, `cancelled` | Редагування позицій дозволене лише в `created` (M7) |
| `confirmed` | `delivering`, `cancelled` | Для `delivering` обов'язково потрібен призначений `courier_id` (`COURIER_REQUIRED`, 409) |
| `delivering` | `delivered` | Скасування неможливе; проблеми після доставки вирішуються через refund (M5) |
| `delivered` | — (термінальний) | Виходу немає |
| `cancelled` | — (термінальний) | Виходу немає |

## Чому саме такі рішення

* **Batch rollback:** валідація всіх елементів відбувається до старту транзакції; дублікат `phone` (`P2002`) або неіснуючий/зайнятий `orderId` на будь-якому кроці кидає `AppError` усередині `$transaction`, скасовуючи всі попередні вставки.
* **Race-safe status transition без `P2028`:** виконується один умовний `updateMany` без інтерактивної `$transaction`-обгортки (gate-first патерн). При конкурентних переходах із одного стану перемагає рівно один запит, а програвший отримує `STALE_ORDER_STATUS` (409).
* **Soft-delete кур'єра:** у `schema.prisma` зв'язок `orders.courier_id` має `ON DELETE SET NULL`. Фізичне видалення кур'єра затерло б посилання в історичних замовленнях і спотворило б аналітику Q3, тому застосовано прапорець `is_active = false`.

## Перевірка

```bash
npm run db:test:migrate
npm run typecheck
npm exec vitest run test/unit/delivery-input.test.ts test/integration/delivery-m3.test.ts
npm test