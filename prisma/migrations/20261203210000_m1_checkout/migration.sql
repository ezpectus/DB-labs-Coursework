-- Owner: Denys Stepanenko (@ezpectus)
-- Files: prisma/migrations/20261203210000_m1_checkout/migration.sql
CREATE TABLE "customers" (
    "id" SERIAL NOT NULL,
    "full_name" VARCHAR(120) NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "phone" VARCHAR(40),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "customers_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "customers_email_key" UNIQUE ("email")
);

CREATE TABLE "restaurants" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "city" VARCHAR(100) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT TRUE,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "restaurants_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "dishes" (
    "id" SERIAL NOT NULL,
    "restaurant_id" INTEGER NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "price" NUMERIC(10,2) NOT NULL,
    "stock_count" INTEGER NOT NULL DEFAULT 0,
    "is_available" BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT "dishes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "dishes_price_positive" CHECK ("price" > 0),
    CONSTRAINT "dishes_stock_nonnegative" CHECK ("stock_count" >= 0)
);

CREATE TABLE "orders" (
    "id" SERIAL NOT NULL,
    "customer_id" INTEGER NOT NULL,
    "restaurant_id" INTEGER NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'created',
    "payment_method" VARCHAR(20) NOT NULL,
    "total_amount" NUMERIC(10,2) NOT NULL,
    "delivery_address" VARCHAR(255) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "orders_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "orders_status_valid" CHECK ("status" IN ('created', 'confirmed', 'cooking', 'delivering', 'delivered', 'cancelled')),
    CONSTRAINT "orders_payment_method_valid" CHECK ("payment_method" IN ('card', 'cash')),
    CONSTRAINT "orders_total_positive" CHECK ("total_amount" > 0)
);

CREATE TABLE "order_items" (
    "order_id" INTEGER NOT NULL,
    "dish_id" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit_price" NUMERIC(10,2) NOT NULL,
    CONSTRAINT "order_items_pkey" PRIMARY KEY ("order_id", "dish_id"),
    CONSTRAINT "order_items_quantity_positive" CHECK ("quantity" > 0),
    CONSTRAINT "order_items_unit_price_positive" CHECK ("unit_price" > 0)
);

CREATE TABLE "payments" (
    "id" SERIAL NOT NULL,
    "order_id" INTEGER NOT NULL,
    "amount" NUMERIC(10,2) NOT NULL,
    "method" VARCHAR(20) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "payments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "payments_order_id_key" UNIQUE ("order_id"),
    CONSTRAINT "payments_amount_positive" CHECK ("amount" > 0),
    CONSTRAINT "payments_method_valid" CHECK ("method" IN ('card', 'cash')),
    CONSTRAINT "payments_status_valid" CHECK ("status" IN ('pending', 'paid', 'failed', 'refunded'))
);

CREATE INDEX "dishes_restaurant_idx" ON "dishes"("restaurant_id");
CREATE INDEX "orders_customer_idx" ON "orders"("customer_id");
CREATE INDEX "orders_restaurant_idx" ON "orders"("restaurant_id");
CREATE INDEX "order_items_dish_idx" ON "order_items"("dish_id");

ALTER TABLE "dishes"
    ADD CONSTRAINT "dishes_restaurant_id_fkey"
    FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "orders"
    ADD CONSTRAINT "orders_customer_id_fkey"
    FOREIGN KEY ("customer_id") REFERENCES "customers"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "orders"
    ADD CONSTRAINT "orders_restaurant_id_fkey"
    FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "order_items"
    ADD CONSTRAINT "order_items_order_id_fkey"
    FOREIGN KEY ("order_id") REFERENCES "orders"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "order_items"
    ADD CONSTRAINT "order_items_dish_id_fkey"
    FOREIGN KEY ("dish_id") REFERENCES "dishes"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "payments"
    ADD CONSTRAINT "payments_order_id_fkey"
    FOREIGN KEY ("order_id") REFERENCES "orders"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
