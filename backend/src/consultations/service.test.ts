// @ts-expect-error Bun's test module is available when the test runs with Bun.
import { describe, expect, mock, test } from "bun:test";
import type { PrismaClient } from "../generated/prisma/client.js";
import { completeConsultation, openConsultation } from "./service.js";

const consultation = {
    id: 7,
    appointment_id: 12,
    chief_complaint: "Headache",
    findings: null,
    diagnosis: null,
    advice: null,
    follow_up_date: null,
    completed_at: null,
    deleted_at: null,
};

const appointment = {
    id: 12,
    patient_id: 31,
    status: "IN_CONSULTATION",
    doctors: { consultation_fee_minor: 85000n },
};

const createMock = (tx: Record<string, unknown>): PrismaClient =>
    ({
        doctors: { findUnique: mock(async () => ({ id: 4 })) },
        $transaction: mock(async (callback: (transaction: unknown) => Promise<unknown>) =>
            callback(tx),
        ),
    }) as unknown as PrismaClient;

describe("consultation workflow", () => {
    test("opens a consultation for a checked-in appointment", async () => {
        const createConsultation = mock(async () => consultation);
        const updateAppointment = mock(async () => ({ count: 1 }));
        const prisma = createMock({
            appointments: {
                findFirst: mock(async () => ({ ...appointment, status: "CHECKED_IN" })),
                updateMany: updateAppointment,
            },
            consultations: { create: createConsultation },
            audit_logs: { create: mock(async () => ({})) },
        });

        const result = await openConsultation(
            prisma,
            12,
            99,
            { chiefComplaint: "Headache" },
            "203.0.113.4",
        );

        expect(result).toMatchObject({ id: 7, appointmentId: 12, chiefComplaint: "Headache" });
        expect(updateAppointment).toHaveBeenCalledTimes(1);
        expect(createConsultation).toHaveBeenCalledTimes(1);
    });

    test("opens a consultation only from a checked-in appointment", async () => {
        const createConsultation = mock(async () => consultation);
        const updateAppointment = mock(async () => ({ count: 1 }));
        const prisma = createMock({
            appointments: {
                findFirst: mock(async () => ({ ...appointment, status: "BOOKED" })),
                updateMany: updateAppointment,
            },
            consultations: { create: createConsultation },
        });

        await expect(
            openConsultation(prisma, 12, 99, { chiefComplaint: "Headache" }, undefined),
        ).rejects.toMatchObject({ status: 409 });
        expect(updateAppointment).not.toHaveBeenCalled();
        expect(createConsultation).not.toHaveBeenCalled();
    });

    test("completes the appointment and posts the consultation fee once", async () => {
        const createInvoice = mock(async () => ({ id: 55 }));
        const createAudit = mock(async () => ({}));
        const prisma = createMock({
            consultations: {
                findFirst: mock(async () => ({ ...consultation, appointments: appointment })),
                updateMany: mock(async () => ({ count: 1 })),
            },
            appointments: { updateMany: mock(async () => ({ count: 1 })) },
            invoices: { create: createInvoice },
            audit_logs: { create: createAudit },
        });

        const result = await completeConsultation(prisma, 7, 99, "203.0.113.4");

        expect(result).toMatchObject({
            consultation: { id: 7, appointmentId: 12 },
            appointmentStatus: "COMPLETED",
            invoiceId: 55,
            feeMinor: "85000",
        });
        expect(createInvoice).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    patient_id: 31,
                    total_minor: 85000n,
                    invoice_line_items: {
                        create: expect.objectContaining({
                            source_type: "CONSULTATION",
                            source_id: 7,
                            amount_minor: 85000n,
                        }),
                    },
                }),
            }),
        );
        expect(createAudit).toHaveBeenCalledTimes(1);
    });

    test("does not post an invoice when the consultation was already completed", async () => {
        const createInvoice = mock(async () => ({ id: 55 }));
        const prisma = createMock({
            consultations: {
                findFirst: mock(async () => ({ ...consultation, appointments: appointment })),
                updateMany: mock(async () => ({ count: 0 })),
            },
            appointments: { updateMany: mock(async () => ({ count: 1 })) },
            invoices: { create: createInvoice },
        });

        await expect(completeConsultation(prisma, 7, 99, undefined)).rejects.toMatchObject({
            status: 409,
        });
        expect(createInvoice).not.toHaveBeenCalled();
    });
});
