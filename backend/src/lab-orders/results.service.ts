import type {
    EnterLabResultsRequest,
    LabOrderQueueResponse,
    VerifiedLabOrderResponse,
} from "@hms/shared";
import { recordAudit } from "../audit/service.js";
import type { AuthConfig } from "../auth/config.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";
import { notifyVerifiedLabReportEmail } from "../notifications/email.js";

export const listUnverifiedLabOrders = async (
    prisma: PrismaClient,
): Promise<LabOrderQueueResponse> => {
    const orders = await prisma.lab_orders.findMany({
        where: { status: { in: ["ORDERED", "SAMPLE_COLLECTED", "RESULT_ENTERED"] } },
        orderBy: { ordered_at: "asc" },
        select: {
            id: true,
            consultation_id: true,
            patient_id: true,
            ordered_by_doctor_id: true,
            status: true,
            ordered_at: true,
            patients: { select: { name: true } },
            doctors: { select: { users: { select: { name: true } } } },
            lab_order_items: {
                orderBy: { id: "asc" },
                select: {
                    id: true,
                    lab_test_id: true,
                    value: true,
                    unit: true,
                    abnormal_flag: true,
                    reference_range: true,
                    report_file_url: true,
                    lab_tests: { select: { code: true, name: true } },
                },
            },
        },
    });
    return {
        orders: orders.map((order) => ({
            id: order.id,
            consultation_id: order.consultation_id,
            patient_id: order.patient_id,
            ordered_by_doctor_id: order.ordered_by_doctor_id,
            status: order.status,
            ordered_at: order.ordered_at.toISOString(),
            patient_name: order.patients.name,
            doctor_name: order.doctors.users.name,
            items: order.lab_order_items.map((item) => ({
                id: item.id,
                lab_test_id: item.lab_test_id,
                test_code: item.lab_tests.code,
                test_name: item.lab_tests.name,
                reference_range: item.reference_range,
                value: item.value,
                unit: item.unit,
                abnormal_flag: item.abnormal_flag,
                report_file_url: item.report_file_url,
            })),
        })),
    };
};

export const isAbnormalLabResult = (value: string, range: string | null): boolean => {
    if (range === null) return false;
    const result = Number(value);
    if (!Number.isFinite(result)) return false;
    const interval = range.match(/^\s*(-?\d+(?:\.\d+)?)\s*(?:-|–|to)\s*(-?\d+(?:\.\d+)?)\s*$/i);
    if (interval !== null) return result < Number(interval[1]) || result > Number(interval[2]);
    const limit = range.match(/(<=|>=|<|>)\s*(-?\d+(?:\.\d+)?)/);
    if (limit?.[1] === "<") return result >= Number(limit[2]);
    if (limit?.[1] === "<=") return result > Number(limit[2]);
    if (limit?.[1] === ">") return result <= Number(limit[2]);
    if (limit?.[1] === ">=") return result < Number(limit[2]);
    return false;
};

export const collectLabSample = async (
    prisma: PrismaClient,
    orderId: number,
    actorUserId: number,
    ipAddress?: string,
): Promise<void> => {
    await prisma.$transaction(async (tx) => {
        const result = await tx.lab_orders.updateMany({
            where: { id: orderId, status: "ORDERED" },
            data: { status: "SAMPLE_COLLECTED" },
        });
        if (result.count !== 1)
            throw new HttpError(
                409,
                "INVALID_LAB_ORDER_STATE",
                "Order is not awaiting sample collection",
            );
        await recordAudit(tx, {
            actorUserId,
            action: "UPDATE",
            entityType: "lab_orders",
            entityId: orderId,
            before: { status: "ORDERED" },
            after: { status: "SAMPLE_COLLECTED" },
            ipAddress,
        });
    });
};

