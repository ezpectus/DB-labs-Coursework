# Miska — спільна дошка задач

> **DRAFT, 03.12.2026.** Власники M1-M7 запропоновані, але ще не
> підтверджені учасниками й викладачем. Для групи з 7 потрібен явний дозвіл.
> Це backlog, не дозвіл брати весь пакет. Поточний scope — тільки M1.1a/b;
> їхній код і тести створені, але DB-перевірка заблокована.

Це окрема спільна checkbox-дошка; графік і ширший опис проєкту — у
[`team-work-plan.md`](team-work-plan.md). Галочка = пункт виконано;
виконане відмічається в тому ж коміті, що й сама робота. Рядки
DB-перевірки лишаються відкритими, доки тести реально не прогнані на
`_test` БД — skipped test не вважається PASS. Інші учасницькі пакети
проходять review за своїм процесом.

## Спільні стартові пункти

- [ ] Лектор письмово погодив команду з 7 учасників.
- [ ] Кожен учасник підтвердив свій пакет і доступний час.
- [ ] Schema-owner додав міграціями колонки/таблиці, яких бракує пакетам
      (`restaurants.cuisine`, `dish_categories`, `orders.updated_at`,
      `couriers`) — до старту M2/M3/M6/M7, не всередині implementation PR.
- [ ] Перевірено прототип та узгоджено спільні schema/checkout/payment/
      order-status/stock контракти до паралельних змін.
- [ ] Baseline запускається з чистого checkout; фактичні команди
      migrate/seed/smoke зафіксовані після live-перевірки.

## M1 — [@ezpectus](https://github.com/ezpectus) — M1.1a/b DONE; DB verification pending

Запропонований власник: Степаненко Денис (ІМ-051), тимлід.

`M1.1a` і `M1.1b` реалізовані й закомічені (`1774a88` / `d696bbf`),
Денис прийняв результат. Відкритий лише технічний gate: обидва PostgreSQL
integration tests треба реально прогнати на ізольованій `_test` БД
(`npm run db:test:migrate` + `npm run test:integration`) — на робочій
машині поки немає PostgreSQL/Docker. Contract: [`m1-checkout.md`](m1-checkout.md).

- [ ] M1.0 — погодити повний M1 пакет з командою; це не блокує окремі M1.1a/b.
- [x] M1.1a — multi-item checkout transaction + success test (`1774a88`).
- [x] M1.1b — insufficient-stock rollback proof test (`d696bbf`).
- [ ] M1.1c — DB integration verification: прогнати обидва integration
      tests на ізольованій `_test` БД; заблоковано середовищем.
- [ ] M1.2 — courier assignment тільки для вільного замовлення;
      race-тест доводить одного переможця.
- [ ] M1.3 — customer soft-delete, не втрачаючи історію замовлень.
- [ ] M1.4 — SELECT меню ресторану з категоріями.
- [ ] M1.5 — paginated SELECT історії замовлень клієнта.
- [ ] M1.6 — Q1: місячний дохід ресторанів із перевіркою результату.
- [ ] M1.7 — PR для майбутніх M1 задач; пройти review і записати hash.

## M2 — [@2YGitLeader](https://github.com/2YGitLeader) — TODO

Запропонований власник: `kqbhopperR1`.

- [ ] Підтвердити M2 та погодити межі restaurant/menu/dishes з M6.
- [ ] Створити restaurant і стартове menu в транзакції; поганий FK
      відкочує весь batch.
- [ ] Реалізувати profile update з очікуваним старим значенням;
      перевірити конкурентний update.
- [ ] Деактивувати restaurant, не видаляючи його історію.
- [ ] Реалізувати SELECT активних ресторанів за cuisine.
- [ ] Реалізувати SELECT меню ресторану за категорією/ціною.
- [ ] Реалізувати Q2: top-3 страви в категорії з tie-breaker і тестом.
- [ ] Подати PR зі success/failure/rollback/race tests; пройти review і записати hash.

## M3 — [@Jutsu78](https://github.com/Jutsu78) — TODO

Запропонований власник: Oleksii.

- [ ] Підтвердити M3 та погодити order status transitions з M1.
- [ ] Зробити batch onboarding/dispatch кур'єрів в одній транзакції;
      перевірити, що невалідний запис відкочує batch.
- [ ] Реалізувати status transition з перевіркою попереднього стану;
      додати concurrency-тест.
- [ ] Деактивувати кур'єра без видалення історичних orders.
- [ ] Реалізувати SELECT замовлень, що чекають кур'єра.
- [ ] Реалізувати SELECT активних кур'єрів за vehicle.
- [ ] Реалізувати Q3: аналітику доставок; пояснити, що
      `updated_at - created_at` — лише proxy часу доставки.
