import type { EnterLabResultsRequest, VerifiedLabOrderResponse } from "@hms/shared";
import type { PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";

export const isAbnormalLabResult = (value: string, range: string | null): boolean => {
    if (range === null) return false;
    const number = Number(value);
    if (!Number.isFinite(number)) return false;
    const interval = range.match(/^\s*(-?\d+(?:\.\d+)?)\s*(?:-|–|to)\s*(-?\d+(?:\.\d+)?)\s*$/i);
    if (interval !== null) return number < Number(interval[1]) || number > Number(interval[2]);
    const limit = range.match(/[<>]\s*(-?\d+(?:\.\d+)?)/);
    if (limit !== null && range.includes("<")) return number >= Number(limit[1]);
    if (limit !== null && range.includes(">")) return number <= Number(limit[1]);
    return false;
};

export const collectLabSample = async (prisma: PrismaClient, id: number): Promise<void> => {
    const updated = await prisma.lab_orders.updateMany({
        where: { id, status: "ORDERED" },
        data: { status: "SAMPLE_COLLECTED" },
    });
    if (updated.count === 0)
        throw new HttpError(
            409,
            "INVALID_LAB_ORDER_STATE",
            "Order is not awaiting sample collection",
        );
};

export const enterLabResults = async (
    prisma: PrismaClient,
    id: number,
    input: EnterLabResultsRequest,
): Promise<void> => {
    const order = await prisma.lab_orders.findUnique({
        where: { id },
        select: { status: true, lab_order_items: { select: { id: true, reference_range: true } } },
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
        order.lab_order_items.some(({ id: itemId }) => !requested.has(itemId))
    ) {
        throw new HttpError(
            400,
            "VALIDATION_FAILED",
            "Enter a result for every test in the order exactly once",
        );
    }
    await prisma.$transaction(async (tx) => {
        for (const item of order.lab_order_items) {
            const result = requested.get(item.id);
            if (result === undefined)
                throw new HttpError(400, "VALIDATION_FAILED", "A test result is missing");
            await tx.lab_order_items.update({
                where: { id: item.id },
                data: {
                    value: result.value,
                    unit: result.unit,
                    reference_range: result.reference_range ?? item.reference_range,
                    abnormal_flag: isAbnormalLabResult(
                        result.value,
                        result.reference_range ?? item.reference_range,
                    ),
                    report_file_url: result.report_file_url ?? null,
                },
            });
        }
        const changed = await tx.lab_orders.updateMany({
            where: { id, status: "SAMPLE_COLLECTED" },
            data: { status: "RESULT_ENTERED" },
        });
        if (changed.count === 0)
            throw new HttpError(
                409,
                "INVALID_LAB_ORDER_STATE",
                "Order state changed; reload and try again",
            );
    });
};

export const verifyLabResults = async (
    prisma: PrismaClient,
    id: number,
    userId: number,
): Promise<void> => {
    const order = await prisma.lab_orders.findUnique({
        where: { id },
        select: {
            status: true,
            patient_id: true,
            patients: { select: { user_id: true } },
            lab_order_items: { select: { id: true, value: true, unit: true } },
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
            where: { id, status: "RESULT_ENTERED" },
            data: { status: "VERIFIED" },
        });
        if (changed.count === 0)
            throw new HttpError(
                409,
                "INVALID_LAB_ORDER_STATE",
                "Order state changed; reload and try again",
            );
        await tx.lab_order_items.updateMany({
            where: { lab_order_id: id },
            data: { verified_by_user_id: userId, verified_at: now },
        });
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
};

export const getVerifiedLabOrder = async (
    prisma: PrismaClient,
    id: number,
    userId: number,
): Promise<VerifiedLabOrderResponse> => {
    const order = await prisma.lab_orders.findFirst({
        where: {
            id,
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
