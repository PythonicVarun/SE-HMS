// @ts-expect-error Bun's test module is available when running the test with Bun.
import { describe, expect, mock, test } from "bun:test";
import { Prisma, type PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";
import {
    createAdmission,
    createBed,
    createWard,
    dischargeAdmission,
    getBed,
    getWard,
    listBeds,
    listWards,
    updateBed,
    updateWard,
} from "./service.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const makeP2002 = (target: string): Prisma.PrismaClientKnownRequestError =>
    new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
        code: "P2002",
        meta: { target },
        clientVersion: "7.0.0",
    });

// ---------------------------------------------------------------------------
// FR-WRD-1: Ward service operations
// ---------------------------------------------------------------------------

describe("FR-WRD-1: Ward service operations", () => {
    test("createWard creates a ward with name, type, and floor", async () => {
        const create = mock(async () => ({
            id: 1,
            name: "General Ward A",
            type: "GENERAL",
            floor: 2,
        }));
        const prisma = { wards: { create } } as unknown as PrismaClient;

        const result = await createWard(prisma, {
            name: "General Ward A",
            type: "GENERAL",
            floor: 2,
        });

        expect(result.id).toBe(1);
        expect(result.name).toBe("General Ward A");
        expect(result.type).toBe("GENERAL");
        expect(result.floor).toBe(2);
    });

    test("getWard returns ward details without beds by default", async () => {
        const findUnique = mock(async () => ({
            id: 1,
            name: "ICU",
            type: "INTENSIVE_CARE",
            floor: 3,
        }));
        const prisma = { wards: { findUnique } } as unknown as PrismaClient;

        const result = await getWard(prisma, 1);
        expect(result.id).toBe(1);
        expect(result.beds).toBeUndefined();
    });

    test("getWard with includeBeds returns associated beds", async () => {
        const findUnique = mock(async () => ({
            id: 1,
            name: "General Ward",
            type: "GENERAL",
            floor: 1,
            beds: [
                {
                    id: 10,
                    ward_id: 1,
                    number: "B-101",
                    status: "AVAILABLE",
                    daily_charge_minor: 100000n,
                },
            ],
        }));
        const prisma = { wards: { findUnique } } as unknown as PrismaClient;

        const result = await getWard(prisma, 1, true);
        expect(result.beds).toHaveLength(1);
        expect(result.beds?.[0]?.daily_charge_minor).toBe("100000");
    });

    test("getWard throws 404 when ward not found", async () => {
        const findUnique = mock(async () => null);
        const prisma = { wards: { findUnique } } as unknown as PrismaClient;

        try {
            await getWard(prisma, 999);
            expect.unreachable("should have thrown");
        } catch (error) {
            expect(error).toBeInstanceOf(HttpError);
            expect((error as HttpError).status).toBe(404);
            expect((error as HttpError).code).toBe("WARD_NOT_FOUND");
        }
    });

    test("listWards returns multiple wards", async () => {
        const findMany = mock(async () => [
            { id: 1, name: "General Ward", type: "GENERAL", floor: 1 },
            { id: 2, name: "ICU", type: "INTENSIVE_CARE", floor: 2 },
        ]);
        const prisma = { wards: { findMany } } as unknown as PrismaClient;

        const result = await listWards(prisma);
        expect(result).toHaveLength(2);
        expect(result[0]?.name).toBe("General Ward");
        expect(result[1]?.name).toBe("ICU");
    });

    test("updateWard modifies specified fields", async () => {
        const findUnique = mock(async () => ({ id: 1 }));
        const update = mock(async () => ({
            id: 1,
            name: "Renamed Ward",
            type: "GENERAL",
            floor: 3,
        }));
        const prisma = { wards: { findUnique, update } } as unknown as PrismaClient;

        const result = await updateWard(prisma, 1, { name: "Renamed Ward", floor: 3 });
        expect(result.name).toBe("Renamed Ward");
        expect(result.floor).toBe(3);
    });

    test("updateWard throws 404 when ward not found", async () => {
        const findUnique = mock(async () => null);
        const prisma = { wards: { findUnique } } as unknown as PrismaClient;

        try {
            await updateWard(prisma, 999, { name: "New Name" });
            expect.unreachable("should have thrown");
        } catch (error) {
            expect(error).toBeInstanceOf(HttpError);
            expect((error as HttpError).status).toBe(404);
        }
    });

    test("updateWard rejects an empty update", async () => {
        const prisma = {} as PrismaClient;

        try {
            await updateWard(prisma, 1, {});
            expect.unreachable("should have thrown");
        } catch (error) {
            expect(error).toBeInstanceOf(HttpError);
            expect((error as HttpError).status).toBe(400);
            expect((error as HttpError).code).toBe("VALIDATION_FAILED");
        }
    });
});

