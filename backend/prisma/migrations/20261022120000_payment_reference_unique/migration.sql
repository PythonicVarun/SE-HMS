CREATE UNIQUE INDEX "uq_payment_invoice_reference"
ON "payments"("invoice_id", "reference");
