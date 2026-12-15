# Аналитичні запити

Кожен запит відповідає на бізнес-питання. SQL — сирий через Prisma
`$queryRaw` з параметризацією (рядки не конкатенуються, ін'єкція
неможлива). Виконання — у сервісному шарі, integration-тести звіряють
результат із ручним перерахунком фікстур.

## Q1 — місячний дохід ресторанів

**Бізнес-питання:** скільки заробив кожен ресторан по місяцях? База для
розподілу комісії платформи і оцінки динаміки партнерів.

**Файл:** `src/repositories/analytics-repository.ts`

```sql
SELECT
  r.id AS restaurant_id,
  r.name AS restaurant_name,
  DATE_TRUNC('month', o.created_at) AS month,
  COUNT(o.id)::int AS order_count,
  SUM(o.total_amount) AS revenue
FROM orders o
JOIN restaurants r ON r.id = o.restaurant_id
WHERE o.status = 'delivered'
GROUP BY r.id, r.name, DATE_TRUNC('month', o.created_at)
ORDER BY month DESC, revenue DESC
```

**Логіка:** дохід — тільки `delivered` замовлення: created/cancelled гроші
не принесли, тому вони відсікаються в WHERE ще до групування.
`DATE_TRUNC('month', ...)` обрізає дату до першого числа — всі замовлення
одного місяця сідають у один бакет. Групуємо по ресторану й бакету,
`SUM`/`COUNT` агрегують усередині. Сортування — свіжий місяць перший,
всередині місяця лідер за сумою вище.

**Приклад виводу (seed-дані):**

| restaurant | month | order_count | revenue |
|---|---|---|---|
| Sushiya | 2026-02 | 2 | 660.00 |
| Amici Pizza | 2026-01 | 2 | 710.00 |

Перевірка вручну по сиду: Amici у січні — 2×Margherita+2×Cola (400) і
Quattro+Tiramisu (310) = 710, сходиться. Integration-тест
`test/integration/monthly-revenue.test.ts` додатково підкладає замовлення
в статусах created/cancelled з великими сумами й доводить, що вони у
виручку не потрапляють.


## Q2 — top-3 страви в категорії за продажами

**Бізнес-питання:** які три страви категорії продаються найкраще? База
для блоку «популярне» в меню, закупівельних рішень ресторану і
маркетингових акцій на хіти.

**Файл:** `src/repositories/restaurant-repository.ts` (пакет M2)

```sql
SELECT d.id AS dish_id, d.name AS dish_name,
       SUM(oi.quantity)::int AS total_qty,
       SUM(oi.quantity * oi.unit_price) AS total_revenue
FROM order_items oi
JOIN orders o ON o.id = oi.order_id
JOIN dishes d ON d.id = oi.dish_id
WHERE o.status = 'delivered' AND d.category_id = ${categoryId}
GROUP BY d.id, d.name
ORDER BY total_qty DESC, total_revenue DESC, d.id ASC
LIMIT 3
```

**Логіка:** рахуються тільки `delivered` замовлення — скасовані й
незавершені продажами не є. Ціна береться з `order_items.unit_price`, а
не з поточної ціни страви: виручка історична, фіксована в момент чекауту
(ціна страви могла змінитись пізніше — історія незмінна).

Два тонкі місця, закриті свідомо:

* `SUM(oi.quantity)` у PostgreSQL повертає `bigint`, який не
  серіалізується в JSON — явне приведення `::int` на межі.
* Порядок при рівних показниках — ланцюжок tie-breaker: кількість, потім
  виручка, потім id. Без останнього кроку повторні виклики могли б
  віддавати різний порядок — тест на невеликих фікстурах це ловить.

Integration-тест `test/integration/restaurant-m2.test.ts` перевіряє і
ігнорування не-delivered замовлень, і повний ланцюжок tie-breaker на
підкладених рівних кількостях, і порожню категорію (порожній масив, а не
помилка), і `CATEGORY_NOT_FOUND` для неіснуючої категорії.

**Приклад виводу** (`GET /api/analytics/top-dishes?categoryId=13&limit=3`, демо-дані):

| dishId | dishName | totalQty | totalRevenue |
|--------|----------|----------|--------------|
| 15 | Tiramisu | 1 | 95.00 |

## Q3 — аналітика доставок по кур'єрах і типах транспорту

