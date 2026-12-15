# M1 — base service contracts

M1 is the base layer other packages build on: checkout, courier assignment, customer soft-delete, menu and order-history queries, Q1 revenue analytics. HTTP routing exists on top of these contracts (`src/http/routes.ts`); as of 14.12 all seven packages M1-M7 are integrated with full HTTP wiring. All contracts below are verified by integration tests on PostgreSQL (`npm test` — unit + integration, all green; 118 integration tests total across packages).

## Checkout contract

`checkoutOrder` accepts an existing customer, one restaurant, a delivery address, a payment method (`card` or `cash`), and one or more distinct dishes with positive integer quantities.

- The restaurant and dishes must exist; dishes must be available and belong to that restaurant.
- The current dish price is stored as `order_items.unit_price`; the total uses PostgreSQL `NUMERIC`.
- The transaction creates the order and items, creates a pending database payment for card orders, then decrements stock with a conditional update requiring enough stock.
- If any stock update affects no row, `INSUFFICIENT_STOCK` aborts the transaction. Cash checkout stores the method on the order and leaves payment settlement for M5.
- No external payment provider is called.

## Files in this slice

Each hand-written source/test/schema file has an `Owner` and `Files` header.
The directories reflect only the required responsibilities: input/error
handling, Prisma access, transaction orchestration, tests, and migrations.
The HTTP layer (`src/http/`) is a thin routing shell over the services —
it carries no business logic.

- Domain: `src/domain/app-error.ts`, `src/domain/order-input.ts`
- Data/service: `src/repositories/db.ts`,
  `src/repositories/checkout-repository.ts`,
  `src/services/checkout-service.ts`
- Tests: `test/unit/order-input.test.ts`,
  `test/integration/checkout-success.test.ts`
- Database: `prisma/schema.prisma`,
  `prisma/migrations/20261203210000_m1_checkout/migration.sql`,
  `prisma/migrations/migration_lock.toml`
- Test safety/tooling: `scripts/migrate-test-db.ts`,
  `vitest.config.mts`, `package.json`, `package-lock.json`, `tsconfig.json`
- Public task docs: `docs/m1-checkout.md`, `docs/task-board.md`

## Verification

Use a PostgreSQL database whose name ends in `_test`; the migration helper refuses other database names.

```bash
npm ci
npm run typecheck
npm run test:unit
npm run db:test:migrate
npm run test:integration
```

The success integration test checks the order total, price snapshots, card payment, and every stock decrement. The failure test makes an earlier stock decrement succeed before a later one fails, then asserts no order, items, or payment remain and all stock is unchanged. Both integration tests run against `fooddelivery_test` in Docker and pass; migrations are applied by `npm run db:test:migrate`.

## Courier assignment contract

`assignCourier({ orderId, courierId })` assigns an active courier to an order.

- The courier must exist and be active; otherwise `COURIER_NOT_FOUND` (404).
- Assignment is a single conditional update: `UPDATE orders SET courier_id WHERE id AND courier_id IS NULL`. Exactly one of two concurrent assignments wins; the loser gets `ORDER_ALREADY_ASSIGNED` (409) — proven by the race test.
- A missing order yields `ORDER_NOT_FOUND` (404). Deleting a courier later does not delete orders (`ON DELETE SET NULL`).

## Customer soft-delete contract

`deleteCustomer({ customerId })` sets `customers.deleted_at` — the row and its full order history stay in the database.

- Soft-deleted customers cannot checkout: they surface as `CUSTOMER_NOT_FOUND` (404), same as nonexistent ones.
- Repeated delete yields `CUSTOMER_ALREADY_DELETED` (409); nonexistent id yields 404.
- History queries still return the customer's past orders.

## Menu contract

`getRestaurantMenu({ restaurantId, categoryId? })` returns the restaurant's available dishes with category names.

- Only `is_available` dishes are listed; the category join is a LEFT JOIN — uncategorized dishes appear with `category: null`.
- Optional `categoryId` filters to one category. Missing/inactive restaurant yields `RESTAURANT_NOT_FOUND` (404).

## Order history contract

`getOrderHistory({ customerId, page?, limit? })` returns a paginated page of the customer's orders, newest first.

- Defaults `page=1, limit=20`, maximum limit 50. Sorting `created_at DESC, id DESC` — the id tiebreaker keeps pages stable.
- Response carries `total` for page counting; restaurant name is joined in. Order composition detail belongs to M7, not here.

## Shared composition (refactored for M4, 11.12)

When M4 needed checkout inside its own registration flow, the checkout
transaction body was extracted into `checkoutInTransaction(tx, input)` —
verbatim, no semantic change. This is the composition pattern: the
transaction-scoped core is exported so another service can embed checkout
inside ITS OWN transaction atomically (register customer + first order in
one commit). The public `checkoutOrder` still parses input and wraps the
core in `$transaction` — for callers that only need checkout alone.

Why this matters: the alternative is copying checkout logic into the
consumer, which drifts. With the extracted core there is exactly one
implementation of stock decrement, pricing and rollback — whoever calls
it. If asked why the checkout code looks split in two: the split is the
seam where transactions compose, not duplication.

Validation followed the same shape: `parseCheckoutDetails` validates
everything except `customerId` (the M4 registration supplies that id
itself, from the row it just inserted), and `parseCheckoutInput` is now
just `customerId` + the details. The small helpers `isRecord` /
`positiveInteger` moved to `order-input.ts` as the single shared home —
`positiveInteger` also gained an INT4 upper bound in the same pass.

## Shared conventions

- Input validation lives in `src/domain/`: machine-readable error codes (`INVALID_*` for input, domain codes otherwise) with HTTP-ish status numbers on `AppError`.
- Money is `NUMERIC` / Prisma `Decimal` end to end — never floating point.
- Race invariants use conditional updates inside transactions, never read-modify-write.