export const enterLabResults = async (
    prisma: PrismaClient,
    orderId: number,
    input: EnterLabResultsRequest,
    actorUserId: number,
    ipAddress?: string,
): Promise<void> => {
    const order = await prisma.lab_orders.findUnique({
        where: { id: orderId },
        select: {
            status: true,
            lab_order_items: {
                select: {
                    id: true,
                    value: true,
                    unit: true,
                    reference_range: true,
                    abnormal_flag: true,
                },
            },
        },
    });
    if (order === null) throw new HttpError(404, "LAB_ORDER_NOT_FOUND", "Lab order was not found");
    if (order.status !== "SAMPLE_COLLECTED")
        throw new HttpError(
            409,
            "INVALID_LAB_ORDER_STATE",
            "Collect the sample before entering results",
        );

    const requested = new Map(input.items.map((item) => [item.id, item]));
    if (
        requested.size !== input.items.length ||
        requested.size !== order.lab_order_items.length ||
        order.lab_order_items.some((item) => !requested.has(item.id))
    ) {
        throw new HttpError(
            400,
            "VALIDATION_FAILED",
            "Enter a result for every ordered test exactly once",
        );
    }

    await prisma.$transaction(async (tx) => {
        for (const item of order.lab_order_items) {
            const result = requested.get(item.id);
            if (result === undefined)
                throw new HttpError(400, "VALIDATION_FAILED", "A test result is missing");
            const range = result.reference_range ?? item.reference_range;
            const abnormal = isAbnormalLabResult(result.value, range);
            await tx.lab_order_items.update({
                where: { id: item.id },
                data: {
                    value: result.value,
                    unit: result.unit,
                    reference_range: range,
                    abnormal_flag: abnormal,
                    report_file_url: result.report_file_url ?? null,
                },
            });
            await recordAudit(tx, {
                actorUserId,
                action: "UPDATE",
                entityType: "lab_order_items",
                entityId: item.id,
                before: {
                    value: item.value,
                    unit: item.unit,
                    reference_range: item.reference_range,
                    abnormal_flag: item.abnormal_flag,
                },
                after: {
                    value: result.value,
                    unit: result.unit,
                    reference_range: range,
                    abnormal_flag: abnormal,
                },
                ipAddress,
            });
        }
        const changed = await tx.lab_orders.updateMany({
            where: { id: orderId, status: "SAMPLE_COLLECTED" },
            data: { status: "RESULT_ENTERED" },
        });
        if (changed.count !== 1)
            throw new HttpError(
                409,
                "INVALID_LAB_ORDER_STATE",
                "Order state changed; reload and try again",
            );
        await recordAudit(tx, {
            actorUserId,
            action: "UPDATE",
            entityType: "lab_orders",
            entityId: orderId,
            before: { status: "SAMPLE_COLLECTED" },
            after: { status: "RESULT_ENTERED" },
            ipAddress,
        });
    });
};

export const verifyLabResults = async (
    prisma: PrismaClient,
    config: AuthConfig,
    orderId: number,
    verifierId: number,
    ipAddress?: string,
): Promise<void> => {
    const order = await prisma.lab_orders.findUnique({
        where: { id: orderId },
        select: {
            status: true,
            patients: { select: { user_id: true } },
            lab_order_items: {
                select: {
                    id: true,
                    value: true,
                    unit: true,
                    verified_by_user_id: true,
                    verified_at: true,
                },
            },
        },
    });
    if (order === null) throw new HttpError(404, "LAB_ORDER_NOT_FOUND", "Lab order was not found");
    if (
        order.status !== "RESULT_ENTERED" ||
        order.lab_order_items.some((item) => item.value === null || item.unit === null)
    ) {
        throw new HttpError(
            409,
            "INVALID_LAB_ORDER_STATE",
            "Complete result entry before verification",
        );
    }

    await prisma.$transaction(async (tx) => {
        const now = new Date();
        const changed = await tx.lab_orders.updateMany({
            where: { id: orderId, status: "RESULT_ENTERED" },
            data: { status: "VERIFIED" },
        });
        if (changed.count !== 1)
            throw new HttpError(
                409,
                "INVALID_LAB_ORDER_STATE",
                "Order state changed; reload and try again",
            );
        await recordAudit(tx, {
            actorUserId: verifierId,
            action: "UPDATE",
            entityType: "lab_orders",
            entityId: orderId,
            before: { status: "RESULT_ENTERED" },
            after: { status: "VERIFIED" },
            ipAddress,
        });
        await tx.lab_order_items.updateMany({
            where: { lab_order_id: orderId },
            data: { verified_by_user_id: verifierId, verified_at: now },
        });
        for (const item of order.lab_order_items) {
            await recordAudit(tx, {
                actorUserId: verifierId,
                action: "UPDATE",
                entityType: "lab_order_items",
                entityId: item.id,
                before: {
                    verified_by_user_id: item.verified_by_user_id ?? null,
                    verified_at: item.verified_at?.toISOString() ?? null,
                },
                after: { verified_by_user_id: verifierId, verified_at: now.toISOString() },
                ipAddress,
            });
        }
        if (order.patients.user_id !== null)
            await tx.notifications.create({
                data: {
                    user_id: order.patients.user_id,
                    type: "LAB_RESULT_VERIFIED",
                    title: "Lab results are ready",
                    body: "Your lab results are available in your patient record.",
                },
            });
    });
    await Promise.all(
        order.lab_order_items.map((item) => notifyVerifiedLabReportEmail(prisma, config, item.id)),
    );
};

