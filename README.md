# Miska — курсова робота з дисципліни «Бази даних»

Backend-система доставки їжі: ресторани, меню, замовлення, платежі,
доставка та аналітичні SQL-запити. Backend-only — REST API, без
customer-facing frontend. Ціна страви в позиції замовлення зберігається
як snapshot на момент покупки.

## Стек і чому

Стек заданий викладачем: **TypeScript + Prisma 6 + PostgreSQL 17 +
Vitest + Docker Compose**.

- **PostgreSQL** — предмет курсу: схема, транзакції, констрейнти, аналітичний SQL
- **Prisma** — схема БД і міграції як код, типізований доступ, explicit `$transaction`
- **TypeScript** — типізований backend (service layer із транзакційними сценаріями)
- **Vitest** — unit-тести логіки та integration-тести проти реальної БД
- **Docker Compose** — локальне середовище postgres + app

## Поточний стан

У спільній інтеграційній гілці `feat-dev` змерджено всі сім пакетів:

- **M1** — checkout-транзакція зі списанням stock і повним rollback,
  race-safe призначення кур'єра, soft-delete клієнта, меню, пагінована
  історія замовлень, аналітика доходу Q1.
- **M5** — життєвий цикл платежів: batch settlement готівкових
  COD-замовлень, refund, видалення застарілих pending, запити оплат,
  аналітика середнього чека Q5.
- **M6** — каталог: створення категорії зі стравами одним batch,
  умовне оновлення ціни/stock, деактивація без втрати історії,
  пошук і пагіноване меню, аналітика ризику вичерпання запасів Q7.
- **M4** — клієнтський контур: реєстрація з першим замовленням,
  умовна зміна контакту, видалення скасованого неоплаченого
  замовлення з поверненням stock, активні клієнти за датою,
  пагінована історія по ресторану, LTV-аналітика Q4.
- **M3** — кур'єри та доставка: batch-onboarding з відкатом,
  канонічна машина статусів замовлення, race-safe переходи,
  soft-delete кур'єра зі збереженням історії, аналітика доставок Q3.
- **M7** — повторне замовлення, update/delete позицій з optimistic
  locking, retention-аналітика Q6 — повний цикл із HTTP-ендпоінтами.
- **M2** — ресторани: атомарне створення зі стартовим меню одним batch,
  optimistic locking профілю через expected-значення без колонки версії,
  деактивація зі збереженням історії, список за кухнею з пагінацією
  та ILIKE-екрануванням, фільтроване меню, аналітика топ-страв Q2.

HTTP API працює: REST endpoints + Swagger UI на `/docs` поверх сервісного
шару. Unit + integration тести зелені на ізольованій `fooddelivery_test`
БД (файли тестів запускаються послідовно). Як проєкт зібраний і чому
саме так — [`docs/architecture.md`](docs/architecture.md). Контракти
базового шару — [`docs/m1-checkout.md`](docs/m1-checkout.md).

## Приклади використання API

Базовий URL — `http://localhost:3000/api`. Checkout з кількома позиціями
однією транзакцією:

```bash
curl -X POST http://localhost:3000/api/orders \
  -H "content-type: application/json" \
  -d '{"customerId": 1, "restaurantId": 2, "deliveryAddress": "Khreshchatyk 1",
       "paymentMethod": "cash", "items": [{"dishId": 22, "quantity": 2}]}'
```

Аналітика — топ страв категорії за продажами (Q2):

```bash
curl "http://localhost:3000/api/analytics/top-dishes?categoryId=13&limit=3"
```

Повний інтерактивний каталог усіх ендпоінтів — Swagger UI на `/docs`,
покроковий демо-сценарій із гонками і відмовами — [`docs/demo.md`](docs/demo.md).
Демо-дані наповнюються скриптом `npm run db:seed` (див. `scripts/seed.ts`).

## Як розподілена робота

За методичкою на кожного учасника: 1 create + 1 update + 1 delete +
2 select + 1 analytic query. Усі сім пакетів M1-M7 виконані; хто що
зробив — у [`CONTRIBUTIONS.md`](CONTRIBUTIONS.md), стан і приймальні
прогони — на дошці [`docs/task-board.md`](docs/task-board.md).

Демо-шлях захисту: Swagger UI для інтерактивних REST-викликів,
Postman для повторюваних і конкурентних запитів, pgAdmin для перевірки
стану БД та аналітичного SQL.

## Як тестуємо

```bash
npm ci
npm run typecheck      # типи
npm run test:unit      # unit-тести без БД
npm run build          # компіляція
```

