-- Owner: Denys Stepanenko (@ezpectus)
-- Files: prisma/migrations/20261213150000_align_status_check_with_canon/migration.sql
-- Schema-domain drift fix: the original schema draft included 'cooking'
-- in the status CHECK, but the canonical state machine agreed on 12.12
-- (and implemented by M3) has no such state:
--   created -> confirmed -> delivering -> delivered
--   created/confirmed -> cancelled
-- No code path can produce 'cooking', so no rows can violate the aligned
-- constraint. The CHECK is the second line of defense after the in-code
-- state machine — both lines must describe the same reality.

ALTER TABLE "orders" DROP CONSTRAINT "orders_status_valid";
ALTER TABLE "orders" ADD CONSTRAINT "orders_status_valid"
  CHECK ("status" IN ('created', 'confirmed', 'delivering', 'delivered', 'cancelled'));
