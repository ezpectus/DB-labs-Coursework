# Miska — курсова робота з дисципліни «Бази даних»

Backend-система доставки їжі: ресторани, меню, замовлення, платежі,
доставка та аналітичні SQL-запити. Backend-only — REST API, без
customer-facing frontend. Ціна страви в позиції замовлення зберігається
як snapshot на момент покупки.

Повний цикл замовлення — від створення ресторана зі стартовим меню до
settlement платежів і retention-аналітики — реалізований сьома пакетами
M1-M7. Ключова інженерна тема проєкту — конкурентна безпека: умовні
UPDATE-и з очікуваним станом замість read-modify-write, транзакції
«все або нічого», optimistic locking без колонок версій. Усе це
перевіряється race-тестами на живій PostgreSQL, а не словами.

## Стек і чому

Стек заданий викладачем: **TypeScript + Prisma 6 + PostgreSQL 17 +
Vitest + Docker Compose**.

- **PostgreSQL** — предмет курсу: схема, транзакції, констрейнти, аналітичний SQL
- **Prisma** — схема БД і міграції як код, типізований доступ, explicit `$transaction`
- **TypeScript** — типізований backend (service layer із транзакційними сценаріями)
- **Vitest** — unit-тести логіки та integration-тести проти реальної БД
- **Docker Compose** — локальне середовище postgres + app

## Склад команди

| Учасник | GitHub-профіль |
|---------|----------------|
| Степаненко Денис (ІМ-051), тимлід | [@ezpectus](https://github.com/ezpectus) |
| Шершньов Кирилло (ІМ-051) | [@2YGitLeader](https://github.com/2YGitLeader) |
| Тараєв Олексій (ІМ-051) | [@Jutsu78](https://github.com/Jutsu78) |
| Кузнецов Кирилл (ІМ-051) | [@kirgafan](https://github.com/kirgafan) |
| Конкус Андрій (ІМ-051) | [@konkusandrey-gif](https://github.com/konkusandrey-gif) |
| Чакун Олександр (ІМ-051) | [@Oleksandr-C-S](https://github.com/Oleksandr-C-S) |
| Машута Олександр (ІМ-051) | [@sanyalovemoney](https://github.com/sanyalovemoney) |

## Документація

| Файл | Що читати |
|------|-----------|
| [`docs/requirements.md`](docs/requirements.md) | Офіційні вимоги курсу (методичка) |
| [`CONTRIBUTIONS.md`](CONTRIBUTIONS.md) | Внески кожного учасника по пакетах M1-M7 |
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

Перехід замовлення машиною статусів (created → confirmed → delivering →
delivered; умовний UPDATE з `expectedStatus` — повторний або незаконний
перехід повертає 409 з машиночитаним кодом):

```bash
curl -X PATCH http://localhost:3000/api/orders/12/status   -H "content-type: application/json"   -d '{"status": "confirmed", "expectedStatus": "created"}'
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

## Додаткові функції понад методичний мінімум

Командою домовлено розподіл понад методичний мінімум: Денис
реалізує додаткові інженерні функції, команда окремо займається
тестуванням.

- **Інтерактивна OpenAPI-документація** — Swagger UI на `/docs`, всі
  ендпоінти зі схемами запитів/відповідей і кодами помилок
- **Скрипт самодіагностики `npm run verify:env`** — після `git pull`
  одна команда перевіряє node, docker-контейнер і актуальність схеми
  обох баз; відповідь на «у мене не працює» до того, як воно трапиться
- **Retry-шар інтерактивних транзакцій** — контрольовані повтори при
  таймаутах старту транзакції під конкурентним навантаженням (Prisma
  P2028), чесна 503 після вичерпання бюджету замість зависання
- **Навантажувальний big-data стенд** (гілка `additional-features`,
  `scripts/loadtest/`): seed на 10k клієнтів і 30k замовлень, драйвер
  ~100 RPS, SQL-перевірки інваріантів консистентності. Виміряно на
  60-секундному прогоні: 5520 запитів, p50 = 4.3ms, max = 28.8ms,
  нуль 5xx, усі інваріанти нульові
- **Загартування валідації** — екранування ILIKE-метасимволів, обмеження
  розміру тіла запиту (413), захист від NUL-символів, кепи пагінації,
  машиночитані коди помилок скрізь
- **Демо-наповнення бази** — `npm run db:seed`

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

Запуск API  локально:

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

Integration tests виконуються послідовно  на спільній тестовій  БД
(прапор `--no-file-parallelism` у npm-скрипті — однойменна опція конфіга
у vitest 5.1.2 не діє) — паралельний запуск дає перехресне забруднення
фікстур. Важливо і те, що тестову БД не можна ділити між двома
одночасними прогонами: серіалізація всередині одного процесу не рятує
від чужого процесу (inc-018).

Integration tests для всіх DB-операцій, результатів аналітики, помилок
і rollback — вимога методички. Тести, що не запускались, не вважаються
пройденими.

Станом на захист: **118 integration-тестів (18 файлів) + 55 unit-тестів**,
усе зелене. Окремий клас — race-тести конкурентних операцій: cancel-vs-edit
на одному замовленні, подвійний refund, гонка за останню одиницю stock —
кожен доводить, що переможець рівно один.