// ---------------------------------------------------------------------------
// FR-WRD-1: Bed service operations
// ---------------------------------------------------------------------------

describe("FR-WRD-1: Bed service operations", () => {
    test("createBed adds a bed to an existing ward", async () => {
        const findUnique = mock(async () => ({ id: 1 }));
        const create = mock(async () => ({
            id: 10,
            ward_id: 1,
            number: "B-101",
            status: "AVAILABLE",
            daily_charge_minor: 120000n,
        }));
        const prisma = {
            wards: { findUnique },
            beds: { create },
        } as unknown as PrismaClient;

        const result = await createBed(prisma, 1, {
            number: "B-101",
            daily_charge_minor: 120000,
        });

        expect(result.id).toBe(10);
        expect(result.ward_id).toBe(1);
        expect(result.number).toBe("B-101");
        expect(result.daily_charge_minor).toBe("120000");
    });

    test("createBed throws 404 when target ward does not exist", async () => {
        const findUnique = mock(async () => null);
        const prisma = { wards: { findUnique } } as unknown as PrismaClient;

        try {
            await createBed(prisma, 999, { number: "B-101" });
            expect.unreachable("should have thrown");
        } catch (error) {
            expect(error).toBeInstanceOf(HttpError);
            expect((error as HttpError).status).toBe(404);
            expect((error as HttpError).code).toBe("WARD_NOT_FOUND");
        }
    });

    test("createBed throws 409 when bed number is duplicate in the same ward", async () => {
        const findUnique = mock(async () => ({ id: 1 }));
        const create = mock(async () => {
            throw makeP2002("uq_bed_number_per_ward");
        });
        const prisma = {
            wards: { findUnique },
            beds: { create },
        } as unknown as PrismaClient;

        try {
            await createBed(prisma, 1, { number: "B-101" });
            expect.unreachable("should have thrown");
        } catch (error) {
            expect(error).toBeInstanceOf(HttpError);
            expect((error as HttpError).status).toBe(409);
            expect((error as HttpError).code).toBe("DUPLICATE_BED_NUMBER");
        }
    });

    test("getBed returns bed details", async () => {
        const findUnique = mock(async () => ({
            id: 10,
            ward_id: 1,
            number: "B-101",
            status: "AVAILABLE",
            daily_charge_minor: 0n,
        }));
        const prisma = { beds: { findUnique } } as unknown as PrismaClient;

        const result = await getBed(prisma, 10);
        expect(result.id).toBe(10);
        expect(result.number).toBe("B-101");
        expect(result.status).toBe("AVAILABLE");
    });

    test("getBed throws 404 when bed does not exist", async () => {
        const findUnique = mock(async () => null);
        const prisma = { beds: { findUnique } } as unknown as PrismaClient;

        try {
            await getBed(prisma, 999);
            expect.unreachable("should have thrown");
        } catch (error) {
            expect(error).toBeInstanceOf(HttpError);
            expect((error as HttpError).status).toBe(404);
            expect((error as HttpError).code).toBe("BED_NOT_FOUND");
        }
    });

    test("listBeds returns all beds in a ward", async () => {
        const findUnique = mock(async () => ({ id: 1 }));
        const findMany = mock(async () => [
            {
                id: 1,
                ward_id: 1,
                number: "B-101",
                status: "AVAILABLE",
                daily_charge_minor: 0n,
            },
            {
                id: 2,
                ward_id: 1,
                number: "B-102",
                status: "OCCUPIED",
                daily_charge_minor: 150000n,
            },
        ]);
        const prisma = {
            wards: { findUnique },
            beds: { findMany },
        } as unknown as PrismaClient;

        const result = await listBeds(prisma, 1);
        expect(result).toHaveLength(2);
        expect(result[0]?.number).toBe("B-101");
        expect(result[1]?.number).toBe("B-102");
    });

    test("updateBed updates bed status and charge", async () => {
        const findUnique = mock(async () => ({ id: 10 }));
        const update = mock(async () => ({
            id: 10,
            ward_id: 1,
            number: "B-101",
            status: "MAINTENANCE",
            daily_charge_minor: 200000n,
        }));
        const prisma = { beds: { findUnique, update } } as unknown as PrismaClient;

        const result = await updateBed(prisma, 10, {
            status: "MAINTENANCE",
            daily_charge_minor: 200000,
        });

        expect(result.status).toBe("MAINTENANCE");
        expect(result.daily_charge_minor).toBe("200000");
    });

    test("updateBed throws 409 on duplicate bed number", async () => {
        const findUnique = mock(async () => ({ id: 10 }));
        const update = mock(async () => {
            throw makeP2002("uq_bed_number_per_ward");
        });
        const prisma = { beds: { findUnique, update } } as unknown as PrismaClient;

        try {
            await updateBed(prisma, 10, { number: "B-102" });
            expect.unreachable("should have thrown");
        } catch (error) {
            expect(error).toBeInstanceOf(HttpError);
            expect((error as HttpError).status).toBe(409);
            expect((error as HttpError).code).toBe("DUPLICATE_BED_NUMBER");
        }
    });

    test("updateBed rejects an empty update", async () => {
        const prisma = {} as PrismaClient;

        try {
            await updateBed(prisma, 10, {});
            expect.unreachable("should have thrown");
        } catch (error) {
            expect(error).toBeInstanceOf(HttpError);
            expect((error as HttpError).status).toBe(400);
            expect((error as HttpError).code).toBe("VALIDATION_FAILED");
        }
    });
});