- [ ] Подати PR зі success/failure/rollback/race tests; пройти review і записати hash.

## M4 — [@kirgafan](https://github.com/kirgafan) — TODO

Запропонований власник: Kyrylo.

- [ ] Підтвердити M4 та використовувати погоджений M1 checkout contract,
      не дублюючи checkout-логіку.
- [ ] Зробити customer + first order з кількома items в одній транзакції;
      duplicate email або нестача stock не залишають часткових записів.
- [ ] Реалізувати customer contact update з expected old value;
      перевірити race.
- [ ] Дозволити видалення лише cancelled unpaid order; повернути stock;
      paid order має бути захищений.
- [ ] Реалізувати SELECT активних клієнтів за датою.
- [ ] Реалізувати paginated SELECT історії клієнта.
- [ ] Реалізувати Q4: LTV/tiers з `LEFT JOIN`, включно з клієнтами без orders.
- [ ] Подати PR зі success/failure/rollback/race tests; пройти review і записати hash.

## M5 — [@konkusandrey-gif](https://github.com/konkusandrey-gif) — TODO

Запропонований власник: Andrey Konkus.

- [ ] Підтвердити M5 та погодити payment methods/statuses з M1.
- [ ] Зробити batch settlement delivered COD-orders в транзакції;
      duplicate/невалідний order відкочує весь batch.
- [ ] Реалізувати refund лише з paid у refunded;
      повторний конкурентний refund має конфліктувати.
- [ ] Дозволити delete лише застарілого pending payment.
- [ ] Реалізувати SELECT payments за method/status.
- [ ] Реалізувати SELECT orders за періодом із payment status.
- [ ] Реалізувати Q5: average check за ресторанами й місяцями з тестом.
- [ ] Подати PR зі success/failure/rollback/race tests; пройти review і записати hash.
> Out of scope: не інтегрувати справжнього платіжного провайдера.

## M6 — [@Oleksandr-C-S](https://github.com/Oleksandr-C-S) — TODO

Запропонований власник: `Oleksandr-C-S`.

- [ ] Підтвердити M6 та погодити межі categories/dishes з M2.
- [ ] Створити category і щонайменше дві dishes в транзакції;
      invalid price/FK відкочує всю групу.
- [ ] Реалізувати price/stock update з expected old value;
      не переписувати історичний `order_items.unit_price`.
- [ ] Деактивувати dish без hard-delete історичних order items.
- [ ] Реалізувати SELECT пошуку dishes за назвою.
- [ ] Реалізувати SELECT меню за категорією з pagination.
- [ ] Реалізувати Q7: stock-out risk за delivered sales останніх 30 днів
      проти поточного stock, із перевіркою результату.
- [ ] Подати PR зі success/failure/rollback/race tests; пройти review і записати hash.

## M7 — [@sanyalovemoney](https://github.com/sanyalovemoney) — TODO

Запропонований власник: `sanyalovemoney`.

- [x] Підтвердити M7 та використовувати погоджений M1 checkout/stock contract.
- [x] Зробити reorder delivered order із актуальними цінами та новою
      перевіркою stock; нестача stock відкочує всю операцію.
- [ ] Реалізувати update items лише для `created` order; атомарно
      перерахувати total/stock і перевірити застарілий update.
- [ ] Дозволити delete line item лише з unpaid created order;
      відновити stock і перерахувати total.
- [ ] Узгодити й протестувати правило для видалення останнього line item.
- [ ] Реалізувати SELECT items конкретного order.
- [ ] Реалізувати SELECT попередніх delivered orders для повторення.
- [ ] Реалізувати Q6: retention клієнтів із тестом правильного результату.
- [ ] Подати PR зі success/failure/rollback/race tests; пройти review і записати hash.

## Фінальні спільні пункти

- [ ] Пройти окреме review кожного PR і зафіксувати реальні commit hashes.
- [ ] Прогнати live integration suite, typecheck і coverage після інтеграції.
- [ ] Перевірити окрему тестову БД, cleanup між тестами та ціль 70%+
      покриття бізнес-логіки.
- [ ] Заповнити `CONTRIBUTIONS.md` лише прийнятими внесками.
- [ ] Звірити теорію з кодом і тестами; кожен учасник пояснює власний diff.
- [ ] Підготувати звіт українською: скриншоти прогонів тестів, хто які
      задачі робив, пояснення частин коду (що працює, як і чому).
- [ ] Провести фінальне API/DB demo та mock defense.