export const getVerifiedLabOrder = async (
    prisma: PrismaClient,
    orderId: number,
    userId: number,
): Promise<VerifiedLabOrderResponse> => {
    const order = await prisma.lab_orders.findFirst({
        where: {
            id: orderId,
            status: "VERIFIED",
            OR: [{ patients: { user_id: userId } }, { doctors: { user_id: userId } }],
        },
        select: {
            id: true,
            consultation_id: true,
            patient_id: true,
            ordered_by_doctor_id: true,
            status: true,
            ordered_at: true,
            lab_order_items: {
                select: {
                    id: true,
                    lab_test_id: true,
                    value: true,
                    unit: true,
                    reference_range: true,
                    abnormal_flag: true,
                    report_file_url: true,
                    lab_tests: { select: { code: true, name: true } },
                },
            },
        },
    });
    if (order === null)
        throw new HttpError(404, "LAB_ORDER_NOT_FOUND", "Verified lab order was not found");
    await recordAudit(prisma, {
        actorUserId: userId,
        action: "MEDICAL_RECORD_READ",
        entityType: "lab_orders",
        entityId: order.id,
    });
    return {
        id: order.id,
        consultation_id: order.consultation_id,
        patient_id: order.patient_id,
        ordered_by_doctor_id: order.ordered_by_doctor_id,
        status: order.status,
        ordered_at: order.ordered_at.toISOString(),
        items: order.lab_order_items.map((item) => {
            if (item.value === null || item.unit === null)
                throw new HttpError(
                    409,
                    "INVALID_LAB_ORDER_STATE",
                    "Verified results are incomplete",
                );
            return {
                id: item.id,
                lab_test_id: item.lab_test_id,
                test_code: item.lab_tests.code,
                test_name: item.lab_tests.name,
                value: item.value,
                unit: item.unit,
                reference_range: item.reference_range,
                abnormal_flag: item.abnormal_flag,
                report_file_url: item.report_file_url,
            };
        }),
    };
};

export const listLabOrders = async (
    prisma: PrismaClient,
    userId: number,
    role: "PATIENT" | "DOCTOR" | "LAB_TECHNICIAN",
): Promise<LabOrderQueueResponse> => {
    const doctor =
        role === "DOCTOR"
            ? await prisma.doctors.findUnique({ where: { user_id: userId }, select: { id: true } })
            : null;
    const patient =
        role === "PATIENT"
            ? await prisma.patients.findUnique({ where: { user_id: userId }, select: { id: true } })
            : null;

    if (role === "DOCTOR" && doctor === null) {
        throw new HttpError(403, "FORBIDDEN", "Your account is not linked to a doctor profile");
    }
    if (role === "PATIENT" && patient === null) {
        throw new HttpError(404, "NOT_FOUND", "Patient record not found");
    }

    const orders = await prisma.lab_orders.findMany({
        where: {
            ...(doctor === null ? {} : { ordered_by_doctor_id: doctor.id }),
            ...(patient === null ? {} : { patient_id: patient.id }),
            ...(role === "PATIENT" ? { status: "VERIFIED" } : {}),
        },
        orderBy: { ordered_at: "desc" },
        take: 100,
        select: {
            id: true,
            consultation_id: true,
            patient_id: true,
            ordered_by_doctor_id: true,
            status: true,
            ordered_at: true,
            patients: { select: { name: true } },
            doctors: { select: { users: { select: { name: true } } } },
            lab_order_items: {
                orderBy: { id: "asc" },
                select: {
                    id: true,
                    lab_test_id: true,
                    value: true,
                    unit: true,
                    reference_range: true,
                    abnormal_flag: true,
                    report_file_url: true,
                    lab_tests: { select: { code: true, name: true } },
                },
            },
        },
    });

    return {
        orders: orders.map((order) => ({
            id: order.id,
            consultation_id: order.consultation_id,
            patient_id: order.patient_id,
            ordered_by_doctor_id: order.ordered_by_doctor_id,
            status: order.status,
            ordered_at: order.ordered_at.toISOString(),
            patient_name: order.patients.name,
            doctor_name: order.doctors.users.name,
            items: order.lab_order_items.map((item) => ({
                id: item.id,
                lab_test_id: item.lab_test_id,
                test_code: item.lab_tests.code,
                test_name: item.lab_tests.name,
                reference_range: item.reference_range,
                value: role === "LAB_TECHNICIAN" || order.status === "VERIFIED" ? item.value : null,
                unit: role === "LAB_TECHNICIAN" || order.status === "VERIFIED" ? item.unit : null,
                abnormal_flag:
                    role === "LAB_TECHNICIAN" || order.status === "VERIFIED"
                        ? item.abnormal_flag
                        : null,
                report_file_url:
                    role === "LAB_TECHNICIAN" || order.status === "VERIFIED"
                        ? item.report_file_url
                        : null,
            })),
        })),
    };
};
