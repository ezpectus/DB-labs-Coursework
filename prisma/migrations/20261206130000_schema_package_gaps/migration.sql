-- Owner: Denys Stepanenko (@ezpectus)
-- Files: prisma/migrations/20261206130000_schema_package_gaps/migration.sql

CREATE TABLE "dish_categories" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(50) NOT NULL,
    CONSTRAINT "dish_categories_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "dish_categories_name_key" UNIQUE ("name")
);

CREATE TABLE "couriers" (
    "id" SERIAL NOT NULL,
    "full_name" VARCHAR(120) NOT NULL,
    "phone" VARCHAR(20) NOT NULL,
    "vehicle_type" VARCHAR(20) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT "couriers_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "couriers_phone_key" UNIQUE ("phone"),
    CONSTRAINT "couriers_vehicle_type_valid" CHECK ("vehicle_type" IN ('bike', 'scooter', 'car'))
);

ALTER TABLE "restaurants" ADD COLUMN "cuisine_type" VARCHAR(50);

ALTER TABLE "dishes" ADD COLUMN "category_id" INTEGER;
ALTER TABLE "dishes" ADD CONSTRAINT "dishes_category_id_fkey"
    FOREIGN KEY ("category_id") REFERENCES "dish_categories"("id") ON DELETE SET NULL;
CREATE INDEX "dishes_category_idx" ON "dishes"("category_id");

ALTER TABLE "customers" ADD COLUMN "deleted_at" TIMESTAMPTZ(6);

ALTER TABLE "orders" ADD COLUMN "courier_id" INTEGER;
ALTER TABLE "orders" ADD COLUMN "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "orders" ADD CONSTRAINT "orders_courier_id_fkey"
    FOREIGN KEY ("courier_id") REFERENCES "couriers"("id") ON DELETE SET NULL;
CREATE INDEX "orders_courier_idx" ON "orders"("courier_id");
CREATE INDEX "orders_status_idx" ON "orders"("status");
CREATE INDEX "orders_customer_created_idx" ON "orders"("customer_id", "created_at");
DROP INDEX "orders_customer_idx";