Для integration-тестів потрібна ізольована PostgreSQL база з іменем,
що закінчується на `_test`. Найшвидше підняти її в Docker:

```bash
docker compose up -d   # PostgreSQL 17 + API: усе піднімається однією командою
```

API одразу на `http://localhost:3000/api` (Swagger UI — `/docs`), міграції
накатуються автоматично при старті контейнера. Для локальної розробки поза
docker:

```bash
cp .env.example .env   # обидва URL уже вказують на контейнер
npm ci
npm run db:test:migrate
npm test               # unit + integration на fooddelivery_test, усі зелені
npm start              # API з хоста, якщо потрібен hot-reload
```

Запуск API локально:

```bash
npm start            # http://localhost:3000/api, Swagger UI на /docs
```

Після кожного `git pull` — одна команда перевіряє все середовище:

```bash
npm run verify:env
```

Вона перевіряє node, docker-контейнер і головне — чи не відстала схема
ОБОХ баз (dev і test) від коду. Міграції не перезаписують дані, а лише
докочують структуру: якщо база вже створена і наповнена, скрипт скаже
якою командою оновитись без втрат. Це відповідь на «у мене не працює»
до того, як воно трапиться, — і гарантія, що в усієї команди поведінка
застосунку однакова.

Integration tests виконуються послідовно на спільній тестовій БД
(прапор `--no-file-parallelism` у npm-скрипті — однойменна опція конфіга
у vitest 5.1.2 не діє) — паралельний запуск дає перехресне забруднення
фікстур. Важливо і те, що тестову БД не можна ділити між двома
одночасними прогонами: серіалізація всередині одного процесу не рятує
від чужого процесу (inc-018).

Integration tests для всіх DB-операцій, результатів аналітики, помилок
і rollback — вимога методички. Тести, що не запускались, не вважаються
пройденими.

## Склад команди

| Учасник | GitHub-профіль |
|---------|----------------|
| Степаненко Денис (ІМ-051), тимлід | [@ezpectus](https://github.com/ezpectus) |
| kqbhopperR1 | [@2YGitLeader](https://github.com/2YGitLeader) |
| Oleksii | [@Jutsu78](https://github.com/Jutsu78) |
| Kyrylo | [@kirgafan](https://github.com/kirgafan) |
| Andrey Konkus | [@konkusandrey-gif](https://github.com/konkusandrey-gif) |
| Oleksandr-C-S | [@Oleksandr-C-S](https://github.com/Oleksandr-C-S) |
| sanyalovemoney | [@sanyalovemoney](https://github.com/sanyalovemoney) |

## Документація

| Файл | Що читати |
|------|-----------|
| [`docs/requirements.md`](docs/requirements.md) | Офіційні вимоги курсу (методичка) |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | Як працює команда: гілки, комміти, PR, міграції |
| [`docs/canons.md`](docs/canons.md) | Правила проєкту для схеми БД та SQL |
| [`docs/task-board.md`](docs/task-board.md) | Дошка задач M1-M7 з чекбоксами й станом |
| [`docs/team-work-plan.md`](docs/team-work-plan.md) | Пакети, власники та графік |
| [`docs/m1-checkout.md`](docs/m1-checkout.md) | Контракт checkout-транзакції |
| [`docs/m2-restaurants.md`](docs/m2-restaurants.md) | Ресторан: створення з меню, конкурентно-безпечний профіль, деактивація, каталожні SELECT-и, Q2 |
| [`docs/m3-delivery.md`](docs/m3-delivery.md) | Кур'єри, машина статусів замовлення, batch-онбординг, Q3 |
| [`docs/m6-catalog.md`](docs/m6-catalog.md) | Категорії й життєвий цикл страв, пошук, Q7 stock-risk |
| [`docs/m5-payments.md`](docs/m5-payments.md) | Платежі: batch settlement, refund-гонки, pending-прибирання, Q5 |
| [`docs/m7-order-items.md`](docs/m7-order-items.md) | Редагування позицій з optimistic lock, reorder за поточними цінами, Q6 retention |
| [`docs/m4-customers.md`](docs/m4-customers.md) | Реєстрація клієнта з першим замовленням, зміна телефону, видалення замовлення з поверненням страв у запас і LTV |
| [`docs/labs-mapping.md`](docs/labs-mapping.md) | Як концепції лабораторних 1-6 застосовані в курсовій |

Повний демо-сценарій: [docs/demo.md](docs/demo.md).
