# Схема бази даних

> Актуально станом на 13.12.2026 (міграція 3/3: вирівнювання CHECK
> статусів з канонічною машиною). Попередній снапшот — 06.12.

PostgreSQL 17, вісім пов'язаних таблиць. Міграції — `prisma/migrations/`,
накатуються `prisma migrate deploy` (у docker-entrypoint автоматично).

## ER-діаграма

> Датовані снапшоти цієї діаграми (mmd + png): `docs/schemas/`

```mermaid
erDiagram
    customers ||--o{ orders : places
    restaurants ||--o{ orders : fulfills
    restaurants ||--o{ dishes : offers
    couriers ||--o{ orders : delivers
    dish_categories ||--o{ dishes : groups
    orders ||--|{ order_items : contains
    dishes ||--o{ order_items : "ordered as"
    orders ||--o| payments : "paid by"

    customers {
        int id PK
        varchar full_name
        varchar email UK
        varchar phone
        timestamptz created_at
        timestamptz deleted_at
    }
    restaurants {
        int id PK
        varchar name
        varchar city
        varchar cuisine_type
        boolean is_active
        timestamptz created_at
    }
    dish_categories {
        int id PK
        varchar name UK
    }
    dishes {
        int id PK
        int restaurant_id FK
        int category_id FK
        varchar name
        numeric price
        int stock_count
        boolean is_available
    }
    couriers {
        int id PK
        varchar full_name
        varchar phone UK
        varchar vehicle_type
        boolean is_active
    }
    orders {
        int id PK
        int customer_id FK
        int restaurant_id FK
        int courier_id FK
        varchar status
        varchar payment_method
        numeric total_amount
        varchar delivery_address
        timestamptz created_at
        timestamptz updated_at
    }
    order_items {
        int order_id PK,FK
        int dish_id PK,FK
        int quantity
        numeric unit_price
    }
    payments {
        int id PK
        int order_id FK, UK
        numeric amount
        varchar method
        varchar status
        timestamptz created_at
    }
```

## Таблиці

### customers — клієнти

| Колонка | Тип | Обмеження |
|---|---|---|
| id | serial | PK |
| full_name | varchar(120) | not null |
| email | varchar(255) | unique, not null |
| phone | varchar(40) | nullable |
| created_at | timestamptz | default now() |
| deleted_at | timestamptz | nullable — прапорець soft delete |

`deleted_at` — це і є soft delete: рядок не видаляється, клієнт з
не-null `deleted_at` не може оформити замовлення (checkout повертає
`CUSTOMER_NOT_FOUND`), а вся його історія лишається в `orders`.

### restaurants — ресторани

| Колонка | Тип | Обмеження |
|---|---|---|
| id | serial | PK |
| name | varchar(120) | not null |
| city | varchar(100) | not null |
| cuisine_type | varchar(50) | nullable |
| is_active | boolean | default true |
| created_at | timestamptz | default now() |

Неактивний ресторан поводиться як неіснуючий: меню і checkout дають 404.

### dish_categories — глобальні категорії страв

| Колонка | Тип | Обмеження |
|---|---|---|
| id | serial | PK |
| name | varchar(50) | unique, not null |

Категорії глобальні (Pizza, Sushi, Drinks...), а не per-ресторан — так
аналитика по категоріях може зрізати всіх ресторанів разом.

### dishes — страви

| Колонка | Тип | Обмеження |
|---|---|---|
| id | serial | PK |
| restaurant_id | int | FK restaurants, ON DELETE RESTRICT |
| category_id | int | nullable, FK dish_categories, ON DELETE SET NULL |
| name | varchar(120) | not null |
| price | numeric(10,2) | not null, CHECK price > 0 |
| stock_count | int | default 0, CHECK >= 0 |
| is_available | boolean | default true |

Індекси: `dishes_restaurant_idx` (restaurant_id), `dishes_category_idx`
(category_id). Видалення категорії не чіпає страви — `category_id`
просто стає null, тому в меню джойн лівий і страва може прийти з
`category: null`. Ресторан видалити не можна, якщо в нього є страви
(RESTRICT) — спочатку треба розібратись зі стравами, це свідоме.

### couriers — кур'єри

| Колонка | Тип | Обмеження |
|---|---|---|
| id | serial | PK |
| full_name | varchar(120) | not null |
| phone | varchar(20) | unique, not null |
| vehicle_type | varchar(20) | CHECK in ('bike','scooter','car') |
| is_active | boolean | default true |

### orders — замовлення

