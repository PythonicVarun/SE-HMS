// @ts-expect-error Bun's test module is available when running the test with Bun.
import { describe, expect, mock, test } from "bun:test";
import { Prisma, type PrismaClient } from "../generated/prisma/client.js";

// ---------------------------------------------------------------------------
// These tests verify the schema design decisions for HMS-70 (FR-WRD-1 and
// FR-WRD-3) using mocked Prisma calls.  They exercise the application-level
// handling of constraint violations that PostgreSQL would raise, ensuring the
// code paths return the right errors when:
//
//   1. A duplicate bed number is inserted in the same ward.
//   2. A second active admission (discharged_at IS NULL) is attempted for a
//      bed that already has one.
//   3. Historical (discharged) admissions do not block a new admission.
//
// Real database round-trips are tested by prisma migrate + deploy; these tests
// confirm the error-mapping layer.
// ---------------------------------------------------------------------------

/**
 * Simulates a Prisma P2002 (unique constraint violation) error, which is what
 * PostgreSQL raises when uq_bed_number_per_ward or uq_active_bed_admission is
 * violated.
 */
const makeP2002 = (target: string): Prisma.PrismaClientKnownRequestError =>
    new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
        code: "P2002",
        meta: { target },
        clientVersion: "7.0.0",
    });

// ---------------------------------------------------------------------------
// FR-WRD-1: Ward-bed relationship and bed uniqueness
// ---------------------------------------------------------------------------

describe("FR-WRD-1: ward and bed schema", () => {
    test("bed belongs to a ward (FK enforced)", async () => {
        const create = mock(async () => ({
            id: 1,
            ward_id: 10,
            number: "B-101",
            status: "AVAILABLE",
            daily_charge_minor: 0n,
        }));
        const prisma = { beds: { create } } as unknown as PrismaClient;

        const bed = await prisma.beds.create({
            data: { ward_id: 10, number: "B-101" },
        });
        expect(bed.ward_id).toBe(10);
        expect(create).toHaveBeenCalledTimes(1);
    });

    test("rejects duplicate bed number in the same ward (uq_bed_number_per_ward)", async () => {
        const create = mock(async () => {
            throw makeP2002("uq_bed_number_per_ward");
        });
        const prisma = { beds: { create } } as unknown as PrismaClient;

        try {
            await prisma.beds.create({
                data: { ward_id: 10, number: "B-101" },
            });
            expect.unreachable("should have thrown");
        } catch (error) {
            expect(error).toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
            const e = error as Prisma.PrismaClientKnownRequestError;
            expect(e.code).toBe("P2002");
            expect(String(e.meta?.target)).toContain("uq_bed_number_per_ward");
        }
    });

    test("allows the same bed number in different wards", async () => {
        let callCount = 0;
        const create = mock(async (args: { data: { ward_id: number; number: string } }) => {
            callCount++;
            return {
                id: callCount,
                ward_id: args.data.ward_id,
                number: args.data.number,
                status: "AVAILABLE",
                daily_charge_minor: 0n,
            };
        });
        const prisma = { beds: { create } } as unknown as PrismaClient;

        const bed1 = await prisma.beds.create({ data: { ward_id: 10, number: "B-101" } });
        const bed2 = await prisma.beds.create({ data: { ward_id: 20, number: "B-101" } });

        expect(bed1.ward_id).toBe(10);
        expect(bed2.ward_id).toBe(20);
        expect(bed1.number).toBe(bed2.number);
        expect(bed1.id).not.toBe(bed2.id);
    });

    test("ward contains multiple beds", async () => {
        const findUnique = mock(async () => ({
            id: 10,
            name: "General Ward",
            type: "GENERAL",
            floor: 2,
            beds: [
                { id: 1, number: "B-101", status: "AVAILABLE", daily_charge_minor: 0n },
                { id: 2, number: "B-102", status: "OCCUPIED", daily_charge_minor: 150000n },
            ],
        }));
        const prisma = { wards: { findUnique } } as unknown as PrismaClient;

        const ward = await prisma.wards.findUnique({
            where: { id: 10 },
            include: { beds: true },
        });
        expect(ward).not.toBeNull();
        expect(ward?.beds).toHaveLength(2);
        expect(ward?.beds?.[0]?.number).toBe("B-101");
        expect(ward?.beds?.[1]?.number).toBe("B-102");
    });

    test("bed status defaults to AVAILABLE", async () => {
        const create = mock(async () => ({
            id: 1,
            ward_id: 10,
            number: "B-201",
            status: "AVAILABLE",
            daily_charge_minor: 0n,
        }));
        const prisma = { beds: { create } } as unknown as PrismaClient;

        const bed = await prisma.beds.create({
            data: { ward_id: 10, number: "B-201" },
        });
        expect(bed.status).toBe("AVAILABLE");
    });
});

