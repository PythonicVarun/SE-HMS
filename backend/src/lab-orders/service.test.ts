// @ts-expect-error Bun's test module is available when running the test with Bun.
import { describe, expect, mock, test } from "bun:test";
import type { PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";
import { createLabOrder } from "./service.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const createDoctorMock = (doctorId = 1) => ({
    id: doctorId,
    users: { name: "Dr. Jane Smith" },
});

const createConsultationMock = (doctorId = 1) => ({
    id: 100,
    completed_at: null,
    deleted_at: null,
    appointments: { doctor_id: doctorId, patient_id: 42 },
});

const createTestCatalogue = () => [
    {
        id: 10,
        code: "CBC-001",
        name: "Complete Blood Count",
        price_minor: 150000n,
        reference_range: "WBC 4000-11000/µL",
    },
    {
        id: 11,
        code: "LFT-001",
        name: "Liver Function Test",
        price_minor: 250000n,
        reference_range: "ALT 7-56 U/L",
    },
];

const createOrderResult = (orderId = 50, testIds = [10, 11]) => ({
    id: orderId,
    consultation_id: 100,
    patient_id: 42,
    ordered_by_doctor_id: 1,
    status: "ORDERED",
    ordered_at: new Date("2026-10-07T10:00:00Z"),
    lab_order_items: testIds.map((tid, idx) => ({
        id: idx + 1,
        lab_test_id: tid,
        reference_range: tid === 10 ? "WBC 4000-11000/µL" : "ALT 7-56 U/L",
        lab_tests: {
            code: tid === 10 ? "CBC-001" : "LFT-001",
            name: tid === 10 ? "Complete Blood Count" : "Liver Function Test",
        },
    })),
});

interface MockLabTest {
    id: number;
    code: string;
    name: string;
    price_minor: bigint;
    reference_range: string | null;
}

const createMockPrisma = (overrides?: {
    doctorReturn?: unknown;
    consultationReturn?: unknown;
    testsReturn?: MockLabTest[];
}): PrismaClient => {
    const tests: MockLabTest[] = overrides?.testsReturn ?? createTestCatalogue();

    return {
        doctors: {
            findUnique: mock(async () =>
                overrides && "doctorReturn" in overrides
                    ? overrides.doctorReturn
                    : createDoctorMock(),
            ),
        },
        consultations: {
            findUnique: mock(async () =>
                overrides && "consultationReturn" in overrides
                    ? overrides.consultationReturn
                    : createConsultationMock(),
            ),
        },
        lab_tests: {
            findMany: mock(async (args?: { where?: { id?: { in?: number[] } } }) => {
                const requestedIds = args?.where?.id?.in;
                if (requestedIds) {
                    return tests.filter((t: { id: number }) => requestedIds.includes(t.id));
                }
                return tests;
            }),
        },
        $transaction: mock(async (callback: (tx: unknown) => Promise<unknown>) => {
            const tx = {
                lab_orders: {
                    create: mock(async () => ({ id: 50 })),
                    findUniqueOrThrow: mock(async () => createOrderResult()),
                },
                lab_order_items: {
                    createMany: mock(async () => ({ count: tests.length })),
                },
                audit_logs: { create: mock(async () => ({})) },
            };
            return callback(tx);
        }),
    } as unknown as PrismaClient;
};

// ---------------------------------------------------------------------------
// FR-LAB-2 — Create lab order
// ---------------------------------------------------------------------------

