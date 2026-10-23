// @ts-expect-error Bun's test module is available when running the test with Bun.
import { describe, expect, mock, test } from "bun:test";
import { Prisma, type PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";
import {
    createLabTest,
    deactivateLabTest,
    getLabTest,
    listLabTests,
    updateLabTest,
} from "./service.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const validCreateInput = {
    code: "CBC-001",
    name: "Complete Blood Count",
    sample_type: "Blood",
    price_minor: 150000,
    reference_range: "WBC 4000-11000/µL",
};

const createLabTestRow = (
    overrides?: Partial<{
        id: number;
        code: string;
        name: string;
        sample_type: string;
        price_minor: bigint;
        reference_range: string | null;
        deleted_at: Date | null;
    }>,
) => ({
    id: 1,
    code: "CBC-001",
    name: "Complete Blood Count",
    sample_type: "Blood",
    price_minor: 150000n,
    reference_range: "WBC 4000-11000/µL",
    deleted_at: null,
    created_at: new Date("2026-10-07T09:00:00Z"),
    updated_at: new Date("2026-10-07T09:00:00Z"),
    ...overrides,
});

// ---------------------------------------------------------------------------
// FR-LAB-1 — Create lab test
// ---------------------------------------------------------------------------

describe("FR-LAB-1 — Create lab test catalogue entry", () => {
    test("Admin can create a valid catalogue entry", async () => {
        const prismaMock = {
            lab_tests: {
                create: mock(async () => createLabTestRow()),
            },
        } as unknown as PrismaClient;

        const result = await createLabTest(prismaMock, validCreateInput);

        expect(result.id).toBe(1);
        expect(result.code).toBe("CBC-001");
        expect(result.name).toBe("Complete Blood Count");
        expect(result.sample_type).toBe("Blood");
        expect(result.price_minor).toBe("150000");
        expect(result.reference_range).toBe("WBC 4000-11000/µL");
    });

    test("Duplicate test code is rejected with 409", async () => {
        const prismaMock = {
            lab_tests: {
                create: mock(async () => {
                    throw new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
                        code: "P2002",
                        clientVersion: "7.0.0",
                        meta: { target: ["code"] },
                    });
                }),
            },
        } as unknown as PrismaClient;

        try {
            await createLabTest(prismaMock, validCreateInput);
            expect(true).toBe(false); // should not reach here
        } catch (error) {
            expect(error).toBeInstanceOf(HttpError);
            expect((error as HttpError).status).toBe(409);
            expect((error as HttpError).code).toBe("DUPLICATE_TEST_CODE");
        }
    });

    test("Entry with null reference_range is accepted", async () => {
        const prismaMock = {
            lab_tests: {
                create: mock(async () => createLabTestRow({ reference_range: null })),
            },
        } as unknown as PrismaClient;

        const result = await createLabTest(prismaMock, {
            ...validCreateInput,
            reference_range: null,
        });

        expect(result.reference_range).toBeNull();
    });
});

// ---------------------------------------------------------------------------
// FR-LAB-1 — List lab tests
// ---------------------------------------------------------------------------

describe("FR-LAB-1 — List lab test catalogue entries", () => {
    test("Returns active catalogue entries", async () => {
        const prismaMock = {
            lab_tests: {
                findMany: mock(async () => [
                    createLabTestRow({ id: 1, code: "CBC-001" }),
                    createLabTestRow({ id: 2, code: "LFT-001", name: "Liver Function Test" }),
                ]),
            },
        } as unknown as PrismaClient;

        const result = await listLabTests(prismaMock);

        expect(result.tests).toHaveLength(2);
        expect(result.tests[0]?.code).toBe("CBC-001");
        expect(result.tests[1]?.code).toBe("LFT-001");
    });

    test("Returns empty list when no tests exist", async () => {
        const prismaMock = {
            lab_tests: {
                findMany: mock(async () => []),
            },
        } as unknown as PrismaClient;

        const result = await listLabTests(prismaMock);
        expect(result.tests).toHaveLength(0);
    });
});

// ---------------------------------------------------------------------------
// FR-LAB-1 — Get single lab test
// ---------------------------------------------------------------------------

