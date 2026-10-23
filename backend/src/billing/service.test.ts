// @ts-expect-error Bun's test module is available when running the test with Bun.
import { describe, expect, mock, test } from "bun:test";
import type { PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";
import {
    calculateLineAmount,
    calculateOutstandingMinor,
    getOrCreateEncounterInvoice,
    postBedCharge,
    postBedChargeInTransaction,
    postConsultationCharge,
    postLabCharge,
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
            invoices: {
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
        } as unknown as PrismaClient;

        const result = await getOrCreateEncounterInvoice(prisma, 42);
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

        await expect(getOrCreateEncounterInvoice(prisma, 42)).rejects.toMatchObject({
            status: 409,
            code: "INVALID_ENCOUNTER_STATE",
        });
    });

    test("rejects invoice that is not in DRAFT status", async () => {
        const prisma = {
            appointments: {
                findUnique: mock(async () => ({ patient_id: 7, status: "COMPLETED" })),
            },
            invoices: {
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
        } as unknown as PrismaClient;

        await expect(getOrCreateEncounterInvoice(prisma, 42)).rejects.toMatchObject({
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
                upsert: mock(async () => ({ id: 1, patient_id: 7, status: "DRAFT" })),
                update: mock(async () => ({ id: 1 })),
            },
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

        const result = await postConsultationCharge(prisma, 42, 100);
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

        await expect(postConsultationCharge(prisma, 42, 100)).rejects.toMatchObject({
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

        await expect(postConsultationCharge(prisma, 42, 100)).rejects.toMatchObject({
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
                upsert: mock(async () => ({ id: 1, patient_id: 7, status: "DRAFT" })),
                update: mock(async () => ({ id: 1 })),
            },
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

        const result = await postLabCharge(prisma, 42, 200);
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
                upsert: mock(async () => ({ id: 1, patient_id: 7, status: "DRAFT" })),
                update: mock(async () => ({ id: 1 })),
            },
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

        const result = await postBedCharge(prisma, 42, 300);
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
        const update = mock(async () => ({ id: 1 }));
        const tx = {
            invoice_line_items: { findFirst: mock(async () => null), create },
            admissions: {
                findUnique: mock(async () => createMockAdmission(300, 7, 200000n, 3)),
            },
            appointments: { findUnique: mock(async () => ({ patient_id: 7 })) },
            invoices: {
                upsert: mock(async () => ({ id: 1, patient_id: 7, status: "DRAFT" })),
                update,
            },
        };

        await postBedChargeInTransaction(tx as never, 42, 300);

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
        });
    });

    test("rejects a bed charge to a cancelled encounter inside a transaction", async () => {
        const tx = {
            appointments: { findUnique: mock(async () => ({ status: "CANCELLED" })) },
        };

        await expect(postBedChargeInTransaction(tx as never, 42, 300)).rejects.toMatchObject({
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

        await expect(postBedCharge(prisma, 42, 300)).rejects.toMatchObject({
            status: 409,
            code: "ENCOUNTER_PATIENT_MISMATCH",
        });
    });
});