**Бізнес-питання:** скільки доставлених замовлень виконав кожен кур'єр, який у нього середній/мінімальний/максимальний час виконання і як він виглядає на фоні середнього показника по своєму типу транспорту?

**Файл:** `src/repositories/delivery-repository.ts` (`queryDeliveryAnalytics`)

```sql
WITH courier_deliveries AS (
  SELECT
    c.id AS courier_id,
    c.full_name AS courier_name,
    c.vehicle_type,
    c.is_active,
    COUNT(o.id)::int AS delivered_orders,
    SUM(EXTRACT(EPOCH FROM (o.updated_at - o.created_at)) / 60.0) AS total_proxy_minutes,
    ROUND(
      AVG(EXTRACT(EPOCH FROM (o.updated_at - o.created_at)) / 60.0)::numeric,
      2
    ) AS avg_proxy_delivery_minutes,
    ROUND(
      MIN(EXTRACT(EPOCH FROM (o.updated_at - o.created_at)) / 60.0)::numeric,
      2
    ) AS min_proxy_delivery_minutes,
    ROUND(
      MAX(EXTRACT(EPOCH FROM (o.updated_at - o.created_at)) / 60.0)::numeric,
      2
    ) AS max_proxy_delivery_minutes,
    SUM(o.total_amount) AS total_delivered_amount
  FROM couriers c
  JOIN orders o ON o.courier_id = c.id
  WHERE o.status = 'delivered'
    AND o.updated_at >= o.created_at
  GROUP BY c.id, c.full_name, c.vehicle_type, c.is_active
)
SELECT
  courier_id,
  courier_name,
  vehicle_type,
  is_active,
  delivered_orders,
  avg_proxy_delivery_minutes,
  min_proxy_delivery_minutes,
  max_proxy_delivery_minutes,
  total_delivered_amount,
  ROUND(
    (SUM(total_proxy_minutes) OVER (PARTITION BY vehicle_type)
      / SUM(delivered_orders) OVER (PARTITION BY vehicle_type))::numeric,
    2
  ) AS vehicle_avg_proxy_minutes,
  RANK() OVER (
    PARTITION BY vehicle_type
    ORDER BY delivered_orders DESC, avg_proxy_delivery_minutes ASC, courier_id ASC
  )::int AS vehicle_rank
FROM courier_deliveries
ORDER BY delivered_orders DESC, avg_proxy_delivery_minutes ASC, courier_id ASC

**Приклад виводу** (ілюстративний — на демо-даних без завершених
доставок запит повертає порожній масив; рядки показують форму
результату для доби з доставками):

| courier_id | full_name | vehicle_type | deliveries | avg_delivery_minutes | rank_in_vehicle |
|------------|-----------|--------------|------------|----------------------|-----------------|
| 3 | Petro Koval | scooter | 5 | 27.4 | 1 |
| 7 | Anna Savchuk | bike | 4 | 31.8 | 2 |
| 2 | Ivan Melnyk | car | 3 | 35.1 | 1 |

RANK рахується окремо всередині кожного типу транспорту — лідер
scooter не змагається з лідером car напряму.

## Q4. LTV клієнтів

Q4 показує, скільки замовлень доставили кожному клієнту і скільки вони коштували за весь час. Запит додає `total_amount` усіх замовлень зі статусом `delivered`. Повернення коштів не зменшує цю суму. У звіт потрапляють і клієнти з деактивованим обліковим записом.

```sql
WITH totals AS (
  SELECT customers.id AS "customerId",
         customers.full_name AS "fullName",
         COUNT(orders.id)::int AS "deliveredOrders",
         COALESCE(SUM(orders.total_amount), 0) AS ltv
  FROM customers
  LEFT JOIN orders ON orders.customer_id = customers.id
                  AND orders.status = 'delivered'
  GROUP BY customers.id, customers.full_name
)
SELECT totals.*,
       CASE
         WHEN "deliveredOrders" = 0 THEN 'new'
         WHEN ltv >= 500 THEN 'vip'
         ELSE 'regular'
       END AS tier
