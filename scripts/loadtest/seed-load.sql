-- Big-data seed for load testing: 10k customers, 60 restaurants, ~1200 dishes,
-- ~30k historical delivered orders with items. Bulk generate_series — seconds, not minutes.
-- Money uses numeric literals; randomness only picks relations, never amounts that need exactness.
BEGIN;

-- idempotent: wipe and restart identities so hardcoded modulus math hits real ids
TRUNCATE order_items, payments, orders, dishes, dish_categories, restaurants, customers, couriers RESTART IDENTITY CASCADE;

-- categories
INSERT INTO dish_categories (name)
SELECT 'loadcat-' || g FROM generate_series(1, 12) g;

-- restaurants: spread across cuisines so list queries are selective but not empty
INSERT INTO restaurants (name, city, cuisine_type, is_active, created_at)
SELECT
  'LoadRest-' || g,
  (ARRAY['Kyiv','Lviv','Odesa','Kharkiv'])[1 + (g % 4)],
  (ARRAY['italian','sushi','ukrainian','burger','pizza','georgian'])[1 + (g % 6)],
  (g % 10 <> 0),  -- every 10th inactive: exercises is_active filters realistically
  now() - (g || ' days')::interval
FROM generate_series(1, 60) g;

-- dishes: 20 per restaurant = 1200, big stock so write load does not exhaust
INSERT INTO dishes (restaurant_id, category_id, name, price, stock_count, is_available)
SELECT
  r.id,
  1 + ((r.id + d.g) % 12),
  'dish-' || r.id || '-' || d.g,
  (30 + ((r.id * 7 + d.g * 13) % 400))::numeric(10,2) + 0.50,
  100000,
  (d.g % 8 <> 0)  -- some unavailable: exercises is_available filters
FROM restaurants r CROSS JOIN generate_series(1, 20) d(g);

-- customers: 10k, registered over the past year
INSERT INTO customers (full_name, email, phone, created_at)
SELECT
  'loaduser-' || g,
  'loaduser' || g || '@loadtest.local',
  '+38099' || lpad(g::text, 7, '0'),
  now() - ((g % 360) || ' days')::interval
FROM generate_series(1, 10000) g;

-- couriers for realism of delivered orders
INSERT INTO couriers (full_name, phone, vehicle_type, is_active)
SELECT 'loadcourier-' || g, '+38088' || lpad(g::text, 7, '0'),
       (ARRAY['bike','scooter','car'])[1 + (g % 3)], true
FROM generate_series(1, 40) g;

-- historical delivered orders: ~30k over past 6 months, spread across restaurants/customers
INSERT INTO orders (customer_id, restaurant_id, courier_id, status, payment_method, delivery_address, total_amount, created_at, updated_at)
SELECT
  1 + (g % 10000),
  1 + (g % 54) + 1,  -- hit mostly active restaurants
  1 + (g % 40),
  'delivered',
  (ARRAY['card','cash'])[1 + (g % 2)],
  'loadaddr-' || g,
  1.00,  -- positive placeholder, overwritten with exact item sum below
  now() - ((g % 180) || ' days')::interval - ((g % 86400) || ' seconds')::interval,
  now() - ((g % 180) || ' days')::interval
FROM generate_series(1, 30000) g;

-- order items: 1-3 items per order at consistent unit prices copied from dishes
INSERT INTO order_items (order_id, dish_id, quantity, unit_price)
SELECT
  o.id,
  d.id,
  1 + ((o.id + d.id) % 3),
  d.price
FROM orders o
JOIN LATERAL (
  SELECT id, price FROM dishes
  WHERE dishes.restaurant_id = o.restaurant_id
  ORDER BY ((o.id * 31) % 20)
  LIMIT 2
) d ON true;

-- fix order totals from items
UPDATE orders o SET total_amount = sub.total
FROM (
  SELECT order_id, SUM(quantity * unit_price) AS total
  FROM order_items GROUP BY order_id
) sub WHERE sub.order_id = o.id;

COMMIT;

-- stats for the harness to read
SELECT
  (SELECT count(*) FROM customers) AS customers,
  (SELECT count(*) FROM restaurants) AS restaurants,
  (SELECT count(*) FROM dishes) AS dishes,
  (SELECT count(*) FROM orders) AS orders,
  (SELECT count(*) FROM order_items) AS order_items;
