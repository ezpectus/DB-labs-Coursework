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

Реалізовано **M1.1 checkout**: multi-item checkout-транзакція зі списанням
stock, success і rollback тести (`1774a88`, `d696bbf`). Unit-тести й
typecheck проходять; PostgreSQL integration tests ще не прогнані —
немає ізольованої `_test` БД.

HTTP API, Compose, seed і Swagger UI ще не додані. Деталі зрізу —
[`docs/m1-checkout.md`](docs/m1-checkout.md).

## Що буде далі

За методичкою на кожного учасника: 1 create + 1 update + 1 delete +
2 select + 1 analytic query. Розподіл по пакетах M1-M7, стан виконання
й відкриті пункти — на дошці [`docs/task-board.md`](docs/task-board.md).

Цільовий демо-шлях: Swagger UI для інтерактивних REST-викликів,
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
npm test               # 55/55: unit + integration на fooddelivery_test
npm start              # API з хоста, якщо потрібен hot-reload
```

Запуск API локально:

```bash
npm start            # http://localhost:3000/api, Swagger UI на /docs
```

Integration tests виконуються послідовно на спільній тестовій БД
(`fileParallelism: false` у `vitest.config.mts`) — паралельний запуск
дає перехресне забруднення фікстур.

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

Повний демо-сценарій: [docs/demo.md](docs/demo.md).