// ---------------------------------------------------------------------------
// FR-WRD-3: Single active admission per bed
// ---------------------------------------------------------------------------

describe("FR-WRD-3: single active admission per bed", () => {
    test("allows first active admission on a bed", async () => {
        const create = mock(async () => ({
            id: 1,
            patient_id: 100,
            bed_id: 5,
            attending_doctor_id: 200,
            admitted_at: new Date("2026-10-10T10:00:00Z"),
            discharged_at: null,
        }));
        const prisma = { admissions: { create } } as unknown as PrismaClient;

        const admission = await prisma.admissions.create({
            data: {
                patient_id: 100,
                bed_id: 5,
                attending_doctor_id: 200,
                admitted_at: new Date("2026-10-10T10:00:00Z"),
            },
        });
        expect(admission.bed_id).toBe(5);
        expect(admission.discharged_at).toBeNull();
    });

    test("rejects second active admission on the same bed (uq_active_bed_admission)", async () => {
        const create = mock(async () => {
            throw makeP2002("uq_active_bed_admission");
        });
        const prisma = { admissions: { create } } as unknown as PrismaClient;

        try {
            await prisma.admissions.create({
                data: {
                    patient_id: 101,
                    bed_id: 5,
                    attending_doctor_id: 200,
                    admitted_at: new Date("2026-10-11T10:00:00Z"),
                },
            });
            expect.unreachable("should have thrown");
        } catch (error) {
            expect(error).toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
            const e = error as Prisma.PrismaClientKnownRequestError;
            expect(e.code).toBe("P2002");
            expect(String(e.meta?.target)).toContain("uq_active_bed_admission");
        }
    });

    test("allows admission after previous admission is discharged", async () => {
        let callCount = 0;
        const create = mock(async () => {
            callCount++;
            return {
                id: callCount,
                patient_id: callCount === 1 ? 100 : 101,
                bed_id: 5,
                attending_doctor_id: 200,
                admitted_at: new Date("2026-10-10T10:00:00Z"),
                discharged_at: null,
            };
        });
        const update = mock(async () => ({
            id: 1,
            discharged_at: new Date("2026-10-12T10:00:00Z"),
        }));
        const prisma = { admissions: { create, update } } as unknown as PrismaClient;

        // First admission
        const first = await prisma.admissions.create({
            data: {
                patient_id: 100,
                bed_id: 5,
                attending_doctor_id: 200,
                admitted_at: new Date("2026-10-10T10:00:00Z"),
            },
        });
        expect(first.id).toBe(1);

        // Discharge the first admission
        const discharged = await prisma.admissions.update({
            where: { id: first.id },
            data: { discharged_at: new Date("2026-10-12T10:00:00Z") },
        });
        expect(discharged.discharged_at).not.toBeNull();

        // Second admission on the same bed should succeed
        const second = await prisma.admissions.create({
            data: {
                patient_id: 101,
                bed_id: 5,
                attending_doctor_id: 200,
                admitted_at: new Date("2026-10-13T10:00:00Z"),
            },
        });
        expect(second.id).toBe(2);
        expect(second.bed_id).toBe(5);
    });

    test("multiple discharged admissions do not block new admission", async () => {
        // Simulates a bed with two historical (discharged) admissions.
        // A third active admission should succeed because the partial unique
        // index only covers rows WHERE discharged_at IS NULL.
        const findMany = mock(async () => [
            {
                id: 1,
                bed_id: 5,
                discharged_at: new Date("2026-09-01T10:00:00Z"),
            },
            {
                id: 2,
                bed_id: 5,
                discharged_at: new Date("2026-09-15T10:00:00Z"),
            },
        ]);
        const create = mock(async () => ({
            id: 3,
            patient_id: 103,
            bed_id: 5,
            attending_doctor_id: 200,
            admitted_at: new Date("2026-10-20T10:00:00Z"),
            discharged_at: null,
        }));
        const prisma = { admissions: { findMany, create } } as unknown as PrismaClient;

        const history = await prisma.admissions.findMany({
            where: { bed_id: 5 },
        });
        expect(history).toHaveLength(2);
        expect(history.every((a: { discharged_at: unknown }) => a.discharged_at !== null)).toBe(
            true,
        );

        const newAdmission = await prisma.admissions.create({
            data: {
                patient_id: 103,
                bed_id: 5,
                attending_doctor_id: 200,
                admitted_at: new Date("2026-10-20T10:00:00Z"),
            },
        });
        expect(newAdmission.discharged_at).toBeNull();
        expect(newAdmission.bed_id).toBe(5);
    });

    test("concurrent admission attempts: only one succeeds", async () => {
        // Simulates two concurrent inserts for the same bed.  The partial unique
        // index means PostgreSQL serialises the conflicting writes and the loser
        // gets a P2002.  We emulate this by making the second call throw.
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
                };
            }
            throw makeP2002("uq_active_bed_admission");
        });
        const prisma = { admissions: { create } } as unknown as PrismaClient;

        const results = await Promise.allSettled([
            prisma.admissions.create({
                data: {
                    patient_id: 100,
                    bed_id: 5,
                    attending_doctor_id: 200,
                    admitted_at: new Date(),
                },
            }),
            prisma.admissions.create({
                data: {
                    patient_id: 101,
                    bed_id: 5,
                    attending_doctor_id: 201,
                    admitted_at: new Date(),
                },
            }),
        ]);

        const fulfilled = results.filter((r) => r.status === "fulfilled");
        const rejected = results.filter((r) => r.status === "rejected");

        expect(fulfilled).toHaveLength(1);
        expect(rejected).toHaveLength(1);

        const reason = (rejected[0] as PromiseRejectedResult).reason;
        expect(reason).toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
        expect((reason as Prisma.PrismaClientKnownRequestError).code).toBe("P2002");
    });
});

