# M6 — Категорії та каталог страв

## Межі

M6 працює з `dish_categories` і `dishes`. M2 залишається відповідальним за ресторан та стартове меню; M1/M7 — за списання/повернення запасів і позиції замовлень. Схема та міграції не змінені. HTTP wiring додає окремий router без перезапису чужих маршрутів.

| Пункт | API | Поведінка |
|---|---|---|
| M6.1 | POST /api/categories/batch | Створення категорії та 2–100 страв; одна транзакція |
| M6.2 | PATCH /api/dishes/:dishId/price-stock | Умовний UPDATE за старими price і stockCount; 409 при конфлікті |
| M6.3 | DELETE /api/dishes/:dishId | isAvailable=false; повторний виклик безпечний; 404 якщо запису немає |
| M6.4 | GET /api/dishes/search?name=pizza | Пошук підрядка без урахування регістру, доступні страви активних ресторанів |
| M6.5 | GET /api/categories/:categoryId/menu?page=1&limit=20 | Стабільне сортування name/id, items і total в Repeatable Read |
| M6.6 | GET /api/analytics/stock-risk | Q7: ризик вичерпання запасів |

## Приклади запитів

Спочатку перевірити ID активного ресторану у БД після seed. Нижче 1 — лише приклад, а назва категорії має бути унікальна.

POST `/api/categories/batch`

```json
{"categoryName":"M6 Soups","dishes":[{"restaurantId":1,"name":"Borsch","price":"120.00","stockCount":5},{"restaurantId":1,"name":"Mushroom Soup","price":"95.00","stockCount":10}]}
```

PATCH `/api/dishes/:dishId/price-stock` (підставити ID із відповіді):

```json
{"expectedPrice":"120.00","expectedStockCount":5,"price":"125.00","stockCount":8}
```

Гроші передаються рядком, не float. Ціна обмежена NUMERIC(10,2), stock — невід'ємний int. Валідатор перевіряє весь batch перед INSERT; якщо другого ресторану немає, вже вставлена категорія та перша страва відкочуються. При повторній назві категорії P2002 перетворюється на 409. Умовне оновлення `WHERE id = ... AND price = expectedPrice AND stock_count = expectedStockCount AND is_available` захищає від втрати змін, у тому числі після списання stock іншою транзакцією. Не змінюємо `order_items.unit_price`: це історичний snapshot. Деактивація не видаляє FK-зв'язки. Пошук екранує LIKE wildcard і використовує Prisma, не конкатенацію SQL.

## Q7 — stock-out risk

Запит у `src/repositories/catalog-repository.ts`, функція `queryStockRisk`.
CTE `recent_sales` агрегує кількість проданих порцій за `dish_id` у доставлених замовленнях, створених за останні 30 днів. `created_at` використано як доступний proxy дати продажу, а не точну дату доставки (окремої дати доставки немає). LEFT JOIN зберігає страви без продажів. `NULLIF` запобігає діленню на нуль. Ризик є оцінкою за сталої швидкості попиту, не прогнозом.

- avg_daily_sales = sold_30d / 30.
- days_of_stock = stock_count × 30 / sold_30d, або null, якщо продажів не було.
- out_of_stock: запас нульовий; at_risk: запас покриває не більше 30 днів при ненульових продажах; sufficient: понад 30 днів; no_recent_sales: запас є, продажів не було.
- Наприклад, 10 порцій за 30 днів, stock=5: 15 днів запасу, at_risk.

## Перевірка

Виконувати з кореня репозиторію, на окремій тестовій БД із суфіксом `_test`.

```bash
npm ci
npm run prisma:generate
npm run db:test:migrate
npm run typecheck
npm exec vitest run test/unit/catalog-input.test.ts test/integration/catalog-m6.test.ts
npm test
```

Перед цим налаштувати `.env` за `.env.example` і підняти PostgreSQL (`docker compose up -d`). Інтеграційні тести пропускаються без TEST_DATABASE_URL, тому перевірити, що вони саме виконалися. Тести: batch, rollback, invalid price, duplicate category, snapshot ціни, race, soft-delete, SELECT, Q7. Фактичні результати, coverage, review і commit hash записувати тільки після виконання.

Інтеграційний інцидент (09.12): race-тест `updateDishPriceAndStock`
падав з P2028 — той самий клас, що в M1.2/M7. Інтерактивні
`$transaction` на одному PrismaClient стартують серійно (~2с крок),
програвший вмирав на старті транзакції, не дійшовши до conditional
UPDATE. Виправлено інтеграцією тімліда за патерном gate-first:
одиночний `updateMany` атомарний сам по собі, tx-обгортку прибрано,
програвший отримує STALE_DISH_UPDATE за мілісекунди. Деталі —
helper-коментарі в `catalog-service.ts`/`catalog-repository.ts`. Погодити межі M2/M6 і рішення про 30-денний поріг з тімлідом. Не позначати task-board завершеним до review.
