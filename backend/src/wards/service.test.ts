// @ts-expect-error Bun's test module is available when running the test with Bun.
import { describe, expect, mock, test } from "bun:test";
import { Prisma, type PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";
import {
    createAdmission,
    createBed,
    createWard,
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

describe("FR-WRD-3: Database-enforced single active admission", () => {
    test("createAdmission succeeds for first active admission on a bed", async () => {
        const create = mock(async () => ({
            id: 1,
            patient_id: 100,
            bed_id: 5,
            attending_doctor_id: 200,
            admitted_at: new Date("2026-10-10T10:00:00Z"),
            discharged_at: null,
            discharge_summary: null,
        }));
        const prisma = { admissions: { create } } as unknown as PrismaClient;

        const result = await createAdmission(prisma, {
            patient_id: 100,
            bed_id: 5,
            attending_doctor_id: 200,
            admitted_at: new Date("2026-10-10T10:00:00Z"),
        });

        expect(result.id).toBe(1);
        expect(result.bed_id).toBe(5);
        expect(result.discharged_at).toBeNull();
    });

    test("createAdmission raises 409 BED_ALREADY_OCCUPIED when DB constraint uq_active_bed_admission fires", async () => {
        const create = mock(async () => {
            throw makeP2002("uq_active_bed_admission");
        });
        const prisma = { admissions: { create } } as unknown as PrismaClient;

        try {
            await createAdmission(prisma, {
                patient_id: 101,
                bed_id: 5,
                attending_doctor_id: 200,
            });
            expect.unreachable("should have thrown");
        } catch (error) {
            expect(error).toBeInstanceOf(HttpError);
            expect((error as HttpError).status).toBe(409);
            expect((error as HttpError).code).toBe("BED_ALREADY_OCCUPIED");
        }
    });

    test("concurrent admission attempts: loser receives 409 from database constraint", async () => {
        let callCount = 0;
        const create = mock(async () => {
            callCount++;
            if (callCount === 1) {
                return {
                    id: 1,
                    patient_id: 100,
                    bed_id: 5,
                    attending_doctor_id: 200,
                    admitted_at: new Date(),
                    discharged_at: null,
                    discharge_summary: null,
                };
            }
            throw makeP2002("uq_active_bed_admission");
        });
        const prisma = { admissions: { create } } as unknown as PrismaClient;

        const results = await Promise.allSettled([
            createAdmission(prisma, { patient_id: 100, bed_id: 5, attending_doctor_id: 200 }),
            createAdmission(prisma, { patient_id: 101, bed_id: 5, attending_doctor_id: 201 }),
        ]);

        const fulfilled = results.filter((r) => r.status === "fulfilled");
        const rejected = results.filter((r) => r.status === "rejected");

        expect(fulfilled).toHaveLength(1);
        expect(rejected).toHaveLength(1);
        const reason = (rejected[0] as PromiseRejectedResult).reason;
        expect(reason).toBeInstanceOf(HttpError);
        expect((reason as HttpError).status).toBe(409);
        expect((reason as HttpError).code).toBe("BED_ALREADY_OCCUPIED");
    });
});
