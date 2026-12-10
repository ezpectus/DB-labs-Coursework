# Miska — спільна дошка задач

> Станом на 07.12.2026: M1, M5 і M7 змерджені в `feat-dev` з зеленими
> integration-тестами, M2/M3/M4/M6 роздані власникам і в роботі.
> Галочка = зроблено. Графік і ширший опис — у
> [`team-work-plan.md`](team-work-plan.md).

## Спільне перед стартом

- [ ] Лектор погодив команду з 7.
- [ ] Кожен підтвердив свій пакет.
- [x] Міграція схеми: `couriers`, `dish_categories`, `restaurants.cuisine_type`,
      `orders.updated_at` (+ `customers.deleted_at`, `dishes.category_id`).
      Застосована на `_test` БД, перевірена integration-тестами.
- [ ] Подивились прототип і домовились про спільне: контракт checkout,
      правила stock, статуси замовлення і платежів.
- [ ] Проєкт піднімається з чистого checkout.

## Хто кого чекає

Після міграції схеми (06.12) всі пакети розблоковані, завдання M2/M3/M4/M6
роздані власникам 06.12. Організаційні залежності:

- **M2 і M6** — мають домовитись між собою про межі menu/dishes ПЕРЕД
  стартом коду: M6 володіє категоріями й життєвим циклом страв, M2 —
  рестораном і стартовим меню.
- **M3** — першим кроком проєктує з тімлідом ланцюжок статусів замовлення
  (зараз у базі вільний varchar, системи переходів нема).
- **M4** використовує [checkout M1](m1-checkout.md). Варіант для ревʼю команди показує замовлення клієнта в одному ресторані та стан їх оплати.

## M1 — [@ezpectus](https://github.com/ezpectus) — Денис, тимлід

M1.1, M1.5 і M1.6 зроблені й перевірені: PostgreSQL 17 у Docker-контейнері
на робочій машині, 16/16 тестів PASS (8 unit + 8 integration).

- [ ] M1.0 — погодити повний пакет з командою.
- [x] M1.1a — checkout-транзакція + success test.
- [x] M1.1b — rollback-тест на нестачу stock.
- [x] M1.1c — integration-тести на `_test` БД.
- [x] M1.2 — призначення кур'єра тільки на вільне замовлення + race-тест.
- [x] M1.3 — soft-delete клієнта без втрати історії замовлень.
- [x] M1.4 — SELECT меню ресторану з категоріями.
- [x] M1.5 — paginated історія замовлень клієнта.
- [x] M1.6 — Q1: місячний дохід ресторанів з перевіркою результату.
- [ ] M1.7 — PR, review, записати hash.

## M2 — [@2YGitLeader](https://github.com/2YGitLeader) — kqbhopperR1

Чекає міграцію схеми (`cuisine`, `dish_categories`).

- [ ] Підтвердити пакет і погодити межі restaurant/menu/dishes з M6.
- [ ] Створити restaurant і стартове menu в транзакції; поганий FK
      відкочує весь batch.
- [ ] Profile update з очікуваним старим значенням + конкурентний update.
- [ ] Деактивувати restaurant, не видаляючи його історію.
- [ ] SELECT активних ресторанів за cuisine.
- [ ] SELECT меню ресторану за категорією/ціною.
- [ ] Q2: top-3 страви в категорії з tie-breaker і тестом.
- [ ] PR зі success/failure/rollback/race tests; review і hash.

## M3 — [@Jutsu78](https://github.com/Jutsu78) — Oleksii

Чекає міграцію схеми (`couriers`).

- [ ] Підтвердити пакет і погодити order status transitions з M1.
- [ ] Batch onboarding/dispatch кур'єрів в одній транзакції; невалідний
      запис відкочує batch.
- [ ] Status transition з перевіркою попереднього стану + concurrency-тест.
- [ ] Деактивувати кур'єра без видалення історичних orders.
- [ ] SELECT замовлень, що чекають кур'єра.
- [ ] SELECT активних кур'єрів за vehicle.
- [ ] Q3: аналітика доставок; пояснити, що `updated_at - created_at` —
      лише proxy часу доставки.
- [ ] PR зі success/failure/rollback/race tests; review і hash.

## M4 — [@kirgafan](https://github.com/kirgafan) — Kyrylo

Код і тести в гілці `feature/m4-customers`. [Опис M4 і приклади запитів](m4-customers.md)

