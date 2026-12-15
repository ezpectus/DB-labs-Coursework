# Навантажувальне тестування (big-data стенд)

Інженерний стенд для перевірки системи під навантаженням на великому
обсязі даних — понад вимоги методички.

## Склад

- `seed-load.sql` — bulk-наповнення окремої бази `fooddelivery_loadtest`:
  10 000 клієнтів, 60 ресторанів, 1200 страв, 30 000 замовлень,
  60 000 позицій — за ~1.5 секунди через `generate_series`
- `drive.ts` — драйвер навантаження: цільовий профіль ~100 RPS,
  змішаний трафік (90% читання, 10% checkout-записи), keep-alive
- `check-invariants.sql` — SQL-перевірки інваріантів після прогону:
  від'ємні залишки, розбіжності сум, порожні замовлення, дублікати
  позицій, карткові замовлення без платежу

## Виміряний результат (14.12.2026)

60-секундний прогін: 5520 запитів, ~92 RPS досягнуто,
латентність p50 = 4.3ms, p95 = 19ms, p99 = 24.2ms, max = 28.8ms,
нуль відповідей 5xx, усі інваріанти консистентності — нульові.

## Запуск

```bash
# 1. створити базу й накатати міграції
docker exec fooddelivery-db psql -U postgres -c "CREATE DATABASE fooddelivery_loadtest"
DATABASE_URL=postgresql://postgres:postgres@localhost:5433/fooddelivery_loadtest npx prisma migrate deploy

# 2. bulk-seed
docker exec -i fooddelivery-db psql -U postgres -d fooddelivery_loadtest < scripts/loadtest/seed-load.sql

# 3. підняти другий інстанс app на цій базі (порт 3001) і запустити драйвер
npx tsx scripts/loadtest/drive.ts

# 4. інваріанти після прогону
docker exec -i fooddelivery-db psql -U postgres -d fooddelivery_loadtest < scripts/loadtest/check-invariants.sql
```
