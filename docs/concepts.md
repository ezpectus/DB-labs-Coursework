# Concepts — the theory this project runs on

This document is the shared theoretical core behind the implementation.
Each concept is defined, tied to a concrete mechanism in the codebase,
and cross-referenced with the incident that taught it. It exists because
every one of these was learned from a real failure or a real audit
finding — not from a textbook summary.

## 1. Race conditions

A race condition exists whenever the correctness of an operation depends
on the relative timing of concurrent executions. The dangerous property:
the system is correct in every sequential execution and wrong only in
specific interleavings — so races do not show up in ordinary testing.

Taxonomy of what we actually hit:

- **Resource claim races** — two actors claim the same resource (a courier
  taking an order, a payment capture). Cure: the claim must be a single
  atomic conditional write; the loser learns from `count = 0`.
- **Check-then-act races** — read a value, decide, write based on the
  decision; the value changes between read and write. Cure: push the
  check into the write's WHERE clause so decision and write are one
  indivisible statement.
- **Version aliasing races** — the optimistic version comparison cannot
  distinguish "before" from "after" because write precision is not finer
  than comparison precision (inc-008).
- **Startup-exclusion races** — the loser never gets to run at all, not
  because of data but because of driver-level serialization (inc-009).

Methodological lesson: race tests must target the system's hottest path
and its cross-package interleavings, not only per-feature conflicts. Our
first 79 tests covered feature-level races well and missed concurrent
checkout entirely for a week.

## 2. Transaction isolation in PostgreSQL

Postgres default is READ COMMITTED: each statement sees a snapshot taken
at statement start. Consequence: within one transaction, two statements
can see different database states — which is exactly why read-modify-write
logic inside a transaction still races unless the write is conditional.

REPEATABLE READ gives one snapshot for the whole transaction. We use it
deliberately and only where semantics require a stable view across
multiple statements: paginated order history (the page composition must
not shift while counting) and the awaiting-courier list. Everywhere else
the default is correct *because* writes are conditional — isolation
levels are not a substitute for atomic write design.

## 3. Optimistic concurrency via conditional updates

The project's central weapon. Shape:

```sql
UPDATE orders SET status = 'confirmed'
WHERE id = $1 AND status = 'created'   -- the check lives INSIDE the write
```

One statement, one row lock, no transaction needed. The database
serializes competing writers on the row lock; whoever arrives second
re-evaluates the WHERE against the already-updated row and matches zero
rows. The loser is detected by `count = 0` in milliseconds and classified
into a machine-readable error (STALE_ORDER_STATUS 409, not a naked 500).
This pattern is race-free by construction — there is no interleaving in
which both writers observe count = 1, because a row can only match the
precondition once.

Honest cost: the loser does extra work to classify *why* it lost (not
found vs stale vs invariant violation) — deliberate trade, because
machine-readable errors are part of the API contract.

## 4. Why single statements do not need transactions

