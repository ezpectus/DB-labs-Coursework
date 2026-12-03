# Miska — курсова робота з дисципліни «Бази даних»

## Про проєкт

Miska — backend-система доставки їжі, що з'єднує клієнтів, ресторани
та кур'єрів через REST API. Вона охоплює меню ресторанів, замовлення,
їхні позиції, платежі та доставку.

Ключові сценарії:
- оформлення замовлення з позиціями та атомарним оновленням залишків;
- повний rollback, якщо будь-якої страви недостатньо;
- захист від подвійного призначення кур'єра при паралельних запитах;
- аналітика продажів, популярності страв і роботи кур'єрів.

Ціна страви в позиції замовлення зберігається як знімок на момент
покупки, тому подальше оновлення меню не змінює історію продажів.
Архітектура: REST API → сервісний шар → Prisma → PostgreSQL.

Фронтенд сервісу не розробляємо. План демонстрації наведений нижче.

## Команда

| Учасник | GitHub-профіль |
|---------|----------------|
| Степаненко Денис (ІМ-051), тимлід | [@ezpectus](https://github.com/ezpectus) |
| kqbhopperR1 | [@2YGitLeader](https://github.com/2YGitLeader) |
| Oleksii | [@Jutsu78](https://github.com/Jutsu78) |
| Kyrylo | [@kirgafan](https://github.com/kirgafan) |
| Andrey Konkus | [@konkusandrey-gif](https://github.com/konkusandrey-gif) |
| Oleksandr-C-S | [@Oleksandr-C-S](https://github.com/Oleksandr-C-S) |
| sanyalovemoney | [@sanyalovemoney](https://github.com/sanyalovemoney) |

## Технологічний стек

- **Node.js + TypeScript** — серверна розробка
- **PostgreSQL 17** — реляційна база даних
- **Prisma 6** — ORM, схема та міграції
- **Docker Compose** — локальне середовище бази даних
- **Vitest** — автоматизовані тести

## План демонстрації

- **Swagger UI / OpenAPI** — інтерактивно показати й викликати REST API;
  це інструмент для backend, а не окремий frontend сервісу.
- **Postman** — повторювані та конкурентні запити для демонстрації race.
- **pgAdmin** — перевірити рядки в PostgreSQL і виконати аналітичний SQL.

## Документація

| Файл | Що це |
|------|-------|
| [`docs/requirements.md`](docs/requirements.md) | Офіційні вимоги курсу (методичка) |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | Як працює команда: гілки, комміти, PR, міграції |
| [`docs/canons.md`](docs/canons.md) | Правила проєкту для схеми БД та SQL |
| [`docs/team-work-plan.md`](docs/team-work-plan.md) | Чернетка M1-M7, запропоновані пакети та цільовий графік |
| [`docs/task-board.md`](docs/task-board.md) | Спільна чернеткова дошка задач M1-M7 з чекбоксами |
