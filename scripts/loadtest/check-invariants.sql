-- Post-load invariant checks: what must hold no matter how hard the API was hammered.
-- Every row here must be 0 / empty — nonzero means corruption under load.

-- 1. negative stock is impossible (conditional decrement gate)
SELECT 'negative_stock' AS check_name, count(*) AS violations FROM dishes WHERE stock_count < 0;

-- 2. every order total equals exact sum of its items (money conservation)
SELECT 'bad_totals' AS check_name, count(*) AS violations
FROM orders o
WHERE o.status = 'created' AND o.total_amount <> (
  SELECT COALESCE(SUM(oi.quantity * oi.unit_price), 0) FROM order_items oi WHERE oi.order_id = o.id
) AND EXISTS (SELECT 1 FROM order_items oi WHERE oi.order_id = o.id);

-- 3. no orders with zero items (checkout writes items atomically)
SELECT 'empty_orders' AS check_name, count(*) AS violations
FROM orders o WHERE o.status = 'created' AND NOT EXISTS (SELECT 1 FROM order_items oi WHERE oi.order_id = o.id);

-- 4. no duplicate dish lines within one order (uniqueness invariant)
SELECT 'dup_lines' AS check_name, count(*) AS violations FROM (
  SELECT order_id, dish_id FROM order_items GROUP BY order_id, dish_id HAVING count(*) > 1
) x;

-- 5. card orders have payment rows, nothing half-written
SELECT 'card_no_payment' AS check_name, count(*) AS violations
FROM orders o
WHERE o.payment_method = 'card' AND o.status = 'created'
  AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id);

-- 6. load-write sanity: how many orders the driver added (600 baseline is fine, info row)
SELECT 'driver_orders_info' AS check_name, count(*) AS violations
FROM orders WHERE delivery_address LIKE 'loadaddr-%' AND created_at > now() - interval '2 hours'
  AND total_amount <> 1.00;
