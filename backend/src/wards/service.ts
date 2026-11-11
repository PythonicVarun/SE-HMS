import type {
    AdmissionResponse,
    BedResponse,
    BedStatus,
    CreateAdmissionRequest,
    CreateBedRequest,
    CreateWardRequest,
    UpdateBedRequest,
    UpdateWardRequest,
    WardResponse,
} from "@hms/shared";
import { recordAudit } from "../audit/service.js";
import { postBedChargeInTransaction } from "../billing/service.js";
import { Prisma, type PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

interface BedRow {
    id: number;
    ward_id: number;
    number: string;
    status: BedStatus;
    daily_charge_minor: bigint;
}

interface WardRow {
    id: number;
    name: string;
    type: string;
    floor: number;
    beds?: BedRow[];
}

export interface CreateAdmissionInput extends Omit<CreateAdmissionRequest, "admitted_at"> {
    admitted_at?: Date;
}

export interface DischargeAdmissionInput {
    encounter_id: number;
    discharge_summary: string;
}

const toAdmissionResponse = (row: {
    id: number;
    patient_id: number;
    bed_id: number;
    attending_doctor_id: number;
    admitted_at: Date;
    discharged_at: Date | null;
    discharge_summary: string | null;
}): AdmissionResponse => ({
    id: row.id,
    patient_id: row.patient_id,
    bed_id: row.bed_id,
    attending_doctor_id: row.attending_doctor_id,
    admitted_at: row.admitted_at.toISOString(),
    discharged_at: row.discharged_at?.toISOString() ?? null,
    discharge_summary: row.discharge_summary,
});

const toBedResponse = (row: BedRow): BedResponse => ({
    id: row.id,
    ward_id: row.ward_id,
    number: row.number,
    status: row.status,
    daily_charge_minor: row.daily_charge_minor.toString(),
});

const toWardResponse = (row: WardRow): WardResponse => ({
    id: row.id,
    name: row.name,
    type: row.type,
    floor: row.floor,
    ...(row.beds !== undefined ? { beds: row.beds.map(toBedResponse) } : {}),
});

const WARD_SELECT = {
    id: true,
    name: true,
    type: true,
    floor: true,
} as const;

const BED_SELECT = {
    id: true,
    ward_id: true,
    number: true,
    status: true,
    daily_charge_minor: true,
} as const;

// ---------------------------------------------------------------------------
// FR-WRD-1: Ward management
// ---------------------------------------------------------------------------

export const createWard = async (
    prisma: PrismaClient,
    input: CreateWardRequest,
): Promise<WardResponse> => {
    const row = await prisma.wards.create({
        data: {
            name: input.name,
            type: input.type,
            floor: input.floor,
        },
        select: WARD_SELECT,
    });

    return toWardResponse(row);
};

export const getWard = async (
    prisma: PrismaClient,
    wardId: number,
    includeBeds = false,
): Promise<WardResponse> => {
    const row = await prisma.wards.findUnique({
        where: { id: wardId },
        select: {
            ...WARD_SELECT,
            ...(includeBeds
                ? { beds: { select: BED_SELECT, orderBy: { number: "asc" as const } } }
                : {}),
        },
    });

    if (row === null) {
        throw new HttpError(404, "WARD_NOT_FOUND", "Ward was not found");
    }

    return toWardResponse(row as WardRow);
};

export const listWards = async (
    prisma: PrismaClient,
    includeBeds = false,
): Promise<WardResponse[]> => {
    const rows = await prisma.wards.findMany({
        orderBy: [{ floor: "asc" }, { name: "asc" }],
        select: {
            ...WARD_SELECT,
            ...(includeBeds
                ? { beds: { select: BED_SELECT, orderBy: { number: "asc" as const } } }
                : {}),
        },
    });

    return rows.map((row) => toWardResponse(row as WardRow));
};

export const updateWard = async (
    prisma: PrismaClient,
    wardId: number,
    input: UpdateWardRequest,
): Promise<WardResponse> => {
    if (Object.keys(input).length === 0) {
        throw new HttpError(400, "VALIDATION_FAILED", "Enter at least one ward field to update");
    }

    const existing = await prisma.wards.findUnique({
        where: { id: wardId },
        select: { id: true },
    });

    if (existing === null) {
        throw new HttpError(404, "WARD_NOT_FOUND", "Ward was not found");
    }

    const data: Prisma.wardsUpdateInput = {};
    if (input.name !== undefined) data.name = input.name;
    if (input.type !== undefined) data.type = input.type;
    if (input.floor !== undefined) data.floor = input.floor;

    const row = await prisma.wards.update({
        where: { id: wardId },
        data,
        select: WARD_SELECT,
    });

    return toWardResponse(row);
};

// ---------------------------------------------------------------------------
// FR-WRD-1: Bed management
// ---------------------------------------------------------------------------

export const createBed = async (
    prisma: PrismaClient,
    wardId: number,
    input: CreateBedRequest,
): Promise<BedResponse> => {
    if (input.status === "OCCUPIED") {
        throw new HttpError(400, "INVALID_BED_STATUS", "Beds become occupied through admission");
    }

    const ward = await prisma.wards.findUnique({
        where: { id: wardId },
        select: { id: true },
    });

    if (ward === null) {
        throw new HttpError(404, "WARD_NOT_FOUND", "Ward was not found");
    }

    try {
        const row = await prisma.beds.create({
            data: {
                ward_id: wardId,
                number: input.number,
                status: input.status ?? "AVAILABLE",
                daily_charge_minor:
                    input.daily_charge_minor !== undefined ? BigInt(input.daily_charge_minor) : 0n,
            },
            select: BED_SELECT,
        });

        return toBedResponse(row);
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError) {
            if (error.code === "P2002") {
                throw new HttpError(
                    409,
                    "DUPLICATE_BED_NUMBER",
                    "A bed with this number already exists in this ward",
                );
            }
            if (error.code === "P2003") {
                throw new HttpError(404, "WARD_NOT_FOUND", "Ward was not found");
            }
        }
        throw error;
    }
};