- [x] Підтвердити пакет M4.
- [x] Створити клієнта й перше замовлення з кількома позиціями в одній транзакції. Якщо пошта зайнята або страви не вистачає, база скасовує всі зміни цього запиту.
- [x] Оновити телефон за попереднім значенням і перевірити два одночасні запити.
- [x] Видаляти тільки скасовані неоплачені замовлення й повертати страви в запас. Оплачені замовлення залишаються в базі.
- [x] Вибрати активних клієнтів за датою реєстрації.
- [x] Вивести замовлення клієнта в одному ресторані по сторінках і показати стан оплати кожного замовлення.
- [x] У Q4 порахувати LTV та визначити групу кожного клієнта. Включити до звіту клієнтів без замовлень через `LEFT JOIN`.
- [ ] Подати PR з тестами успішних операцій, помилок, відкату й одночасних запитів. Після ревʼю записати хеш прийнятого коміту.

## M5 — [@konkusandrey-gif](https://github.com/konkusandrey-gif) — Andrey Konkus

Пакет здано й змерджено в `feat-dev` (06.12): 11 нових тестів PASS,
увесь сьюїт 80/80. Дизайн-рішення: payment для cash-замовлень створюється
при settlement, не при checkout.

- [x] Підтвердити пакет і погодити payment methods/statuses з M1.
- [x] Batch settlement delivered COD-orders в транзакції;
      duplicate/невалідний order відкочує весь batch.
- [x] Refund лише з paid у refunded; повторний конкурентний refund
      конфліктує.
- [x] Delete лише застарілого pending payment.
- [x] SELECT payments за method/status.
- [x] SELECT orders за періодом із payment status.
- [x] Q5: average check за ресторанами й місяцями з тестом.
- [x] PR зі success/failure/rollback/race tests; review і hash
      (`aad22f9`, `5bbce08`, `1ced1d9`; merge `1ced1d9` у `feat-dev`).
- [x] M5.x — openapi.json описує 6 payment-роутів (зроблено інтеграцією M1;
      swagger-cli validate PASS).

## M6 — [@Oleksandr-C-S](https://github.com/Oleksandr-C-S)

Чекає міграцію схеми (`dish_categories` — це його основний create-сценарій).

- [ ] Підтвердити пакет і погодити межі categories/dishes з M2.
- [ ] Створити category і щонайменше дві dishes в транзакції;
      invalid price/FK відкочує всю групу.
- [ ] Price/stock update з expected old value; не переписувати історичний
      `order_items.unit_price`.
- [ ] Деактивувати dish без hard-delete історичних order items.
- [ ] SELECT пошуку dishes за назвою.
- [ ] SELECT меню за категорією з pagination.
- [ ] Q7: stock-out risk за delivered sales останніх 30 днів проти поточного
      stock, із перевіркою результату.
- [ ] PR зі success/failure/rollback/race tests; review і hash.

## M7 — [@sanyalovemoney](https://github.com/sanyalovemoney)

Майже все можна вже зараз; concurrency-тест чекає `orders.updated_at`.
Використовує checkout/stock контракт M1.

- [x] Підтвердити M7 та використовувати погоджений M1 checkout/stock contract.
- [x] Зробити reorder delivered order із актуальними цінами та новою
      перевіркою stock; нестача stock відкочує всю операцію.
- [x] Реалізувати update items лише для `created` order; атомарно
      перерахувати total/stock і перевірити застарілий update.
- [x] Дозволити delete line item лише з unpaid created order;
      відновити stock і перерахувати total.
- [x] Узгодити й протестувати правило для видалення останнього line item.
- [x] Реалізувати SELECT items конкретного order.
- [x] Реалізувати SELECT попередніх delivered orders для повторення.
- [x] Реалізувати Q6: retention клієнтів із тестом правильного результату.
- [x] Подати PR зі success/failure/rollback/race tests; пройти review і записати hash.
      (`da1989a`, `599df6f`; race-фікси інтеграції `d7657e8`, `6dc5918`; merge у `feat-dev`).
- [x] M7.x — HTTP wiring сервісів у routes/openapi (`c0afdeb`, 6 ендпоинтів у Swagger).


## Фінальні спільні пункти

- [x] `docker-compose up -d` піднімає PostgreSQL з dev і test базами.
- [x] Seed з демо-даними (`npm run db:seed`).
- [x] HTTP API + Swagger поверх сервісів.
- [x] `docs/schema.md` — ER-діаграма, таблиці, рішення дизайну.
- [x] `docs/queries.md` — бізнес-питання, SQL, пояснення, приклад виводу.

- [ ] Review кожного PR окремо, записати реальні commit hashes.
- [ ] Повний прогін integration tests, typecheck і coverage після інтеграції.
- [ ] Окрема тестова БД, cleanup між тестами, 70%+ покриття бізнес-логіки.
- [ ] `CONTRIBUTIONS.md` — тільки прийняті внески.
- [ ] Теорія звірена з кодом; кожен пояснює власний diff.
- [ ] Звіт українською: скриншоти прогонів тестів, хто які задачі робив,
      пояснення частин коду.
- [ ] Фінальне API/DB demo та mock defense.
