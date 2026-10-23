import type {
    CreateLabTestRequest,
    LabTestListResponse,
    LabTestResponse,
    UpdateLabTestRequest,
} from "@hms/shared";
import { recordAudit } from "../audit/service.js";
import { Prisma, type PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

interface LabTestRow {
    id: number;
    code: string;
    name: string;
    sample_type: string;
    price_minor: bigint;
    reference_range: string | null;
    created_at: Date;
    updated_at: Date;
}

const toResponse = (row: LabTestRow): LabTestResponse => ({
    id: row.id,
    code: row.code,
    name: row.name,
    sample_type: row.sample_type,
    price_minor: row.price_minor.toString(),
    reference_range: row.reference_range,
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString(),
});

const SELECT = {
    id: true,
    code: true,
    name: true,
    sample_type: true,
    price_minor: true,
    reference_range: true,
    created_at: true,
    updated_at: true,
} as const;

// ---------------------------------------------------------------------------
// FR-LAB-1 — Create catalogue entry
// ---------------------------------------------------------------------------

export const createLabTest = async (
    prisma: PrismaClient,
    input: CreateLabTestRequest,
    actorUserId: number,
    ipAddress?: string,
): Promise<LabTestResponse> => {
    try {
        const row = await prisma.$transaction(async (tx) => {
            const created = await tx.lab_tests.create({
                data: {
                    code: input.code,
                    name: input.name,
                    sample_type: input.sample_type,
                    price_minor: BigInt(input.price_minor),
                    reference_range: input.reference_range ?? null,
                },
                select: SELECT,
            });
            await recordAudit(tx, {
                actorUserId,
                action: "CREATE",
                entityType: "lab_tests",
                entityId: created.id,
                after: {
                    code: created.code,
                    name: created.name,
                    sample_type: created.sample_type,
                    price_minor: created.price_minor.toString(),
                    reference_range: created.reference_range,
                },
                ipAddress,
            });
            return created;
        });

        return toResponse(row);
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
            throw new HttpError(409, "DUPLICATE_TEST_CODE", "A test with this code already exists");
        }
        throw error;
    }
};

// ---------------------------------------------------------------------------
// FR-LAB-1 — List active catalogue entries
// ---------------------------------------------------------------------------

export const listLabTests = async (prisma: PrismaClient): Promise<LabTestListResponse> => {
    const rows = await prisma.lab_tests.findMany({
        where: { deleted_at: null },
        orderBy: [{ code: "asc" }],
        select: SELECT,
    });

    return { tests: rows.map(toResponse) };
};

// ---------------------------------------------------------------------------
// FR-LAB-1 — Get a single catalogue entry by ID
// ---------------------------------------------------------------------------

export const getLabTest = async (
    prisma: PrismaClient,
    testId: number,
): Promise<LabTestResponse> => {
    const row = await prisma.lab_tests.findUnique({
        where: { id: testId, deleted_at: null },
        select: SELECT,
    });

    if (row === null) {
        throw new HttpError(404, "LAB_TEST_NOT_FOUND", "Lab test was not found");
    }

    return toResponse(row);
};

// ---------------------------------------------------------------------------
// FR-LAB-1 — Update a catalogue entry
// ---------------------------------------------------------------------------

export const updateLabTest = async (
    prisma: PrismaClient,
    testId: number,
    input: UpdateLabTestRequest,
    actorUserId: number,
    ipAddress?: string,
): Promise<LabTestResponse> => {
    const data: Prisma.lab_testsUpdateInput = {};
    if (input.code !== undefined) data.code = input.code;
    if (input.name !== undefined) data.name = input.name;
    if (input.sample_type !== undefined) data.sample_type = input.sample_type;
    if (input.price_minor !== undefined) data.price_minor = BigInt(input.price_minor);
    if (input.reference_range !== undefined) data.reference_range = input.reference_range;

    try {
        const row = await prisma.$transaction(async (tx) => {
            const existing = await tx.lab_tests.findUnique({
                where: { id: testId, deleted_at: null },
                select: SELECT,
            });
            if (existing === null) {
                throw new HttpError(404, "LAB_TEST_NOT_FOUND", "Lab test was not found");
            }
            const updated = await tx.lab_tests.update({
                where: { id: testId },
                data,
                select: SELECT,
            });
            await recordAudit(tx, {
                actorUserId,
                action: "UPDATE",
                entityType: "lab_tests",
                entityId: testId,
                before: {
                    code: existing.code,
                    name: existing.name,
                    sample_type: existing.sample_type,
                    price_minor: existing.price_minor.toString(),
                    reference_range: existing.reference_range,
                },
                after: {
                    code: updated.code,
                    name: updated.name,
                    sample_type: updated.sample_type,
                    price_minor: updated.price_minor.toString(),
                    reference_range: updated.reference_range,
                },
                ipAddress,
            });
            return updated;
        });

        return toResponse(row);
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
            throw new HttpError(409, "DUPLICATE_TEST_CODE", "A test with this code already exists");
        }
        throw error;
    }
};

// ---------------------------------------------------------------------------
// FR-LAB-1 — Deactivate (soft delete) a catalogue entry
// ---------------------------------------------------------------------------

export const deactivateLabTest = async (
    prisma: PrismaClient,
    testId: number,
    actorUserId: number,
    ipAddress?: string,
): Promise<void> => {
    await prisma.$transaction(async (tx) => {
        const existing = await tx.lab_tests.findUnique({
            where: { id: testId, deleted_at: null },
            select: { id: true },
        });
        if (existing === null) {
            throw new HttpError(404, "LAB_TEST_NOT_FOUND", "Lab test was not found");
        }
        const deletedAt = new Date();
        await tx.lab_tests.update({
            where: { id: testId },
            data: { deleted_at: deletedAt },
        });
        await recordAudit(tx, {
            actorUserId,
            action: "DELETE",
            entityType: "lab_tests",
            entityId: testId,
            before: { deleted_at: null },
            after: { deleted_at: deletedAt.toISOString() },
            ipAddress,
        });
    });
};