export const getBed = async (prisma: PrismaClient, bedId: number): Promise<BedResponse> => {
    const row = await prisma.beds.findUnique({
        where: { id: bedId },
        select: BED_SELECT,
    });

    if (row === null) {
        throw new HttpError(404, "BED_NOT_FOUND", "Bed was not found");
    }

    return toBedResponse(row);
};

export const listBeds = async (prisma: PrismaClient, wardId: number): Promise<BedResponse[]> => {
    const ward = await prisma.wards.findUnique({
        where: { id: wardId },
        select: { id: true },
    });

    if (ward === null) {
        throw new HttpError(404, "WARD_NOT_FOUND", "Ward was not found");
    }

    const rows = await prisma.beds.findMany({
        where: { ward_id: wardId },
        orderBy: [{ number: "asc" }],
        select: BED_SELECT,
    });

    return rows.map(toBedResponse);
};

export const updateBed = async (
    prisma: PrismaClient,
    bedId: number,
    input: UpdateBedRequest,
): Promise<BedResponse> => {
    if (Object.keys(input).length === 0) {
        throw new HttpError(400, "VALIDATION_FAILED", "Enter at least one bed field to update");
    }

    const existing = await prisma.beds.findUnique({
        where: { id: bedId },
        select: { id: true, admissions: { select: { discharged_at: true } } },
    });

    if (existing === null) {
        throw new HttpError(404, "BED_NOT_FOUND", "Bed was not found");
    }

    if (
        input.status === "OCCUPIED" ||
        (input.status !== undefined && existing.admissions?.discharged_at === null)
    ) {
        throw new HttpError(
            409,
            "BED_STATUS_MANAGED_BY_ADMISSION",
            "Use admission to change bed occupancy",
        );
    }

    const data: Prisma.bedsUpdateInput = {};
    if (input.number !== undefined) data.number = input.number;
    if (input.status !== undefined) data.status = input.status;
    if (input.daily_charge_minor !== undefined) {
        data.daily_charge_minor = BigInt(input.daily_charge_minor);
    }

    try {
        const row = await prisma.beds.update({
            where: { id: bedId },
            data,
            select: BED_SELECT,
        });

        return toBedResponse(row);
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
            throw new HttpError(
                409,
                "DUPLICATE_BED_NUMBER",
                "A bed with this number already exists in this ward",
            );
        }
        throw error;
    }
};

// ---------------------------------------------------------------------------
// FR-WRD-3: Single active admission per bed (enforced by DB constraint)
// ---------------------------------------------------------------------------