// ---------------------------------------------------------------------------
// FR-WRD-3: Database-enforced single active admission
// ---------------------------------------------------------------------------

describe("FR-WRD-2 and FR-WRD-4: admission and discharge", () => {
    test("createAdmission claims an available bed in the same transaction", async () => {
        const row = {
            id: 1,
            patient_id: 100,
            bed_id: 5,
            attending_doctor_id: 200,
            admitted_at: new Date("2026-10-10T10:00:00Z"),
            discharged_at: null,
            discharge_summary: null,
        };
        const create = mock(async () => row);
        const update = mock(async () => ({ id: 5 }));
        const tx = {
            beds: { findUnique: mock(async () => ({ id: 5, status: "AVAILABLE" })), update },
            admissions: { create },
            audit_logs: { create: mock(async () => ({})) },
        };
        const prisma = {
            $transaction: mock(async (callback: (tx: unknown) => Promise<unknown>) => callback(tx)),
        } as unknown as PrismaClient;

        const result = await createAdmission(
            prisma,
            {
                patient_id: 100,
                bed_id: 5,
                attending_doctor_id: 200,
                admitted_at: new Date("2026-10-10T10:00:00Z"),
            },
            9,
        );

        expect(result.id).toBe(1);
        expect(result.discharged_at).toBeNull();
        expect(update).toHaveBeenCalledWith({
            where: { id: 5 },
            data: { status: "OCCUPIED" },
        });
    });

    test("createAdmission rejects a bed that is not available", async () => {
        const create = mock(async () => ({}));
        const tx = {
            beds: { findUnique: mock(async () => ({ id: 5, status: "MAINTENANCE" })) },
            admissions: { create },
        };
        const prisma = {
            $transaction: mock(async (callback: (tx: unknown) => Promise<unknown>) => callback(tx)),
        } as unknown as PrismaClient;

        await expect(
            createAdmission(prisma, { patient_id: 100, bed_id: 5, attending_doctor_id: 200 }, 9),
        ).rejects.toMatchObject({ status: 409, code: "BED_NOT_AVAILABLE" });
        expect(create).not.toHaveBeenCalled();
    });

    test("createAdmission maps the active-bed constraint to 409", async () => {
        const tx = {
            beds: { findUnique: mock(async () => ({ id: 5, status: "AVAILABLE" })) },
            admissions: {
                create: mock(async () => {
                    throw makeP2002("uq_active_bed_admission");
                }),
            },
        };
        const prisma = {
            $transaction: mock(async (callback: (tx: unknown) => Promise<unknown>) => callback(tx)),
        } as unknown as PrismaClient;

        await expect(
            createAdmission(prisma, { patient_id: 100, bed_id: 5, attending_doctor_id: 200 }, 9),
        ).rejects.toMatchObject({ status: 409, code: "BED_ALREADY_OCCUPIED" });
    });

    test("discharge releases the bed and posts its charge to the encounter invoice", async () => {
        const dischargedAt = new Date();
        const admission = {
            id: 1,
            patient_id: 100,
            bed_id: 5,
            attending_doctor_id: 200,
            admitted_at: new Date(dischargedAt.getTime() - 86_400_000),
            discharged_at: dischargedAt,
            discharge_summary: "Stable for discharge",
            beds: { number: "B-101", daily_charge_minor: 200000n },
        };
        const createCharge = mock(async () => ({ id: 10 }));
        const updateBed = mock(async () => ({ id: 5 }));
        const tx = {
            admissions: {
                updateMany: mock(async () => ({ count: 1 })),
                findUnique: mock(async () => admission),
            },
            beds: { update: updateBed },
            invoice_line_items: { findFirst: mock(async () => null), create: createCharge },
            appointments: { findUnique: mock(async () => ({ patient_id: 100 })) },
            invoices: {
                findUnique: mock(async () => null),
                upsert: mock(async () => ({
                    id: 20,
                    patient_id: 100,
                    status: "DRAFT",
                    total_minor: 0n,
                })),
                update: mock(async () => ({ total_minor: 200000n })),
            },
            audit_logs: { create: mock(async () => ({})) },
        };
        const prisma = {
            $transaction: mock(async (callback: (tx: unknown) => Promise<unknown>) => callback(tx)),
        } as unknown as PrismaClient;

        const result = await dischargeAdmission(
            prisma,
            1,
            {
                encounter_id: 42,
                discharge_summary: "Stable for discharge",
            },
            9,
        );

        expect(result.discharge_summary).toBe("Stable for discharge");
        expect(updateBed).toHaveBeenCalledWith({
            where: { id: 5 },
            data: { status: "AVAILABLE" },
        });
        expect(createCharge).toHaveBeenCalledWith({
            data: expect.objectContaining({
                invoice_id: 20,
                source_type: "BED_CHARGE",
                source_id: 1,
                unit_price_minor: 200000n,
            }),
        });
    });

    test("discharge rejects a missing or previously discharged admission", async () => {
        const tx = {
            admissions: {
                updateMany: mock(async () => ({ count: 0 })),
                findUnique: mock(async () => ({ id: 1 })),
            },
        };
        const prisma = {
            $transaction: mock(async (callback: (tx: unknown) => Promise<unknown>) => callback(tx)),
        } as unknown as PrismaClient;

        await expect(
            dischargeAdmission(prisma, 1, { encounter_id: 42, discharge_summary: "Stable" }, 9),
        ).rejects.toMatchObject({ status: 409, code: "ADMISSION_ALREADY_DISCHARGED" });
    });
});