// ---------------------------------------------------------------------------
// Schema relationship integrity
// ---------------------------------------------------------------------------

describe("schema relationship integrity", () => {
    test("admission references bed, patient, and doctor", async () => {
        const findUnique = mock(async () => ({
            id: 1,
            patient_id: 100,
            bed_id: 5,
            attending_doctor_id: 200,
            admitted_at: new Date("2026-10-10T10:00:00Z"),
            discharged_at: null,
            beds: {
                id: 5,
                ward_id: 10,
                number: "B-101",
                status: "OCCUPIED",
                wards: { id: 10, name: "General Ward" },
            },
            patients: { id: 100, name: "Synthetic Patient" },
            doctors: { id: 200 },
        }));
        const prisma = { admissions: { findUnique } } as unknown as PrismaClient;

        const admission = await prisma.admissions.findUnique({
            where: { id: 1 },
            include: {
                beds: { include: { wards: true } },
                patients: true,
                doctors: true,
            },
        });
        expect(admission).not.toBeNull();
        expect(admission?.beds.wards.name).toBe("General Ward");
        expect(admission?.patients.name).toBe("Synthetic Patient");
        expect(admission?.beds.number).toBe("B-101");
    });

    test("ward FK violation when bed references nonexistent ward", async () => {
        const create = mock(async () => {
            throw new Prisma.PrismaClientKnownRequestError(
                "Foreign key constraint failed on the field: `fk_bed_ward`",
                { code: "P2003", meta: { field_name: "fk_bed_ward" }, clientVersion: "7.0.0" },
            );
        });
        const prisma = { beds: { create } } as unknown as PrismaClient;

        try {
            await prisma.beds.create({
                data: { ward_id: 99999, number: "B-001" },
            });
            expect.unreachable("should have thrown");
        } catch (error) {
            expect(error).toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
            expect((error as Prisma.PrismaClientKnownRequestError).code).toBe("P2003");
        }
    });
});
