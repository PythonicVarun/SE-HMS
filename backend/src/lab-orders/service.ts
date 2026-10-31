import type { CreateLabOrderRequest, LabOrderResponse } from "@hms/shared";
import { recordAudit } from "../audit/service.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

interface DoctorAccess {
    doctorId: number;
}

/**
 * Resolves the doctor profile for the authenticated user. Throws 403 when the
 * user does not have a linked doctor row.
 */
const resolveDoctorFromUser = async (
    prisma: PrismaClient,
    userId: number,
): Promise<DoctorAccess> => {
    const doctor = await prisma.doctors.findUnique({
        where: { user_id: userId },
        select: { id: true },
    });

    if (doctor === null) {
        throw new HttpError(403, "FORBIDDEN", "Your account is not linked to a doctor profile");
    }

    return { doctorId: doctor.id };
};

// ---------------------------------------------------------------------------
// FR-LAB-2 — Create consultation-linked lab order
// ---------------------------------------------------------------------------

/**
 * Creates a lab order for one or more catalogue tests within an existing
 * consultation. The patient is derived from the consultation's appointment,
 * never from client input.
 *
 * Business rule for duplicates: the same test may be ordered more than once
 * across separate orders for the same consultation. This reflects real clinical
 * practice where repeat testing is common. Within a single order request,
 * duplicate test IDs are deduplicated.
 */
export const createLabOrder = async (
    prisma: PrismaClient,
    userId: number,
    consultationId: number,
    input: CreateLabOrderRequest,
    ipAddress?: string,
): Promise<LabOrderResponse> => {
    const { doctorId } = await resolveDoctorFromUser(prisma, userId);

    // Validate consultation existence and doctor ownership
    const consultation = await prisma.consultations.findUnique({
        where: { id: consultationId, deleted_at: null },
        select: {
            id: true,
            appointments: { select: { doctor_id: true, patient_id: true } },
        },
    });

    if (consultation === null) {
        throw new HttpError(404, "CONSULTATION_NOT_FOUND", "Consultation was not found");
    }

    if (consultation.appointments.doctor_id !== doctorId) {
        throw new HttpError(403, "FORBIDDEN", "You are not the doctor for this consultation");
    }

    // Deduplicate test IDs within the same order request
    const uniqueTestIds = [...new Set(input.test_ids)];

    // Validate all requested tests exist and are active
    const tests = await prisma.lab_tests.findMany({
        where: { id: { in: uniqueTestIds }, deleted_at: null },
        select: { id: true, code: true, name: true, price_minor: true, reference_range: true },
    });

    const foundIds = new Set(tests.map((t) => t.id));
    const missing = uniqueTestIds.filter((id) => !foundIds.has(id));
    if (missing.length > 0) {
        throw new HttpError(
            400,
            "INVALID_LAB_TEST",
            `Lab test(s) not found or inactive: ${missing.join(", ")}`,
        );
    }

    const patientId = consultation.appointments.patient_id;
    const now = new Date();

    // Create order and order items atomically
    const labOrder = await prisma.$transaction(async (tx) => {
        const order = await tx.lab_orders.create({
            data: {
                consultation_id: consultationId,
                patient_id: patientId,
                ordered_by_doctor_id: doctorId,
                ordered_at: now,
            },
        });

        await tx.lab_order_items.createMany({
            data: tests.map((test) => ({
                lab_order_id: order.id,
                lab_test_id: test.id,
                reference_range: test.reference_range,
            })),
        });
        await recordAudit(tx, {
            actorUserId: userId,
            action: "CREATE",
            entityType: "lab_orders",
            entityId: order.id,
            after: { consultation_id: consultationId, item_count: tests.length },
            ipAddress,
        });

        // Fetch the created order with items for the response
        return tx.lab_orders.findUniqueOrThrow({
            where: { id: order.id },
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
                        reference_range: true,
                        lab_tests: { select: { code: true, name: true } },
                    },
                    orderBy: { id: "asc" },
                },
            },
        });
    });

    return {
        id: labOrder.id,
        consultation_id: labOrder.consultation_id,
        patient_id: labOrder.patient_id,
        ordered_by_doctor_id: labOrder.ordered_by_doctor_id,
        status: labOrder.status,
        ordered_at: labOrder.ordered_at.toISOString(),
        items: labOrder.lab_order_items.map((item) => ({
            id: item.id,
            lab_test_id: item.lab_test_id,
            test_code: item.lab_tests.code,
            test_name: item.lab_tests.name,
            reference_range: item.reference_range,
        })),
    };
};