A transaction protects a *sequence* of statements. A single SQL statement
is already atomic — it completes or fails, no intermediate state is ever
visible. Wrapping one conditional UPDATE in an interactive transaction
adds zero safety and — in this stack — real harm, because of the
serialization behavior described next. This inversion ("the transaction
was decoration that broke everything") was inc-001's core lesson.

## 5. Interactive transaction startup serialization

Empirically established by controlled experiment (inc-009): interactive
`$transaction` blocks on a single PrismaClient start serially, roughly
two seconds apart under contention. Two concurrent checkouts with zero
data conflict — different customers, different dishes — still produce a
loser dying with P2028. The same two operations on *two separate clients*
both succeed.

Conclusion: the serialization is a property of one client instance's
transaction manager, not of PostgreSQL and not of the data. With a single
shared client, any two overlapping multi-statement transactions degrade
one caller to a 500.

Why this matters beyond this project: it shows the difference between
*logical* concurrency correctness (the transactions were correct) and
*physical* concurrency behavior (the driver cannot start them
concurrently). Systems can be logically correct and operationally broken.

## 6. Bounded retry — when retry is free

Retry is dangerous when an operation may have partially executed —
repeating can duplicate effects; that is what idempotency keys are for.
But P2028 has a unique property: the transaction *never started*. No
statement executed, no partial state exists. Retrying is free — the
safest retry in distributed systems.

`withTransactionRetry` exploits exactly this: bounded attempts, delay
covering the measured serialization window, honest degradation to
machine-readable `CONCURRENT_TRANSACTION_BUSY` 503 when the budget is
exhausted — instead of an infrastructure-flavored 500. The cost is real
and documented: the loser of a concurrent burst waits up to ~2 seconds.
For high-throughput production the correct answer would be client pooling
or restructuring to gate-first/CTE shapes; at this system's scale,
bounded retry is the right trade.

## 7. Atomic multi-step operations: data-modifying CTEs

When an operation genuinely spans several writes but must be race-free,
one option is to collapse it into a single SQL statement:

```sql
WITH gone AS (
  DELETE FROM orders WHERE id = $1 AND status = 'cancelled' RETURNING id
),
dropped AS (
  DELETE FROM payments WHERE order_id IN (SELECT id FROM gone)
)
SELECT count(*) FROM gone
```

Postgres executes this as one indivisible action. Two subtleties learned
the hard way: all CTE branches read the *same pre-statement snapshot*
(one branch cannot see another branch's writes), and effect ordering is
not guaranteed — dependencies must flow through row sets, not ordering
assumptions.

## 8. Compensation ownership — the saga discipline

When a multi-step operation cannot be one transaction (registration that
includes a first checkout), steps outside the transaction need
compensation on failure: if checkout fails, the already-inserted customer
row must be cleaned up. The saga pattern in miniature.

The rule discovered in inc-010: a compensating action must have exactly
one owner, and that owner should be the business event, not a technical
operation. Before the fix, stock restoration lived in order *deletion*
while cancellation itself did not restore — inventory leaked silently.
After moving restoration into cancellation, deletion would have
double-restored — inventory created from nothing. Zero owners = leak;
two owners = fabrication; exactly one owner = correct.

## 9. Optimistic locking version aliasing

Comparing versions at coarser precision than they are written makes some
writes invisible to the comparison. The M7 gate compared `updated_at`
truncated to milliseconds (forced: JavaScript Date carries no
microseconds), but wrote a client-side timestamp that could land in the
same millisecond as the previous write — the row changed, the truncated
comparison could not tell, a second claimant passed the gate, and two
writers collided inside the unique key.

The fix is arithmetic, not tuning: the write must be monotonic with
respect to the comparison precision — `GREATEST(ts, updated_at + 1ms)` —
because `floor(x + 1ms) > floor(x)` always. Generalized: correctness of
a gate must be provable from the algebra of its comparison, not from
"timestamps almost never collide". Machine-dependent test flakiness is
nearly always a narrow-window bug, not a flaky test.

## 10. Money is NUMERIC, never float

IEEE-754 floats cannot represent 0.1 exactly; `0.1 + 0.2 != 0.3` in
binary floating point. Money in floats produces sub-cent drift that
accumulates invisibly into reports. The schema uses `NUMERIC(10,2)` —
exact decimal arithmetic in the database — and Prisma `Decimal` end to
end in the application, serialized as strings across the API boundary.
Verified in the wave-3 audit: `3 x 0.10` totals exactly, mixed-item edits
total exact decimals, and `order_items.unit_price` snapshots the price at
purchase time so historical orders never drift when dish prices change.

## 11. State machines — illegal transitions unrepresentable-ish

The order lifecycle is a directed graph, not a string field:

```
created -> confirmed -> delivering -> delivered
created/confirmed -> cancelled
delivered, cancelled — terminal
```

Transitions are validated twice: first against the static graph
(INVALID_STATUS_TRANSITION 409 — the transition never exists), then
against the live row through a conditional update carrying the expected
current status in its WHERE (STALE_ORDER_STATUS 409 — the transition
existed when you looked, but the world moved). The distinction matters:
the first error is deterministic, the second is a race outcome, and the
caller can tell them apart mechanically. Cross-cutting invariants hang
on states: items editable only in `created`, `delivering` requires an
assigned courier, cancellation impossible once food is physically moving
(post-delivery problems are refunds — a different business event).

## 12. Soft delete and the preservation of history

Physical deletion of a customer would either destroy financial history or
force FK violations. Soft delete (`deleted_at` timestamp) preserves the
full graph: orders, payments and analytics remain intact, while the row
is excluded from active use. Courier removal is soft for the same reason —
`SET NULL` on courier references would erase who delivered what and
corrupt delivery-time analytics retroactively. Deletion policy is a
design decision about what the business may need to know later, not a
technical convenience.

## 13. The audit method itself

The meta-lesson, arguably the most valuable one. The project's quality
evolved through four distinct phases:

1. **Reactive fixing** — tests fail, bugs get fixed (inc-001, 002).
2. **Canon formation** — recurring failures are abstracted into named
   defect classes with a signature catalog, so the next instance is
   diagnosed in minutes.
3. **Inoculation** — packages written *after* the canon (M3) pass the
   full gate with zero integration fixes; knowledge transferred before
   the failure happened.
4. **Proactive audit** — probing the hottest paths and cross-package
   interleavings without waiting for failures found the two deepest
   bugs of the project (inc-009, inc-010), including one no test would
   ever have caught.

The difference between "fixed" and "understood" is a controlled
experiment. The difference between a student project and engineering is
phase 4.


## 14. Throughput ceilings are measured, not guessed (added 13.12)

Correctness and throughput are independent axes — a system can be perfectly
correct and practically unusable at the same time. The stress probe of
13.12 (10k customers seeded, 200 concurrent checkouts against stock=50)
measured the exact ceiling of the single-PrismaClient architecture:

```
ok=50 (exactly stock)  INSUFFICIENT=136  BUSY=14  wall=10.2s  =>  19.5 RPS
```

Every invariant held — stock conservation exact, zero oversell — yet 7%
of requests exhausted the static retry budget, and in the no-conflict
experiment (30 same-customer checkouts, stock abundant) half failed with
an honest 503. The bottleneck is not PostgreSQL and not the data: it is
the serialized interactive-transaction startup inside the prisma engine
(control experiment: two clients both survive). Lesson: a load test is
the only way to learn a system's real ceiling — architectural intuition
lies, measurement doesn't. Degrading honestly (503 with retryable
semantics) is a designed behavior, not a failure; the industry answer
(connection/client pooling) is documented and consciously out of scope.
