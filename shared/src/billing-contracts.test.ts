// @ts-expect-error Bun's test module is available when running the test with Bun.
import { describe, expect, test } from "bun:test";
import {
    invoiceLineItemSchema,
    invoiceResponseSchema,
    postChargeRequestSchema,
    postSourceChargeRequestSchema,
    recordPaymentRequestSchema,
} from "./index.js";

describe("billing shared contracts", () => {
    test("billing charge requests require positive integer identifiers", () => {
        expect(postChargeRequestSchema.safeParse({ encounter_id: 12 }).success).toBe(true);
        expect(postChargeRequestSchema.safeParse({ encounter_id: 1.5 }).success).toBe(false);
        expect(postChargeRequestSchema.safeParse({ encounter_id: -1 }).success).toBe(false);
        expect(postChargeRequestSchema.safeParse({ encounter_id: 0 }).success).toBe(false);
        expect(postChargeRequestSchema.safeParse({ encounter_id: "12" }).success).toBe(false);

        expect(
            postSourceChargeRequestSchema.safeParse({ encounter_id: 12, source_id: 5 }).success,
        ).toBe(true);
        expect(
            postSourceChargeRequestSchema.safeParse({ encounter_id: 12, source_id: 0 }).success,
        ).toBe(false);
        expect(
            postSourceChargeRequestSchema.safeParse({ encounter_id: 12, source_id: -5 }).success,
        ).toBe(false);
        expect(postSourceChargeRequestSchema.safeParse({ encounter_id: 12 }).success).toBe(false);
    });

    test("invoice line item schema validates paise amounts as digits-only strings", () => {
        const validItem = {
            id: 1,
            source_type: "CONSULTATION",
            source_id: 10,
            description: "Consultation fee",
            quantity: 1,
            unit_price_minor: "50000",
            amount_minor: "50000",
        };
        expect(invoiceLineItemSchema.safeParse(validItem).success).toBe(true);

        // Allows null source_id for generic line items
        expect(invoiceLineItemSchema.safeParse({ ...validItem, source_id: null }).success).toBe(
            true,
        );

        // Rejects invalid source_type
        expect(
            invoiceLineItemSchema.safeParse({ ...validItem, source_type: "INVALID" }).success,
        ).toBe(false);

        // Rejects negative, floating-point, or non-digit money representations
        expect(
            invoiceLineItemSchema.safeParse({ ...validItem, unit_price_minor: "-500" }).success,
        ).toBe(false);
        expect(
            invoiceLineItemSchema.safeParse({ ...validItem, unit_price_minor: "500.50" }).success,
        ).toBe(false);
        expect(invoiceLineItemSchema.safeParse({ ...validItem, amount_minor: "abc" }).success).toBe(
            false,
        );
    });

    test("invoice response schema validates complete invoice shape", () => {
        const validInvoice = {
            id: 1,
            number: "ENC-42",
            encounter_id: 42,
            patient_id: 7,
            status: "DRAFT",
            subtotal_minor: "150000",
            total_minor: "150000",
            outstanding_minor: "150000",
            payments: [],
            line_items: [
                {
                    id: 1,
                    source_type: "CONSULTATION",
                    source_id: 10,
                    description: "Consultation fee",
                    quantity: 1,
                    unit_price_minor: "150000",
                    amount_minor: "150000",
                },
            ],
        };
        expect(invoiceResponseSchema.safeParse(validInvoice).success).toBe(true);

        expect(invoiceResponseSchema.safeParse({ ...validInvoice, status: "PAID" }).success).toBe(
            true,
        );
        expect(
            invoiceResponseSchema.safeParse({ ...validInvoice, status: "UNKNOWN" }).success,
        ).toBe(false);
    });

    test("payment requests require a positive paise amount, method, and unique reference", () => {
        expect(
            recordPaymentRequestSchema.safeParse({
                amount_minor: "1500",
                method: "UPI",
                reference: "txn-123",
            }).success,
        ).toBe(true);
        expect(
            recordPaymentRequestSchema.safeParse({
                amount_minor: "0",
                method: "UPI",
                reference: "txn-123",
            }).success,
        ).toBe(false);
        expect(
            recordPaymentRequestSchema.safeParse({
                amount_minor: "1.5",
                method: "UPI",
                reference: "txn-123",
            }).success,
        ).toBe(false);
        expect(
            recordPaymentRequestSchema.safeParse({
                amount_minor: "1500",
                method: "CHEQUE",
                reference: "txn-123",
            }).success,
        ).toBe(false);
        expect(
            recordPaymentRequestSchema.safeParse({
                amount_minor: "1500",
                method: "UPI",
                reference: " ",
            }).success,
        ).toBe(false);
    });
});
