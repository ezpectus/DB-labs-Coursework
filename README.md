# Miska — курсова робота з дисципліни «Бази даних»

## Поточний стан live-репозиторію

Зараз реалізований тільки M1.1 checkout data/service slice: multi-item
checkout, транзакційне списання stock і success/rollback test cases. Коміти:
`1774a88` та `d696bbf`. Власник приймає результат за замовчуванням, якщо
не просить виправлень. Технічний статус — `DB-UNVERIFIED`: unit-тести й
typecheck проходять, але обидва PostgreSQL integration tests пропущені без
ізольованої `_test` БД; міграцію наживо не застосовували.

Поки немає HTTP API, Docker Compose, seed, Swagger UI, courier assignment,
customer soft-delete, menu/history queries чи аналітики. Деталі активного
зрізу — [`docs/m1-checkout.md`](docs/m1-checkout.md).

## Цільове бачення (ще не реалізовано)

Miska має стати backend-only системою доставки їжі з REST API, ресторанами,
меню, замовленнями, платежами, доставкою та аналітичними SQL-запитами.
Ціна страви в позиції замовлення зберігатиметься як snapshot на момент
покупки. Це цільове бачення, а не опис поточного функціоналу.

## Запропонований склад (ще не затверджений лектором)

| Учасник | GitHub-профіль |
|---------|----------------|
| Степаненко Денис (ІМ-051), тимлід | [@ezpectus](https://github.com/ezpectus) |
| kqbhopperR1 | [@2YGitLeader](https://github.com/2YGitLeader) |
| Oleksii | [@Jutsu78](https://github.com/Jutsu78) |
| Kyrylo | [@kirgafan](https://github.com/kirgafan) |
| Andrey Konkus | [@konkusandrey-gif](https://github.com/konkusandrey-gif) |
| Oleksandr-C-S | [@Oleksandr-C-S](https://github.com/Oleksandr-C-S) |
| sanyalovemoney | [@sanyalovemoney](https://github.com/sanyalovemoney) |

## Стек

- **Node.js + TypeScript**, **Prisma 6**, **PostgreSQL 17**, **Vitest** —
  присутні в поточному checkout slice.
- **Docker Compose** — цільове локальне середовище, ще не додане.

## Цільовий план демонстрації (ще не готовий)

- **Swagger UI / OpenAPI** — планований інтерактивний клієнт після появи
  HTTP API; у live-репозиторії його ще немає.
- **Postman** — повторювані та конкурентні запити для демонстрації race.
- **pgAdmin** — перевірити PostgreSQL і виконати аналітичний SQL після
  реалізації відповідних сценаріїв.

## Документація

| Файл | Що це |
|------|-------|
| [`docs/requirements.md`](docs/requirements.md) | Офіційні вимоги курсу (методичка) |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | Як працює команда: гілки, комміти, PR, міграції |
| [`docs/canons.md`](docs/canons.md) | Правила проєкту для схеми БД та SQL |
| [`docs/team-work-plan.md`](docs/team-work-plan.md) | Чернетка M1-M7, запропоновані пакети та цільовий графік |
| [`docs/task-board.md`](docs/task-board.md) | Спільна чернеткова дошка задач M1-M7 з чекбоксами |
