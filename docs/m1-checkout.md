# M1 — Multi-item checkout

Only the M1 checkout transaction and its stock rollback evidence are in scope. Courier assignment, customer soft-delete, menu/history queries, Q1 analytics, HTTP routing, seed data, and other packages remain out of scope.

## Contract

`checkoutOrder` accepts an existing customer, one restaurant, a delivery address, a payment method (`card` or `cash`), and one or more distinct dishes with positive integer quantities.

- The restaurant and dishes must exist; dishes must be available and belong to that restaurant.
- The current dish price is stored as `order_items.unit_price`; the total uses PostgreSQL `NUMERIC`.
- The transaction creates the order and items, creates a pending database payment for card orders, then decrements stock with a conditional update requiring enough stock.
- If any stock update affects no row, `INSUFFICIENT_STOCK` aborts the transaction. Cash checkout stores the method on the order and leaves payment settlement for M5.
- No external payment provider is called.

## Verification

Use a PostgreSQL database whose name ends in `_test`; the migration helper refuses other database names.

```bash
npm ci
npm run typecheck
npm run test:unit
npm run db:test:migrate
npm run test:integration
```

The success integration test checks the order total, price snapshots, card payment, and every stock decrement. The failure test makes an earlier stock decrement succeed before a later one fails, then asserts no order, items, or payment remain and all stock is unchanged. Both integration tests are currently skipped because `TEST_DATABASE_URL` is unset. No migration has been applied.