FROM totals
ORDER BY ltv DESC, "customerId" ASC
```

Умова `delivered` стоїть у `LEFT JOIN`, тому клієнт без доставок теж має рядок у звіті. Для нього кількість доставлених замовлень і сума дорівнюють нулю, а група має значення `new`. Після першої доставки діє `regular`, якщо загальна сума менша за 500 грн. Від 500 грн включно клієнт належить до `vip`.

У демоданих із `npm run db:seed` Oleksandr Shevchenko має два доставлені замовлення на 400 і 420 грн. Разом виходить 820 грн.

| Клієнт | Доставок | Сума, грн | Категорія |
|---|---:|---:|---|
| Oleksandr Shevchenko | 2 | 820,00 | vip |
| Maria Kovalenko | 1 | 310,00 | regular |
| Ivan Bondar | 1 | 240,00 | regular |

Запит реалізовано в [репозиторії клієнтів](../src/repositories/customer-account-repository.ts). [Інтеграційний тест](../test/integration/customers-m4.test.ts) перевіряє клієнта без замовлень і межу між `regular` та `vip` на сумах 499,99 і 500,00 грн.

**Приклад виводу** (`GET /api/analytics/customer-ltv`, демо-дані):

| customerId | fullName | deliveredOrders | ltv | tier |
|------------|----------|-----------------|-----|------|
| 7 | Oleksandr Shevchenko | 2 | 820 | vip |
| 8 | Maria Kovalenko | 1 | 310 | regular |
| 9 | Ivan Bondar | 1 | 240 | regular |

## Q5 — середній чек по ресторанах і місяцях

**Бізнес-питання:** який середній чек у кожного ресторану в розрізі місяців
і як він співвідноситься із загальним середнім чеком закладу за весь час?
Допомагає відстежувати динаміку цінності кошика та виявляти сезонні спади.

**Файл:** `src/repositories/analytics-repository.ts` (`queryAverageCheckPerRestaurant`)

```sql
WITH monthly_stats AS (
  SELECT
    r.id AS restaurant_id,
    r.name AS restaurant_name,
    DATE_TRUNC('month', o.created_at AT TIME ZONE 'UTC') AS month,
    COUNT(o.id)::int AS order_count,
    SUM(o.total_amount) AS total_revenue,
    ROUND(AVG(o.total_amount)::numeric, 2) AS avg_check
  FROM orders o
  JOIN restaurants r ON r.id = o.restaurant_id
  WHERE o.status = 'delivered'
  GROUP BY r.id, r.name, DATE_TRUNC('month', o.created_at AT TIME ZONE 'UTC')
)
SELECT
  restaurant_id,
  restaurant_name,
  month,
  order_count,
  avg_check,
  ROUND(
    (SUM(total_revenue) OVER (PARTITION BY restaurant_id)
      / SUM(order_count) OVER (PARTITION BY restaurant_id))::numeric,
    2
  ) AS restaurant_overall_avg
FROM monthly_stats
ORDER BY month DESC, avg_check DESC
```

**Логіка:** CTE `monthly_stats` збирає по ресторану й місяцю кількість
замовлень, сумарний дохід і середній чек — звичайним GROUP BY, знову
тільки delivered. Далі віконні функції поверх готових рядків CTE:
`SUM(total_revenue) OVER (PARTITION BY restaurant_id)` і такий же
`SUM(order_count)` дають загальний середній чек ресторана за весь час —
він рахується як сума/кількість, а не середнє з місячних середніх, бо
місяці мають різну вагу (середнє середніх — класична помилка, тут її
нема). UTC-бакет явно через `AT TIME ZONE 'UTC'` — той самий прийом, що
в Q6, результат не залежить від timezone сервера. `ROUND(..., 2)` —
гроші з двома знаками.

**Приклад виводу:** ресторан із середнім чеком 355.00 у січні й 330.00
у лютому, а `restaurant_overall_avg` — один і той самий на всіх рядках
ресторана, бо рахується за весь час. Integration-тест
`test/integration/average-check-q5.test.ts` звіряє місячні й загальні
середні з ручним перерахунком фікстур.

## Q6 — retention клієнтів по когортах

**Бізнес-питання:** скільки клієнтів із когорти місяця першого замовлення
повертаються за повторним, і як швидко? Метрика лояльності — наскільки
сервіс тримає людей після першого досвіду.

**Файл:** `src/repositories/order-items-repository.ts`
(`findCustomerRetentionCohorts`)

```sql
WITH delivered_orders AS (
  SELECT
    o.customer_id,
    o.created_at,
    MIN(DATE_TRUNC('month', o.created_at AT TIME ZONE 'UTC')) OVER (
      PARTITION BY o.customer_id
    ) AS cohort_month,
    ROW_NUMBER() OVER (
      PARTITION BY o.customer_id
      ORDER BY o.created_at ASC, o.id ASC
    ) AS order_seq,
    MIN(o.created_at) OVER (PARTITION BY o.customer_id) AS first_order_at
  FROM orders o
  WHERE o.status = 'delivered'
),
customer_retention AS (
  SELECT
    cohort_month,
    customer_id,
    MAX(CASE WHEN order_seq > 1 THEN 1 ELSE 0 END) AS is_retained,
    MIN(CASE WHEN order_seq = 2
      THEN EXTRACT(EPOCH FROM (created_at - first_order_at)) / 86400.0
    END) AS days_to_second_order
  FROM delivered_orders
  GROUP BY cohort_month, customer_id
)
SELECT
  TO_CHAR(cohort_month, 'YYYY-MM') AS cohort_month,
  COUNT(*)::int AS cohort_customers,
  SUM(is_retained)::int AS retained_customers,
  ROUND((SUM(is_retained)::numeric / COUNT(*)) * 100, 2) AS retention_rate_pct,
  ROUND(AVG(days_to_second_order)::numeric, 2) AS avg_days_to_second_order
