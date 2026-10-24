-- Database integrity hardening.
--
-- 1. invoice_line_items.source_id becomes NOT NULL. A unique index on
--    (source_type, source_id) does not stop duplicate rows when source_id is
--    NULL (PostgreSQL treats NULLs as distinct), and every charge posted by the
--    billing service already carries a source id.
-- 2. Restores the case-insensitive unique email index (FR-AUTH-3, Charter 8.3)
--    and the CHECK constraints defined in docs/database/schema.sql. None of
--    them reached the migrations, because Prisma does not model CHECK
--    constraints or expression indexes.

-- 1. source_id NOT NULL (refuses to run if unlinked rows exist) -------------
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM "invoice_line_items" WHERE "source_id" IS NULL) THEN
        RAISE EXCEPTION
            'invoice_line_items has rows with NULL source_id; link or remove them before migrating';
    END IF;
END $$;

ALTER TABLE "invoice_line_items" ALTER COLUMN "source_id" SET NOT NULL;

-- 2. Case-insensitive unique email (refuses to run if duplicates exist) -----
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM "users" GROUP BY LOWER("email") HAVING COUNT(*) > 1
    ) THEN
        RAISE EXCEPTION
            'users has emails that differ only by case; resolve duplicates before migrating';
    END IF;
END $$;

CREATE UNIQUE INDEX "uq_users_email_ci" ON "users" (LOWER("email"));

-- 3. CHECK constraints from docs/database/schema.sql ------------------------
ALTER TABLE "users"
    ADD CONSTRAINT "chk_failed_login_attempts" CHECK ("failed_login_attempts" >= 0);

ALTER TABLE "refresh_tokens"
    ADD CONSTRAINT "chk_refresh_token_expiry" CHECK ("expires_at" > "created_at");

ALTER TABLE "password_reset_tokens"
    ADD CONSTRAINT "chk_password_reset_expiry" CHECK ("expires_at" > "created_at");

ALTER TABLE "doctors"
    ADD CONSTRAINT "chk_doctor_experience" CHECK ("years_experience" >= 0),
    ADD CONSTRAINT "chk_consultation_fee" CHECK ("consultation_fee_minor" >= 0);

ALTER TABLE "doctor_availability"
    ADD CONSTRAINT "chk_day_of_week" CHECK ("day_of_week" BETWEEN 1 AND 7),
    ADD CONSTRAINT "chk_availability_time" CHECK ("end_time" > "start_time"),
    ADD CONSTRAINT "chk_slot_duration" CHECK ("slot_duration_min" > 0),
    ADD CONSTRAINT "chk_valid_dates" CHECK ("valid_to" IS NULL OR "valid_to" >= "valid_from");

ALTER TABLE "doctor_leave"
    ADD CONSTRAINT "chk_leave_dates" CHECK ("end_date" >= "start_date");

ALTER TABLE "appointments"
    ADD CONSTRAINT "chk_appointment_time" CHECK ("ends_at" > "starts_at");

ALTER TABLE "medicine_inventory"
    ADD CONSTRAINT "chk_inventory_quantity" CHECK ("quantity" >= 0),
    ADD CONSTRAINT "chk_purchase_price" CHECK ("purchase_price_minor" >= 0),
    ADD CONSTRAINT "chk_selling_price" CHECK ("selling_price_minor" >= 0),
    ADD CONSTRAINT "chk_inventory_dates" CHECK (
        "expiry_date" IS NULL
        OR "manufacture_date" IS NULL
        OR "expiry_date" >= "manufacture_date"
    );

ALTER TABLE "prescription_items"
    ADD CONSTRAINT "chk_prescription_duration" CHECK ("duration_days" > 0);

ALTER TABLE "lab_tests"
    ADD CONSTRAINT "chk_lab_test_price" CHECK ("price_minor" >= 0);

ALTER TABLE "lab_order_items"
    ADD CONSTRAINT "chk_lab_item_verification" CHECK (
        ("verified_at" IS NULL) = ("verified_by_user_id" IS NULL)
    );

ALTER TABLE "beds"
    ADD CONSTRAINT "chk_daily_charge" CHECK ("daily_charge_minor" >= 0);

ALTER TABLE "admissions"
    ADD CONSTRAINT "chk_admission_dates" CHECK (
        "discharged_at" IS NULL OR "discharged_at" >= "admitted_at"
    );

ALTER TABLE "invoices"
    ADD CONSTRAINT "chk_invoice_total" CHECK ("total_minor" >= 0);

ALTER TABLE "invoice_line_items"
    ADD CONSTRAINT "chk_line_quantity" CHECK ("quantity" > 0),
    ADD CONSTRAINT "chk_line_unit_price" CHECK ("unit_price_minor" >= 0),
    ADD CONSTRAINT "chk_line_amount" CHECK ("amount_minor" >= 0);

ALTER TABLE "payments"
    ADD CONSTRAINT "chk_payment_amount" CHECK ("amount_minor" > 0);
