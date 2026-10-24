ALTER TABLE "invoices" ADD COLUMN "appointment_id" INTEGER;

-- Backfill appointment_id for existing invoices if any match the patient's appointment
UPDATE "invoices" AS i
SET "appointment_id" = a.id
FROM (
    SELECT DISTINCT ON (patient_id) id, patient_id
    FROM "appointments"
    ORDER BY patient_id, created_at ASC
) AS a
WHERE i.patient_id = a.patient_id AND i.appointment_id IS NULL;

-- Clean up any orphaned dev/test invoices that could not be linked to an appointment
DELETE FROM "invoice_line_items" WHERE "invoice_id" IN (SELECT "id" FROM "invoices" WHERE "appointment_id" IS NULL);
DELETE FROM "invoices" WHERE "appointment_id" IS NULL;

ALTER TABLE "invoices" ALTER COLUMN "appointment_id" SET NOT NULL;

CREATE UNIQUE INDEX "invoices_appointment_id_key" ON "invoices"("appointment_id");
CREATE UNIQUE INDEX "uq_invoice_line_item_source" ON "invoice_line_items"("source_type", "source_id");

ALTER TABLE "invoices"
ADD CONSTRAINT "fk_invoice_appointment"
FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id")
ON DELETE RESTRICT ON UPDATE NO ACTION;
