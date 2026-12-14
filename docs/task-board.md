# Miska — спільна дошка задач

> Станом на 14.12.2026: **всі сім пакетів змерджені в `feat-dev`** —
> повний гейт зелений: 116 integration-тестів (18 файлів) + 55 unit,
> typecheck чистий. M2 прийнятий за плейбуком: 17/17 тестів пакета,
> живий probe ворожих вхідних даних без жодної 500, ендпоінти
> перевірені по HTTP у пересібраному контейнері, openapi.json
> доповнений усіма шістьма ендпоінтами. Напередодні (13.12) прогнаний
> повний e2e бізнес-цикл через живий контейнер — 21/21 крок; прогін
> виловив inc-014 (retention-семантика) та inc-015 (updatedAt не
> читався з ресурсу) — обидва виправлені того ж дня.
> Галочка = зроблено. Графік і ширший опис — у
> [`team-work-plan.md`](team-work-plan.md).

## Спільне перед стартом

- [x] Лектор погодив команду з 7.
- [x] Міграція схеми: `couriers`, `dish_categories`, `restaurants.cuisine_type`,
      `orders.updated_at` (+ `customers.deleted_at`, `dishes.category_id`).
      Застосована на `_test` БД, перевірена integration-тестами.
- [x] Подивились прототип і домовились про спільне: контракт checkout,
      правила stock, статуси замовлення і платежів.
- [x] Проєкт піднімається з чистого checkout.

## Хто кого чекає

Після міграції схеми (06.12) всі пакети розблоковані, завдання M2/M3/M4/M6
роздані власникам 06.12. Є три місця, де треба домовитись між
собою ще перед кодом:

- **M2 і M6** — мають домовитись між собою про межі menu/dishes ПЕРЕД
  стартом коду: M6 володіє категоріями й життєвим циклом страв, M2 —
  рестораном і стартовим меню.
- **M3** — машина статусів уже канонічна й змерджена: created → confirmed →
  on_the_way → delivered (+cancelled з created/confirmed), переходи — лише
  умовними update з expectedStatus, CHECK-констрейнт у базі збігається з
  машиною в коді (вирівняно міграцією 13.12).
- **M4** використовує [checkout M1](m1-checkout.md). Варіант для ревʼю команди показує замовлення клієнта в одному ресторані та стан їх оплати.

## M1 — [@ezpectus](https://github.com/ezpectus) — Денис, тимлід

M1.1, M1.5 і M1.6 зроблені й перевірені: PostgreSQL 17 у Docker-контейнері
на робочій машині, тести зелені.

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

Міграція вже в базі, можна стартувати. Першим ділом — домовитись
з M6 про межі restaurant/menu/dishes, хто за що відповідає.
- [x] Створити restaurant і стартове menu в транзакції; поганий FK
      відкочує весь batch.
- [x] Profile update з очікуваним старим значенням + конкурентний update.
- [x] Деактивувати restaurant, не видаляючи його історію.
- [x] SELECT активних ресторанів за cuisine.
- [x] SELECT меню ресторану за категорією/ціною.
- [x] Q2: top-3 страви в категорії з tie-breaker і тестом.
- [x] PR зі success/failure/rollback/race tests; review пройдено за
      плейбуком приймання: 17/17 його тестів + повний гейт 116/116 на
      реальному стенді, живий probe без жодної 500, ендпоінти перевірені
      по HTTP у контейнері. Один інтеграційний фікс — mount-рядки
      потрапили у файл роутера замість routes.ts, тести це не ловили,
      бо працюють на рівні сервісів (9fb5e78). Змерджено в feat-dev
      14.12 (887a7e2).

## M3 — [@Jutsu78](https://github.com/Jutsu78) — Oleksii

Міграція вже в базі, можна стартувати. Перший крок — разом з тімлідом
придумати ланцюжок статусів замовлення, бо зараз там вільний varchar.
- [x] Batch onboarding/dispatch кур'єрів в одній транзакції; невалідний
      запис відкочує batch.
- [x] Status transition з перевіркою попереднього стану + concurrency-тест.
- [x] Деактивувати кур'єра без видалення історичних orders.
- [x] SELECT замовлень, що чекають кур'єра.
- [x] SELECT активних кур'єрів за vehicle.
- [x] Q3: аналітика доставок; пояснити, що `updated_at - created_at` —
      лише proxy часу доставки.
- [x] PR зі success/failure/rollback/race tests; review пройшов без
      жодного інтеграційного фіксу — змерджено в feat-dev 12.12 (c7b73a7).

## M4 — [@kirgafan](https://github.com/kirgafan) — Kyrylo

Код і тести в гілці `feature/m4-customers`. [Опис M4 і приклади запитів](m4-customers.md)

- [x] Підтвердити пакет M4.
- [x] Створити клієнта й перше замовлення з кількома позиціями в одній транзакції. Якщо пошта зайнята або страви не вистачає, база скасовує всі зміни цього запиту.
- [x] Оновити телефон за попереднім значенням і перевірити два одночасні запити.
- [x] Видаляти тільки скасовані неоплачені замовлення й повертати страви в запас. Оплачені замовлення залишаються в базі.
- [x] Вибрати активних клієнтів за датою реєстрації.
- [x] Вивести замовлення клієнта в одному ресторані по сторінках і показати стан оплати кожного замовлення.
- [x] У Q4 порахувати LTV та визначити групу кожного клієнта. Включити до звіту клієнтів без замовлень через `LEFT JOIN`.
- [x] PR з тестами успіху/помилок/відкату/race — пройшов ревʼю, змерджено в feat-dev (11.12, 0d8dc08).

## M5 — [@konkusandrey-gif](https://github.com/konkusandrey-gif) — Andrey Konkus

Пакет здано й змерджено в `feat-dev` (06.12): 11 нових тестів PASS,
увесь сьюїт 80/80. Дизайн-рішення: payment для cash-замовлень створюється
при settlement, не при checkout.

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

Міграція вже в базі, можна стартувати. Межі categories/dishes з M2 —
домовитись перед кодом, інакше в четвер буде merge-пекло.
- [x] Створити category і щонайменше дві dishes в транзакції;
      invalid price/FK відкочує всю групу.
- [x] Price/stock update з expected old value; не переписувати історичний
      `order_items.unit_price`.
- [x] Деактивувати dish без hard-delete історичних order items.
- [x] SELECT пошуку dishes за назвою.
- [x] SELECT меню за категорією з pagination.
- [x] Q7: stock-out risk за delivered sales останніх 30 днів проти поточного
      stock, із перевіркою результату.
- [x] PR зі success/failure/rollback/race tests; review і hash
      (`e46dbcd`..`1426400`; race-фікс інтеграції `4feb4cf`).

## M7 — [@sanyalovemoney](https://github.com/sanyalovemoney)

Пакет здано повністю й змерджено в `feat-dev` (07.12): сервіси, тести
й HTTP wiring у Swagger. Використовує checkout/stock контракт M1.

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
