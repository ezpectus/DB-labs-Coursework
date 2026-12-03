# Miska — спільна дошка задач

> **DRAFT, 03.12.2026.** Власники M1-M7 запропоновані, але ще не
> підтверджені учасниками й викладачем. Для групи з 7 потрібен явний дозвіл.
> Це backlog, не дозвіл брати весь пакет. Поточний scope — тільки M1.1a/b;
> їхній код і тести створені, але DB-перевірка заблокована.

Це окрема спільна checkbox-дошка; графік і ширший опис проєкту — у
[`team-work-plan.md`](team-work-plan.md). Пункт позначається виконаним
лише за критерієм свого рядка. Галочка в рядку артефакту означає, що
код/тест створено й закомічено; це не означає, що задачу прийнято. Рядки
технічної перевірки залишаються відкритими до потрібних тестів. Для M1.1
прийняття Денисом — за замовчуванням після показу результату; окремого
peer-review gate немає, а виправлення робиться, якщо він його запросить.
Інші учасницькі пакети проходять review за своїм процесом. Skipped test
не вважається PASS.

## Спільні стартові пункти

- [ ] Лектор письмово погодив команду з 7 учасників.
- [ ] Кожен учасник підтвердив свій пакет і доступний час.
- [ ] Перевірено прототип та узгоджено спільні schema/checkout/payment/
      order-status/stock контракти до паралельних змін.
- [ ] Baseline запускається з чистого checkout; фактичні команди
      migrate/seed/smoke зафіксовані після live-перевірки.

## M1 — [@ezpectus](https://github.com/ezpectus) — M1.1 OWNER-ACCEPTED / DB-UNVERIFIED

Запропонований власник: Степаненко Денис (ІМ-051), тимлід.

`M1.1a` і `M1.1b` реалізовані в `1774a88` / `d696bbf`, але мають статус
`OWNER-ACCEPTED / DB-UNVERIFIED`: Денис приймає показаний результат, якщо
не просить виправлень; окремого review gate для його власної задачі немає.
Технічна перевірка заблокована: обидва PostgreSQL integration tests skipped
без ізольованої `_test` БД, міграція не застосовувалась. Next action:
запустити `npm run db:test:migrate` та `npm run test:integration` на `_test`
БД. Contract: [`m1-checkout.md`](m1-checkout.md).
Нижче окремо позначені створені артефакти та незавершена технічна перевірка.

- [ ] M1.0 — погодити повний M1 пакет з командою; це не блокує окремі M1.1a/b.
- [x] M1.1a artifact — multi-item checkout transaction і success test
      закомічені (`1774a88`); DB verification ще не пройдена.
- [x] M1.1b artifact — insufficient-stock rollback test закомічений
      (`d696bbf`); integration test ще не запускався.
- [ ] M1.1c technical verification — PostgreSQL `_test` integration run; `BLOCKED`,
      обидва integration tests раніше були skipped.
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

- [ ] Підтвердити M7 та використовувати погоджений M1 checkout/stock contract.
- [ ] Зробити reorder delivered order із актуальними цінами та новою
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
- [ ] Провести фінальне API/DB demo та mock defense.