export const createAdmission = async (
    prisma: PrismaClient,
    input: CreateAdmissionInput,
    actorUserId: number,
    ipAddress?: string,
): Promise<AdmissionResponse> => {
    try {
        const row = await prisma.$transaction(async (tx) => {
            const bed = await tx.beds.findUnique({
                where: { id: input.bed_id },
                select: { id: true, status: true },
            });
            if (bed === null) {
                throw new HttpError(404, "BED_NOT_FOUND", "Bed was not found");
            }
            if (bed.status !== "AVAILABLE") {
                throw new HttpError(409, "BED_NOT_AVAILABLE", "The bed is not available");
            }

            const admission = await tx.admissions.create({
                data: {
                    patient_id: input.patient_id,
                    bed_id: input.bed_id,
                    attending_doctor_id: input.attending_doctor_id,
                    admitted_at: input.admitted_at ?? new Date(),
                },
            });
            await tx.beds.update({
                where: { id: input.bed_id },
                data: { status: "OCCUPIED" },
            });
            await recordAudit(tx, {
                actorUserId,
                action: "CREATE",
                entityType: "admissions",
                entityId: admission.id,
                after: {
                    patient_id: admission.patient_id,
                    bed_id: admission.bed_id,
                    attending_doctor_id: admission.attending_doctor_id,
                    admitted_at: admission.admitted_at.toISOString(),
                },
                ipAddress,
            });
            return admission;
        });
        return toAdmissionResponse(row);
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError) {
            if (error.code === "P2002") {
                const target = String(error.meta?.target ?? "");
                if (target.includes("uq_active_bed_admission") || target.includes("bed_id")) {
                    throw new HttpError(
                        409,
                        "BED_ALREADY_OCCUPIED",
                        "The bed already has an active admission",
                    );
                }
            }
            if (error.code === "P2003") {
                throw new HttpError(
                    404,
                    "NOT_FOUND",
                    "Referenced bed, patient, or doctor was not found",
                );
            }
        }
        throw error;
    }
};

export const dischargeAdmission = async (
    prisma: PrismaClient,
    admissionId: number,
    input: DischargeAdmissionInput,
    actorUserId: number,
    ipAddress?: string,
): Promise<AdmissionResponse> => {
    const dischargedAt = new Date();
    try {
        const row = await prisma.$transaction(async (tx) => {
            const before = await tx.admissions.findUnique({
                where: { id: admissionId },
                select: { discharge_summary: true },
            });
            const updated = await tx.admissions.updateMany({
                where: { id: admissionId, discharged_at: null },
                data: {
                    discharged_at: dischargedAt,
                    discharge_summary: input.discharge_summary,
                },
            });
            if (updated.count === 0) {
                const existing = await tx.admissions.findUnique({
                    where: { id: admissionId },
                    select: { id: true },
                });
                if (existing === null) {
                    throw new HttpError(404, "ADMISSION_NOT_FOUND", "Admission was not found");
                }
                throw new HttpError(
                    409,
                    "ADMISSION_ALREADY_DISCHARGED",
                    "The admission has already been discharged",
                );
            }

            const admission = await tx.admissions.findUnique({
                where: { id: admissionId },
                select: {
                    id: true,
                    patient_id: true,
                    bed_id: true,
                    attending_doctor_id: true,
                    admitted_at: true,
                    discharged_at: true,
                    discharge_summary: true,
                },
            });
            if (admission === null) {
                throw new HttpError(404, "ADMISSION_NOT_FOUND", "Admission was not found");
            }
            await recordAudit(tx, {
                actorUserId,
                action: "UPDATE",
                entityType: "admissions",
                entityId: admissionId,
                before: { discharge_summary: before?.discharge_summary ?? null },
                after: { discharge_summary: admission.discharge_summary },
                ipAddress,
            });

            await tx.beds.update({
                where: { id: admission.bed_id },
                data: { status: "AVAILABLE" },
            });
            await postBedChargeInTransaction(
                tx,
                input.encounter_id,
                admissionId,
                actorUserId,
                ipAddress,
            );
            return admission;
        });
        return toAdmissionResponse(row);
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
            throw new HttpError(404, "NOT_FOUND", "Referenced record was not found");
        }
        throw error;
    }
};