FROM customer_retention
WHERE cohort_month >= DATE_TRUNC('month', $1 AT TIME ZONE 'UTC')
  AND cohort_month < DATE_TRUNC('month', $2 AT TIME ZONE 'UTC')
GROUP BY cohort_month
ORDER BY cohort_month ASC
```

**Логіка:** дві CTE. Перша розкладає delivered-замовлення window-функціями:
`MIN(DATE_TRUNC ...) OVER (PARTITION BY customer)` — місяць першого
замовлення клієнта, тобто його когорта. Критично: нумерація йде по ВСІХ
delivered-замовленнях без датового вікна — когорта це місяць першого
замовлення ВЗАГАЛІ, інакше клієнт із давнім першим замовленням і повторним
усередині вікна рахувався б «новим» клієнтом вікна (inc-014). Вікно
[from, to) фільтрує лише те, які когорти потрапляють у звіт, у фінальній
агрегації; `ROW_NUMBER` нумерує замовлення
клієнта в хронології (id як tiebreaker); окремо пам'ятаємо час першого.
UTC-бакет явно через `AT TIME ZONE 'UTC'`, бо інакше результат залежить
від session-timezone сервера — відтворюваність важливіша за локальну
красивість. Друга CTE згортає до рівня клієнта: чи був повторний
(order_seq > 1) і за скільки днів прийшов другий (різниця епох у секундах,
діленням у дні). Фінал агрегує когорти: відсоток retained і середній час
повторного замовлення.

**Приклад виводу:** когорта `2026-01` з трьома клієнтами, двоє повернулись
— retention 66.67%, середній час до другого замовлення ~20 днів.

**Чому це складний запит по методичці:** CTE × 2, window functions
(MIN OVER, ROW_NUMBER), умовна агрегація CASE в MAX/MIN, EXTRACT/EPOCH
арифметика дат — повний набір.

## Q7 — M6: ризик вичерпання запасів страв

Бізнес-питання: які доступні страви активних ресторанів потребують поповнення запасу за поточної швидкості продажів? Реалізація: `queryStockRisk` у `src/repositories/catalog-repository.ts`. CTE агрегує delivered orders за останні 30 днів за `created_at` (proxy дати продажу). LEFT JOIN включає страви без продажів; `NULLIF` захищає від ділення на нуль. Наприклад, 10 проданих порцій за 30 днів і запас 5 дають 15 днів покриття (`at_risk`). SQL, категорії ризику та приклади API описано в [m6-catalog.md](m6-catalog.md).

**Приклад виводу** (`GET /api/analytics/stock-risk?days=7`, демо-дані):

| dish_id | dish_name | stock_count | sold_30d | avg_daily_sales | days_of_stock | risk |
|---------|-----------|-------------|----------|-----------------|---------------|------|
| 13 | Margherita | 28 | 0 | 0 | null | no_recent_sales |
| 14 | Quattro Formaggi | 25 | 0 | 0 | null | no_recent_sales |

На демо-даних продажі старші за вікно, тому ризик `no_recent_sales`;
після checkout-ів у вікні з'являються рівні `ok` / `low` / `critical`.
