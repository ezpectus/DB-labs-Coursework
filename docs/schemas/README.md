# Schema snapshots

Історія розвитку схеми БД у датованих снапшотах. Кожен снапшот — пара
файлів: `schema-YYYY-MM-DD.mmd` (mermaid source) + `.png` (render).

Новий снапшот робиться при кожній зміні схеми (нова міграція, нові
колонки/таблиці): витягнути mermaid-блок з `docs/schema.md`, зберегти
з поточною датою, відрендерити PNG.

Рендер: `mmdc -i schema-YYYY-MM-DD.mmd -o schema-YYYY-MM-DD.png -b white`

## Snapshots

- `schema-2026-12-06` — стан після M1+M7: 8 таблиць, orders.updated_at
  для optimistic lock, payments FK,UK на order_id
- `schema-2026-12-13` — структура таблиць незмінна з 06.12; дельта тижня —
  вирівнювання CHECK `orders_status_valid` з канонічною машиною статусів
  (прибрано реліковий `cooking`). Снапшот зафіксовано для сліду аудиту
