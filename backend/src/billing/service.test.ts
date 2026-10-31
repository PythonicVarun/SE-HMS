// @ts-expect-error Bun's test module is available when running the test with Bun.
import { describe, expect, mock, test } from "bun:test";
import { Prisma, type PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";
import {
    calculateLineAmount,
    calculateOutstandingMinor,
    cancelInvoice,
    getOrCreateEncounterInvoice,
    issueInvoice,
    postBedCharge,
    postBedChargeInTransaction,
    postConsultationCharge,
    postLabCharge,
    recordPayment,
    validateEncounterAccess,
} from "./service.js";

// ---------------------------------------------------------------------------
// Helpers & Mock factories
// ---------------------------------------------------------------------------

const createMockConsultation = (id = 100, encounterId = 42, patientId = 7, fee = 50000n) => ({
    id,
    appointment_id: encounterId,
    appointments: {
        patient_id: patientId,
        doctors: {
            consultation_fee_minor: fee,
        },
    },
});

const createMockLabOrderItem = (id = 200, encounterId = 42, patientId = 7, price = 150000n) => ({
    id,
    lab_orders: {
        patient_id: patientId,
        consultations: {
            appointment_id: encounterId,
        },
    },
    lab_tests: {
        name: "Complete Blood Count",
        price_minor: price,
    },
});

const createMockAdmission = (id = 300, patientId = 7, dailyRate = 200000n, days = 3) => {
    const admittedAt = new Date("2026-10-10T10:00:00Z");
    const dischargedAt = new Date(admittedAt.getTime() + days * 86_400_000);
    return {
        id,
        patient_id: patientId,
        admitted_at: admittedAt,
        discharged_at: dischargedAt,
        beds: {
            number: "B-101",
            daily_charge_minor: dailyRate,
        },
    };
};

describe("paise-only billing arithmetic", () => {
    test("multiplies integer paise without floating-point arithmetic", () => {
        expect(calculateLineAmount(199n, 3)).toBe(597n);
        expect(calculateLineAmount(199n, 3).toString()).toBe("597");
        expect(calculateLineAmount(0n, 1)).toBe(0n);
    });

    test("never returns a negative outstanding balance", () => {
        expect(calculateOutstandingMinor(1000n, 250n)).toBe(750n);
        expect(calculateOutstandingMinor(1000n, 1200n)).toBe(0n);
        expect(calculateOutstandingMinor(1000n, 1000n)).toBe(0n);
    });

    test("rejects negative amounts and non-integer quantities", () => {
        expect(() => calculateLineAmount(-1n, 1)).toThrow();
        expect(() => calculateLineAmount(1n, 1.5)).toThrow();
        expect(() => calculateLineAmount(1n, 0)).toThrow();
        expect(() => calculateLineAmount(1n, -2)).toThrow();
        expect(() => calculateOutstandingMinor(-1n, 0n)).toThrow();
        expect(() => calculateOutstandingMinor(0n, -1n)).toThrow();
    });
});

describe("encounter access validation", () => {
    test("allows assigned doctor to access encounter", async () => {
        const prisma = {
            appointments: {
                findFirst: mock(async () => ({ id: 42, status: "COMPLETED" })),
            },
        } as unknown as PrismaClient;

        await expect(
            validateEncounterAccess(prisma, { userId: 10, role: "DOCTOR" }, 42),
        ).resolves.toBeUndefined();
    });

    test("rejects doctor not assigned to encounter with 404", async () => {
        const prisma = {
            appointments: {
                findFirst: mock(async () => null),
            },
        } as unknown as PrismaClient;

        await expect(
            validateEncounterAccess(prisma, { userId: 99, role: "DOCTOR" }, 42),
        ).rejects.toThrow(HttpError);
    });

    test("rejects cancelled encounter with 409", async () => {
        const prisma = {
            appointments: {
                findFirst: mock(async () => ({ id: 42, status: "CANCELLED" })),
            },
        } as unknown as PrismaClient;

        await expect(
            validateEncounterAccess(prisma, { userId: 10, role: "DOCTOR" }, 42),
        ).rejects.toMatchObject({ status: 409, code: "INVALID_ENCOUNTER_STATE" });
    });
});

describe("getOrCreateEncounterInvoice", () => {
    test("creates new draft invoice if not yet present", async () => {
        const prisma = {
            appointments: {
                findUnique: mock(async () => ({ patient_id: 7, status: "COMPLETED" })),
            },
            $transaction: mock(async (callback: (tx: unknown) => Promise<unknown>) =>
                callback({
                    invoices: {
                        findUnique: mock(async () => null),
                        upsert: mock(async () => ({
                            id: 1,
                            number: "ENC-42",
                            appointment_id: 42,
                            patient_id: 7,
                            status: "DRAFT",
                            total_minor: 0n,
                            invoice_line_items: [],
                            payments: [],
                        })),
                    },
                    audit_logs: { create: mock(async () => ({})) },
                }),
            ),
        } as unknown as PrismaClient;

        const result = await getOrCreateEncounterInvoice(prisma, 42, 12);
        expect(result.id).toBe(1);
        expect(result.number).toBe("ENC-42");
        expect(result.encounter_id).toBe(42);
        expect(result.patient_id).toBe(7);
        expect(result.status).toBe("DRAFT");
        expect(result.total_minor).toBe("0");
        expect(result.outstanding_minor).toBe("0");
        expect(result.line_items).toHaveLength(0);
    });

    test("rejects invoice creation for cancelled encounter", async () => {
        const prisma = {
            appointments: {
                findUnique: mock(async () => ({ patient_id: 7, status: "CANCELLED" })),
            },
        } as unknown as PrismaClient;

        await expect(getOrCreateEncounterInvoice(prisma, 42, 12)).rejects.toMatchObject({
            status: 409,
            code: "INVALID_ENCOUNTER_STATE",
        });
    });

    test("rejects invoice that is not in DRAFT status", async () => {
        const prisma = {
            appointments: {
                findUnique: mock(async () => ({ patient_id: 7, status: "COMPLETED" })),
            },
            $transaction: mock(async (callback: (tx: unknown) => Promise<unknown>) =>
                callback({
                    invoices: {
                        findUnique: mock(async () => ({ id: 1 })),
                        upsert: mock(async () => ({
                            id: 1,
                            number: "ENC-42",
                            appointment_id: 42,
                            patient_id: 7,
                            status: "ISSUED",
                            total_minor: 50000n,
                            invoice_line_items: [],
                            payments: [],
                        })),
                    },
                    audit_logs: { create: mock(async () => ({})) },
                }),
            ),
        } as unknown as PrismaClient;

        await expect(getOrCreateEncounterInvoice(prisma, 42, 12)).rejects.toMatchObject({
            status: 409,
            code: "INVOICE_NOT_EDITABLE",
        });
    });
});

describe("charge posting and duplicate prevention", () => {
    test("posts consultation fee and returns formatted paise response", async () => {
        const mockInvoice = {
            id: 1,
            number: "ENC-42",
            appointment_id: 42,
            patient_id: 7,
            status: "DRAFT",
            total_minor: 50000n,
            invoice_line_items: [
                {
                    id: 1,
                    source_type: "CONSULTATION",
                    source_id: 100,
                    description: "Consultation fee",
                    quantity: 1,
                    unit_price_minor: 50000n,
                    amount_minor: 50000n,
                },
            ],
            payments: [],
        };

        const txMock = {
            invoice_line_items: {
                findFirst: mock(async () => null),
                create: mock(async () => ({ id: 1 })),
            },
            consultations: {
                findUnique: mock(async () => createMockConsultation(100, 42, 7, 50000n)),
            },
            invoices: {
                findUnique: mock(async () => null),
                upsert: mock(async () => ({
                    id: 1,
                    patient_id: 7,
                    status: "DRAFT",
                    total_minor: 0n,
                })),
                update: mock(async () => ({ total_minor: 50000n })),
            },
            audit_logs: { create: mock(async () => ({})) },
        };

        const prisma = {
            appointments: {
                findUnique: mock(async () => ({ patient_id: 7, status: "COMPLETED" })),
            },
            $transaction: mock(async (cb: (tx: unknown) => Promise<unknown>) => cb(txMock)),
            invoices: {
                findUnique: mock(async () => mockInvoice),
            },
        } as unknown as PrismaClient;

        const result = await postConsultationCharge(prisma, 42, 100, 12);
        expect(result.id).toBe(1);
        expect(result.subtotal_minor).toBe("50000");
        expect(result.total_minor).toBe("50000");
        expect(result.outstanding_minor).toBe("50000");
        expect(result.line_items).toHaveLength(1);
        const [item] = result.line_items;
        expect(item).toBeDefined();
        if (item) {
            expect(item.description).toBe("Consultation fee");
            expect(item.unit_price_minor).toBe("50000");
            expect(item.amount_minor).toBe("50000");
        }
    });

    test("rejects duplicate charge posting with 409 DUPLICATE_CHARGE", async () => {
        const txMock = {
            invoice_line_items: {
                findFirst: mock(async () => ({ id: 1, invoice_id: 1 })), // already exists!
            },
        };

        const prisma = {
            appointments: {
                findUnique: mock(async () => ({ patient_id: 7, status: "COMPLETED" })),
            },
            $transaction: mock(async (cb: (tx: unknown) => Promise<unknown>) => cb(txMock)),
        } as unknown as PrismaClient;

        await expect(postConsultationCharge(prisma, 42, 100, 12)).rejects.toMatchObject({
            status: 409,
            code: "DUPLICATE_CHARGE",
        });
    });

    test("rejects consultation charge when consultation belongs to another encounter", async () => {
        const txMock = {
            invoice_line_items: {
                findFirst: mock(async () => null),
            },
            consultations: {
                // Belong to encounter 99, not 42!
                findUnique: mock(async () => createMockConsultation(100, 99, 7)),
            },
        };

        const prisma = {
            appointments: {
                findUnique: mock(async () => ({ patient_id: 7, status: "COMPLETED" })),
            },
            $transaction: mock(async (cb: (tx: unknown) => Promise<unknown>) => cb(txMock)),
        } as unknown as PrismaClient;

        await expect(postConsultationCharge(prisma, 42, 100, 12)).rejects.toMatchObject({
            status: 409,
            code: "ENCOUNTER_PATIENT_MISMATCH",
        });
    });

    test("posts lab charge with catalogue price and exact paise", async () => {
        const mockInvoice = {
            id: 1,
            number: "ENC-42",
            appointment_id: 42,
            patient_id: 7,
            status: "DRAFT",
            total_minor: 150000n,
            invoice_line_items: [
                {
                    id: 2,
                    source_type: "LAB_TEST",
                    source_id: 200,
                    description: "Lab test: Complete Blood Count",
                    quantity: 1,
                    unit_price_minor: 150000n,
                    amount_minor: 150000n,
                },
            ],
            payments: [],
        };

        const txMock = {
            invoice_line_items: {
                findFirst: mock(async () => null),
                create: mock(async () => ({ id: 2 })),
            },
            lab_order_items: {
                findUnique: mock(async () => createMockLabOrderItem(200, 42, 7, 150000n)),
            },
            invoices: {
                findUnique: mock(async () => null),
                upsert: mock(async () => ({
                    id: 1,
                    patient_id: 7,
                    status: "DRAFT",
                    total_minor: 0n,
                })),
                update: mock(async () => ({ total_minor: 150000n })),
            },
            audit_logs: { create: mock(async () => ({})) },
        };

        const prisma = {
            appointments: {
                findUnique: mock(async () => ({ patient_id: 7, status: "COMPLETED" })),
            },
            $transaction: mock(async (cb: (tx: unknown) => Promise<unknown>) => cb(txMock)),
            invoices: {
                findUnique: mock(async () => mockInvoice),
            },
        } as unknown as PrismaClient;

        const result = await postLabCharge(prisma, 42, 200, 12);
        expect(result.id).toBe(1);
        expect(result.subtotal_minor).toBe("150000");
        expect(result.total_minor).toBe("150000");
        const [item] = result.line_items;
        expect(item).toBeDefined();
        if (item) {
            expect(item.description).toBe("Lab test: Complete Blood Count");
            expect(item.unit_price_minor).toBe("150000");
        }
    });

    test("posts bed charge calculating quantity from admission duration", async () => {
        const mockInvoice = {
            id: 1,
            number: "ENC-42",
            appointment_id: 42,
            patient_id: 7,
            status: "DRAFT",
            total_minor: 600000n,
            invoice_line_items: [
                {
                    id: 3,
                    source_type: "BED_CHARGE",
                    source_id: 300,
                    description: "Bed charge: B-101",
                    quantity: 3,
                    unit_price_minor: 200000n,
                    amount_minor: 600000n,
                },
            ],
            payments: [],
        };

        const txMock = {
            invoice_line_items: {
                findFirst: mock(async () => null),
                create: mock(async () => ({ id: 3 })),
            },
            admissions: {
                findUnique: mock(async () => createMockAdmission(300, 7, 200000n, 3)),
            },
            appointments: {
                findUnique: mock(async () => ({ patient_id: 7 })),
            },
            invoices: {
                findUnique: mock(async () => null),
                upsert: mock(async () => ({
                    id: 1,
                    patient_id: 7,
                    status: "DRAFT",
                    total_minor: 0n,
                })),
                update: mock(async () => ({ total_minor: 600000n })),
            },
            audit_logs: { create: mock(async () => ({})) },
        };

        const prisma = {
            appointments: {
                findUnique: mock(async () => ({ patient_id: 7, status: "COMPLETED" })),
            },
            $transaction: mock(async (cb: (tx: unknown) => Promise<unknown>) => cb(txMock)),
            invoices: {
                findUnique: mock(async () => mockInvoice),
            },
        } as unknown as PrismaClient;

        const result = await postBedCharge(prisma, 42, 300, 12);
        expect(result.id).toBe(1);
        expect(result.subtotal_minor).toBe("600000");
        const [item] = result.line_items;
        expect(item).toBeDefined();
        if (item) {
            expect(item.quantity).toBe(3);
            expect(item.unit_price_minor).toBe("200000");
            expect(item.amount_minor).toBe("600000");
        }
    });

    test("can post a bed charge inside an existing transaction", async () => {
        const create = mock(async () => ({ id: 3 }));
        const update = mock(async () => ({ total_minor: 600000n }));
        const tx = {
            invoice_line_items: { findFirst: mock(async () => null), create },
            admissions: {
                findUnique: mock(async () => createMockAdmission(300, 7, 200000n, 3)),
            },
            appointments: { findUnique: mock(async () => ({ patient_id: 7 })) },
            invoices: {
                upsert: mock(async () => ({
                    id: 1,
                    patient_id: 7,
                    status: "DRAFT",
                    total_minor: 0n,
                })),
                update,
                findUnique: mock(async () => null),
            },
            audit_logs: { create: mock(async () => ({})) },
        };

        await postBedChargeInTransaction(tx as never, 42, 300, 12);

        expect(create).toHaveBeenCalledWith({
            data: {
                invoice_id: 1,
                source_type: "BED_CHARGE",
                source_id: 300,
                description: "Bed charge: B-101",
                quantity: 3,
                unit_price_minor: 200000n,
                amount_minor: 600000n,
            },
        });
        expect(update).toHaveBeenCalledWith({
            where: { id: 1 },
            data: { total_minor: { increment: 600000n } },
            select: { total_minor: true },
        });
    });

    test("rejects a bed charge to a cancelled encounter inside a transaction", async () => {
        const tx = {
            appointments: { findUnique: mock(async () => ({ status: "CANCELLED" })) },
        };

        await expect(postBedChargeInTransaction(tx as never, 42, 300, 12)).rejects.toMatchObject({
            status: 409,
            code: "INVALID_ENCOUNTER_STATE",
        });
    });

    test("rejects bed charge when admission belongs to a different patient", async () => {
        const txMock = {
            invoice_line_items: {
                findFirst: mock(async () => null),
            },
            admissions: {
                findUnique: mock(async () => createMockAdmission(300, 999)), // different patient!
            },
            appointments: {
                findUnique: mock(async () => ({ patient_id: 7 })),
            },
        };

        const prisma = {
            appointments: {
                findUnique: mock(async () => ({ patient_id: 7, status: "COMPLETED" })),
            },
            $transaction: mock(async (cb: (tx: unknown) => Promise<unknown>) => cb(txMock)),
        } as unknown as PrismaClient;

        await expect(postBedCharge(prisma, 42, 300, 12)).rejects.toMatchObject({
            status: 409,
            code: "ENCOUNTER_PATIENT_MISMATCH",
        });
    });
});

const paidInvoiceRecord = (status: string, payments: Array<Record<string, unknown>> = []) => ({
    id: 1,
    number: "ENC-42",
    appointment_id: 42,
    patient_id: 7,
    status,
    total_minor: 1000n,
    invoice_line_items: [],
    payments: payments.map((payment, index) => ({
        id: index + 1,
        amount_minor: 400n,
        method: "UPI",
        reference: `txn-${index + 1}`,
        received_at: new Date("2026-10-22T10:00:00.000Z"),
        ...payment,
    })),
});

describe("invoice lifecycle and payment recording", () => {
    test("issues a non-empty draft invoice", async () => {
        const tx = {
            invoices: {
                findUnique: mock(async () => ({ id: 1, status: "DRAFT", total_minor: 1000n })),
                updateMany: mock(async () => ({ count: 1 })),
            },
            audit_logs: { create: mock(async () => ({})) },
        };
        const prisma = {
            $transaction: mock(async (callback: (tx: unknown) => Promise<unknown>) => callback(tx)),
            invoices: { findUnique: mock(async () => paidInvoiceRecord("ISSUED")) },
        } as unknown as PrismaClient;

        const result = await issueInvoice(prisma, 1, 12);
        expect(result.status).toBe("ISSUED");
        expect(tx.invoices.updateMany).toHaveBeenCalled();
    });

    test("rejects issuing an empty invoice and invalid transitions", async () => {
        const prisma = {
            $transaction: mock(async (callback: (tx: unknown) => Promise<unknown>) =>
                callback({
                    invoices: {
                        findUnique: mock(async () => ({ id: 1, status: "DRAFT", total_minor: 0n })),
                    },
                }),
            ),
        } as unknown as PrismaClient;
        await expect(issueInvoice(prisma, 1, 12)).rejects.toMatchObject({ code: "EMPTY_INVOICE" });
    });

    test("records a partial payment atomically and updates invoice status", async () => {
        const tx = {
            invoices: {
                findUnique: mock(async () => ({
                    id: 1,
                    status: "ISSUED",
                    total_minor: 1000n,
                    payments: [],
                })),
                updateMany: mock(async () => ({ count: 1 })),
            },
            payments: { create: mock(async () => ({ id: 1 })) },
            audit_logs: { create: mock(async () => ({})) },
        };
        const prisma = {
            $transaction: mock(async (callback: (tx: unknown) => Promise<unknown>) => callback(tx)),
            invoices: { findUnique: mock(async () => paidInvoiceRecord("PARTIALLY_PAID", [{}])) },
        } as unknown as PrismaClient;

        const result = await recordPayment(
            prisma,
            1,
            { amountMinor: 400n, method: "UPI", reference: "txn-1" },
            12,
        );
        expect(result.status).toBe("PARTIALLY_PAID");
        expect(result.outstanding_minor).toBe("600");
        expect(tx.payments.create).toHaveBeenCalledWith({
            data: {
                invoice_id: 1,
                amount_minor: 400n,
                method: "UPI",
                reference: "txn-1",
                received_by_user_id: 12,
            },
            select: { id: true },
        });
        expect(tx.invoices.updateMany).toHaveBeenCalledWith({
            where: { id: 1, status: "ISSUED" },
            data: { status: "PARTIALLY_PAID" },
        });
    });

    test("marks the invoice paid only when the remaining balance is covered", async () => {
        const tx = {
            invoices: {
                findUnique: mock(async () => ({
                    id: 1,
                    status: "PARTIALLY_PAID",
                    total_minor: 1000n,
                    payments: [{ amount_minor: 400n }],
                })),
                updateMany: mock(async () => ({ count: 1 })),
            },
            payments: { create: mock(async () => ({ id: 2 })) },
            audit_logs: { create: mock(async () => ({})) },
        };
        const prisma = {
            $transaction: mock(async (callback: (tx: unknown) => Promise<unknown>) => callback(tx)),
            invoices: {
                findUnique: mock(async () =>
                    paidInvoiceRecord("PAID", [{ amount_minor: 400n }, { amount_minor: 600n }]),
                ),
            },
        } as unknown as PrismaClient;

        const result = await recordPayment(
            prisma,
            1,
            { amountMinor: 600n, method: "CARD", reference: "txn-2" },
            12,
        );
        expect(result.status).toBe("PAID");
        expect(result.outstanding_minor).toBe("0");
    });

    test("rejects overpayment and payment against a draft invoice", async () => {
        const makePrisma = (status: string, paid: bigint) =>
            ({
                $transaction: mock(async (callback: (tx: unknown) => Promise<unknown>) =>
                    callback({
                        invoices: {
                            findUnique: mock(async () => ({
                                id: 1,
                                status,
                                total_minor: 1000n,
                                payments: paid === 0n ? [] : [{ amount_minor: paid }],
                            })),
                        },
                    }),
                ),
            }) as unknown as PrismaClient;

        await expect(
            recordPayment(
                makePrisma("ISSUED", 0n),
                1,
                { amountMinor: 1001n, method: "CASH", reference: "receipt-1" },
                12,
            ),
        ).rejects.toMatchObject({ code: "PAYMENT_EXCEEDS_BALANCE" });
        await expect(
            recordPayment(
                makePrisma("DRAFT", 0n),
                1,
                { amountMinor: 100n, method: "CASH", reference: "receipt-2" },
                12,
            ),
        ).rejects.toMatchObject({ code: "INVALID_INVOICE_TRANSITION" });
    });

    test("rejects a repeated payment reference", async () => {
        const prisma = {
            $transaction: mock(async (callback: (tx: unknown) => Promise<unknown>) =>
                callback({
                    invoices: {
                        findUnique: mock(async () => ({
                            id: 1,
                            status: "ISSUED",
                            total_minor: 1000n,
                            payments: [],
                        })),
                    },
                    payments: {
                        create: mock(async () => {
                            throw new Prisma.PrismaClientKnownRequestError("duplicate", {
                                code: "P2002",
                                clientVersion: "test",
                                meta: { target: "uq_payment_invoice_reference" },
                            });
                        }),
                    },
                }),
            ),
        } as unknown as PrismaClient;

        await expect(
            recordPayment(prisma, 1, { amountMinor: 100n, method: "UPI", reference: "txn-1" }, 12),
        ).rejects.toMatchObject({ status: 409, code: "DUPLICATE_PAYMENT" });
    });

    test("does not cancel a paid invoice", async () => {
        const prisma = {
            $transaction: mock(async (callback: (tx: unknown) => Promise<unknown>) =>
                callback({
                    invoices: {
                        findUnique: mock(async () => ({ id: 1, status: "PAID" })),
                        updateMany: mock(async () => ({ count: 0 })),
                    },
                }),
            ),
        } as unknown as PrismaClient;

        await expect(cancelInvoice(prisma, 1, 12)).rejects.toMatchObject({
            code: "INVALID_INVOICE_TRANSITION",
        });
    });
});