| Колонка | Тип | Обмеження |
|---|---|---|
| id | serial | PK |
| customer_id | int | FK customers, ON DELETE RESTRICT |
| restaurant_id | int | FK restaurants, ON DELETE RESTRICT |
| courier_id | int | nullable, FK couriers, ON DELETE SET NULL |
| status | varchar(20) | default 'created', CHECK `orders_status_valid` |

**Канонічна машина статусів** (джерело правди — `src/domain/order-status.ts`,
у базі дзеркалиться CHECK-констрейнтом, вирівняні міграцією 13.12 після
інциденту дрейфу з реліковим `cooking`):

```
created → confirmed → on_the_way → delivered
created/confirmed → cancelled
```

Переходи виконуються лише умовним UPDATE з `expectedStatus` у WHERE —
тому гонка confirm-vs-cancel дає рівно одного переможця, а програвший
отримує чесний 409 STALE_ORDER_STATUS, не перезапис чужого рішення.
| payment_method | varchar(20) | not null ('cash'/'card') |
| total_amount | numeric(10,2) | not null |
| delivery_address | varchar(255) | not null |
| created_at | timestamptz | default now() |
| updated_at | timestamptz | default now(), оновлюється Prisma |

Індекси: композитний `(customer_id, created_at)` — під пагіновану
історію замовлень (він же замінив собою одиночний індекс по customer_id —
два пересічні індекси не тримаємо); `orders_status_idx` — під вибірку
замовлень у статусі «чекає кур'єра».

По FK-діях тут основна думка всієї схеми: клієнта й ресторан видаляти
не можна, якщо є замовлення (RESTRICT — замовлення це історія, вона не
видаляється разом з довідником), а кур'єра можна — тоді в замовленнях
просто стає `courier_id = null`, замовлення не пропадають.

### order_items — позиції замовлення

| Колонка | Тип | Обмеження |
|---|---|---|
| order_id | int | PK + FK orders, ON DELETE CASCADE |
| dish_id | int | PK + FK dishes, ON DELETE RESTRICT |
| quantity | int | CHECK > 0 |
| unit_price | numeric(10,2) | not null |

Композитний PK `(order_id, dish_id)` — одна страва один раз у замовленні,
кількість у quantity. `unit_price` — ціна на момент замовлення: страва
може подорожчати потім, а в історичному замовленні ціна лишається та,
за якою купили. CASCADE на замовлення — позиції не живуть без голови.

### payments — платежі

| Колонка | Тип | Обмеження |
|---|---|---|
| id | serial | PK |
| order_id | int | unique, FK orders, ON DELETE RESTRICT |
| amount | numeric(10,2) | not null |
| method | varchar(20) | not null |
| status | varchar(20) | default 'pending' |
| created_at | timestamptz | default now() |

`order_id` unique — один платіж на замовлення. Момент створення залежить
від метода: для card-замовлень платіж створюється ще в checkout у статусі
pending; для cash — пізніше, коли batch settlement закриває delivered
COD-замовлення, і одразу в статусі paid (пакет M5). Тобто відсутність
платежу в cash-замовлення означає «кур'єр ще не здав виручку», а не
«оплата не передбачена».

## Рішення дизайну (що питатимуть на захисті)

- **SERIAL замість UUID** — свідоме відхилення від початкового канону:
  одноінстансна PostgreSQL для курсової, розподіленої генерації id не
  буде, SERIAL простіший і читабельніший у демо. Записано в canons.
- **numeric(10,2) для грошей, ніколи float** — float дає бінарне
  округлення (0.1+0.2 != 0.3), гроші так не рахують. У коді — Prisma
  Decimal, сумування без втрат.
- **timestamptz скрізь** — час з зоною, а не naive timestamp; UTC-бакети
  в аналитиці явно через `AT TIME ZONE 'UTC'`.
- **Залишки знімаються умовним UPDATE** (`stock_count >= ?` у WHERE), а не
  read-modify-write — тому два конкурентні checkout не загонять сток
  у мінус навіть без всяких локів застосунка.
- **Призначення кур'єра — теж умовний UPDATE** (`courier_id IS NULL` у
  WHERE): один запит атомарно перевіряє і встановлює. Гонка двох
  призначень доведена тестом — виграє рівно одне.
- **soft delete тільки для клієнта** — у решти довідників історичні
  замовлення тримає RESTRICT, а клієнт просився «видалятись» без втрати
  історії — тому окрема колонка.
- **Нормалізація 3NF**: ціни/кількості/суми не дублюються де не треба,
  крім свідомої денормалізації `unit_price` у позиціях — це не дубль,
  а історичний факт.