describe("FR-LAB-1 — Get single lab test", () => {
    test("Returns a lab test by ID", async () => {
        const prismaMock = {
            lab_tests: {
                findUnique: mock(async () => createLabTestRow()),
            },
        } as unknown as PrismaClient;

        const result = await getLabTest(prismaMock, 1);
        expect(result.id).toBe(1);
        expect(result.code).toBe("CBC-001");
    });

    test("Returns 404 for non-existent test", async () => {
        const prismaMock = {
            lab_tests: {
                findUnique: mock(async () => null),
            },
        } as unknown as PrismaClient;

        try {
            await getLabTest(prismaMock, 999);
            expect(true).toBe(false);
        } catch (error) {
            expect(error).toBeInstanceOf(HttpError);
            expect((error as HttpError).status).toBe(404);
            expect((error as HttpError).code).toBe("LAB_TEST_NOT_FOUND");
        }
    });
});

// ---------------------------------------------------------------------------
// FR-LAB-1 — Update lab test
// ---------------------------------------------------------------------------

describe("FR-LAB-1 — Update lab test catalogue entry", () => {
    test("Updates name and price of an existing entry", async () => {
        const prismaMock = {
            lab_tests: {
                findUnique: mock(async () => createLabTestRow()),
                update: mock(async () =>
                    createLabTestRow({
                        name: "CBC (Updated)",
                        price_minor: 200000n,
                    }),
                ),
            },
        } as unknown as PrismaClient;

        const result = await updateLabTest(prismaMock, 1, {
            name: "CBC (Updated)",
            price_minor: 200000,
        });

        expect(result.name).toBe("CBC (Updated)");
        expect(result.price_minor).toBe("200000");
    });

    test("Updates code of an existing entry", async () => {
        const prismaMock = {
            lab_tests: {
                findUnique: mock(async () => createLabTestRow()),
                update: mock(async () =>
                    createLabTestRow({
                        code: "CBC-002",
                    }),
                ),
            },
        } as unknown as PrismaClient;

        const result = await updateLabTest(prismaMock, 1, {
            code: "CBC-002",
        });

        expect(result.code).toBe("CBC-002");
    });

    test("Rejects duplicate code on update with 409", async () => {
        const prismaMock = {
            lab_tests: {
                findUnique: mock(async () => createLabTestRow()),
                update: mock(async () => {
                    throw new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
                        code: "P2002",
                        clientVersion: "7.0.0",
                        meta: { target: ["code"] },
                    });
                }),
            },
        } as unknown as PrismaClient;

        try {
            await updateLabTest(prismaMock, 1, { code: "EXISTING-CODE" });
            expect(true).toBe(false);
        } catch (error) {
            expect(error).toBeInstanceOf(HttpError);
            expect((error as HttpError).status).toBe(409);
            expect((error as HttpError).code).toBe("DUPLICATE_TEST_CODE");
        }
    });

    test("Returns 404 when updating non-existent test", async () => {
        const prismaMock = {
            lab_tests: {
                findUnique: mock(async () => null),
            },
        } as unknown as PrismaClient;

        try {
            await updateLabTest(prismaMock, 999, { name: "New Name" });
            expect(true).toBe(false);
        } catch (error) {
            expect(error).toBeInstanceOf(HttpError);
            expect((error as HttpError).status).toBe(404);
        }
    });
});

// ---------------------------------------------------------------------------
// FR-LAB-1 — Deactivate lab test
// ---------------------------------------------------------------------------

describe("FR-LAB-1 — Deactivate lab test catalogue entry", () => {
    test("Soft-deletes an active entry", async () => {
        let updateCalledWith: unknown;
        const prismaMock = {
            lab_tests: {
                findUnique: mock(async () => createLabTestRow()),
                update: mock(async (args: unknown) => {
                    updateCalledWith = args;
                    return createLabTestRow({ deleted_at: new Date() });
                }),
            },
        } as unknown as PrismaClient;

        await deactivateLabTest(prismaMock, 1);
        expect(updateCalledWith).toMatchObject({
            where: { id: 1 },
            data: { deleted_at: expect.any(Date) },
        });
    });

    test("Returns 404 for already-deactivated entry", async () => {
        const prismaMock = {
            lab_tests: {
                findUnique: mock(async () => null),
            },
        } as unknown as PrismaClient;

        try {
            await deactivateLabTest(prismaMock, 999);
            expect(true).toBe(false);
        } catch (error) {
            expect(error).toBeInstanceOf(HttpError);
            expect((error as HttpError).status).toBe(404);
        }
    });
});