describe("FR-LAB-2 — Consultation-linked lab order creation", () => {
    test("Authorized doctor can order multiple tests", async () => {
        const prisma = createMockPrisma();

        const result = await createLabOrder(prisma, 10, 100, { test_ids: [10, 11] });

        expect(result.id).toBe(50);
        expect(result.consultation_id).toBe(100);
        expect(result.patient_id).toBe(42);
        expect(result.ordered_by_doctor_id).toBe(1);
        expect(result.status).toBe("ORDERED");
        expect(result.items).toHaveLength(2);
        expect(result.items[0]?.test_code).toBe("CBC-001");
        expect(result.items[1]?.test_code).toBe("LFT-001");
    });

    test("Authorized doctor can order a single test", async () => {
        const singleOrderResult = createOrderResult(50, [10]);

        const prisma = {
            ...createMockPrisma(),
            $transaction: mock(async (callback: (tx: unknown) => Promise<unknown>) => {
                const tx = {
                    lab_orders: {
                        create: mock(async () => ({ id: 50 })),
                        findUniqueOrThrow: mock(async () => singleOrderResult),
                    },
                    lab_order_items: {
                        createMany: mock(async () => ({ count: 1 })),
                    },
                    audit_logs: { create: mock(async () => ({})) },
                };
                return callback(tx);
            }),
        } as unknown as PrismaClient;

        const result = await createLabOrder(prisma, 10, 100, { test_ids: [10] });

        expect(result.items).toHaveLength(1);
        expect(result.items[0]?.test_code).toBe("CBC-001");
    });

    test("Patient ID is derived from consultation, not client-supplied", async () => {
        const prisma = createMockPrisma();

        const result = await createLabOrder(prisma, 10, 100, { test_ids: [10, 11] });

        // Patient ID 42 comes from the consultation's appointment, not from input
        expect(result.patient_id).toBe(42);
    });

    test("Order references the correct consultation and doctor", async () => {
        const singleOrderResult = createOrderResult(50, [10]);
        const prisma = {
            ...createMockPrisma(),
            $transaction: mock(async (callback: (tx: unknown) => Promise<unknown>) => {
                const tx = {
                    lab_orders: {
                        create: mock(async () => ({ id: 50 })),
                        findUniqueOrThrow: mock(async () => singleOrderResult),
                    },
                    lab_order_items: {
                        createMany: mock(async () => ({ count: 1 })),
                    },
                    audit_logs: { create: mock(async () => ({})) },
                };
                return callback(tx);
            }),
        } as unknown as PrismaClient;

        const result = await createLabOrder(prisma, 10, 100, { test_ids: [10] });

        expect(result.consultation_id).toBe(100);
        expect(result.ordered_by_doctor_id).toBe(1);
    });

    test("Rejects when doctor profile is not linked", async () => {
        const prisma = createMockPrisma({ doctorReturn: null });

        try {
            await createLabOrder(prisma, 10, 100, { test_ids: [10] });
            expect(true).toBe(false);
        } catch (error) {
            expect(error).toBeInstanceOf(HttpError);
            expect((error as HttpError).status).toBe(403);
            expect((error as HttpError).code).toBe("FORBIDDEN");
        }
    });

    test("Rejects non-existent consultation with 404", async () => {
        const prisma = createMockPrisma({ consultationReturn: null });

        try {
            await createLabOrder(prisma, 10, 100, { test_ids: [10] });
            expect(true).toBe(false);
        } catch (error) {
            expect(error).toBeInstanceOf(HttpError);
            expect((error as HttpError).status).toBe(404);
            expect((error as HttpError).code).toBe("CONSULTATION_NOT_FOUND");
        }
    });

    test("Rejects when doctor does not own the consultation", async () => {
        const prisma = createMockPrisma({
            consultationReturn: createConsultationMock(999), // different doctor
        });

        try {
            await createLabOrder(prisma, 10, 100, { test_ids: [10] });
            expect(true).toBe(false);
        } catch (error) {
            expect(error).toBeInstanceOf(HttpError);
            expect((error as HttpError).status).toBe(403);
            expect((error as HttpError).code).toBe("FORBIDDEN");
        }
    });

    test("Rejects invalid or inactive catalogue test IDs with 400", async () => {
        // Only test ID 10 exists, but requesting [10, 99]
        const prisma = createMockPrisma({
            testsReturn: createTestCatalogue().slice(0, 1),
        });

        try {
            await createLabOrder(prisma, 10, 100, { test_ids: [10, 99] });
            expect(true).toBe(false);
        } catch (error) {
            expect(error).toBeInstanceOf(HttpError);
            expect((error as HttpError).status).toBe(400);
            expect((error as HttpError).code).toBe("INVALID_LAB_TEST");
            expect((error as HttpError).message).toContain("99");
        }
    });

    test("Deduplicates test IDs within a single order request", async () => {
        let findManyCalledWith: unknown;
        const prisma = {
            doctors: {
                findUnique: mock(async () => createDoctorMock()),
            },
            consultations: {
                findUnique: mock(async () => createConsultationMock()),
            },
            lab_tests: {
                findMany: mock(async (args: unknown) => {
                    findManyCalledWith = args;
                    return createTestCatalogue();
                }),
            },
            $transaction: mock(async (callback: (tx: unknown) => Promise<unknown>) => {
                const tx = {
                    lab_orders: {
                        create: mock(async () => ({ id: 50 })),
                        findUniqueOrThrow: mock(async () => createOrderResult()),
                    },
                    lab_order_items: {
                        createMany: mock(async () => ({ count: 2 })),
                    },
                    audit_logs: { create: mock(async () => ({})) },
                };
                return callback(tx);
            }),
        } as unknown as PrismaClient;

        // Duplicate test IDs in request
        await createLabOrder(prisma, 10, 100, { test_ids: [10, 11, 10, 11] });

        // Should query with deduplicated IDs
        const calledArgs = findManyCalledWith as { where: { id: { in: number[] } } };
        expect(calledArgs.where.id.in).toHaveLength(2);
        expect(calledArgs.where.id.in).toContain(10);
        expect(calledArgs.where.id.in).toContain(11);
    });

    test("Propagates database transaction failures cleanly", async () => {
        const prisma = {
            doctors: {
                findUnique: mock(async () => createDoctorMock()),
            },
            consultations: {
                findUnique: mock(async () => createConsultationMock()),
            },
            lab_tests: {
                findMany: mock(async () => createTestCatalogue()),
            },
            $transaction: mock(async () => {
                throw new Error("DB connection lost");
            }),
        } as unknown as PrismaClient;

        expect(createLabOrder(prisma, 10, 100, { test_ids: [10, 11] })).rejects.toThrow(
            "DB connection lost",
        );
    });
});
