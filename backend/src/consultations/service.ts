import { randomUUID } from "node:crypto";
import type { ConsultationRequest } from "@hms/shared";
import type { PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";

const doctorIdForUser = async (prisma: PrismaClient, userId: number): Promise<number> => {
    const doctor = await prisma.doctors.findUnique({
        where: { user_id: userId },
        select: { id: true },
    });
    if (doctor === null) {
        throw new HttpError(403, "FORBIDDEN", "Only doctors can manage consultations");
    }
    return doctor.id;
};

const consultationResponse = (consultation: {
    id: number;
    appointment_id: number;
    chief_complaint: string;
    findings: string | null;
    diagnosis: string | null;
    advice: string | null;
    follow_up_date: Date | null;
    completed_at: Date | null;
}) => ({
    id: consultation.id,
    appointmentId: consultation.appointment_id,
    chiefComplaint: consultation.chief_complaint,
    findings: consultation.findings,
    diagnosis: consultation.diagnosis,
    advice: consultation.advice,
    followUpDate: consultation.follow_up_date?.toISOString().slice(0, 10) ?? null,
    completedAt: consultation.completed_at?.toISOString() ?? null,
});

export const openConsultation = async (
    prisma: PrismaClient,
    appointmentId: number,
    userId: number,
    input: ConsultationRequest,
    ipAddress: string | undefined,
): Promise<ReturnType<typeof consultationResponse>> => {
    const doctorId = await doctorIdForUser(prisma, userId);
    return prisma.$transaction(async (tx) => {
        const appointment = await tx.appointments.findFirst({
            where: { id: appointmentId, doctor_id: doctorId },
            select: { id: true, patient_id: true, status: true },
        });
        if (appointment === null) {
            throw new HttpError(404, "NOT_FOUND", "Checked-in appointment not found");
        }
        if (appointment.status !== "CHECKED_IN") {
            throw new HttpError(409, "INVALID_APPOINTMENT_STATUS", "Appointment is not checked in");
        }

        const claimed = await tx.appointments.updateMany({
            where: { id: appointmentId, doctor_id: doctorId, status: "CHECKED_IN" },
            data: { status: "IN_CONSULTATION" },
        });
        if (claimed.count !== 1) {
            throw new HttpError(409, "INVALID_APPOINTMENT_STATUS", "Appointment is not checked in");
        }
        const consultation = await tx.consultations.create({
            data: {
                appointment_id: appointmentId,
                chief_complaint: input.chiefComplaint,
                findings: input.findings ?? null,
                diagnosis: input.diagnosis ?? null,
                advice: input.advice ?? null,
                follow_up_date: input.followUpDate
                    ? new Date(`${input.followUpDate}T00:00:00.000Z`)
                    : null,
            },
        });
        await tx.audit_logs.create({
            data: {
                actor_user_id: userId,
                action: "CONSULTATION_OPENED",
                entity_type: "consultations",
                entity_id: consultation.id,
                after_json: { appointment_id: appointmentId, patient_id: appointment.patient_id },
                ip_address: ipAddress,
            },
        });
        return consultationResponse(consultation);
    });
};

export const completeConsultation = async (
    prisma: PrismaClient,
    consultationId: number,
    userId: number,
    ipAddress: string | undefined,
): Promise<{
    consultation: ReturnType<typeof consultationResponse>;
    appointmentStatus: "COMPLETED";
    invoiceId: number;
    feeMinor: string;
}> => {
    const doctorId = await doctorIdForUser(prisma, userId);
    return prisma.$transaction(async (tx) => {
        const consultation = await tx.consultations.findFirst({
            where: {
                id: consultationId,
                deleted_at: null,
                appointments: { doctor_id: doctorId, status: "IN_CONSULTATION" },
            },
            include: {
                appointments: {
                    include: { doctors: { select: { consultation_fee_minor: true } } },
                },
            },
        });
        if (consultation === null) {
            throw new HttpError(404, "NOT_FOUND", "Active consultation not found");
        }

        const completedAt = new Date();
        const claimed = await tx.consultations.updateMany({
            where: { id: consultationId, completed_at: null, deleted_at: null },
            data: { completed_at: completedAt },
        });
        const appointmentClaimed = await tx.appointments.updateMany({
            where: {
                id: consultation.appointment_id,
                doctor_id: doctorId,
                status: "IN_CONSULTATION",
            },
            data: { status: "COMPLETED" },
        });
        if (claimed.count !== 1 || appointmentClaimed.count !== 1) {
            throw new HttpError(
                409,
                "CONSULTATION_ALREADY_COMPLETED",
                "Consultation is no longer active",
            );
        }

        const feeMinor = consultation.appointments.doctors.consultation_fee_minor;
        const invoice = await tx.invoices.create({
            data: {
                patient_id: consultation.appointments.patient_id,
                number: `INV-${randomUUID()}`,
                total_minor: feeMinor,
                invoice_line_items: {
                    create: {
                        source_type: "CONSULTATION",
                        source_id: consultationId,
                        description: "Consultation fee",
                        quantity: 1,
                        unit_price_minor: feeMinor,
                        amount_minor: feeMinor,
                    },
                },
            },
            select: { id: true },
        });
        await tx.audit_logs.create({
            data: {
                actor_user_id: userId,
                action: "CONSULTATION_COMPLETED",
                entity_type: "consultations",
                entity_id: consultationId,
                before_json: { appointment_status: "IN_CONSULTATION" },
                after_json: {
                    appointment_status: "COMPLETED",
                    invoice_id: invoice.id,
                    fee_minor: feeMinor.toString(),
                },
                ip_address: ipAddress,
            },
        });

        return {
            consultation: consultationResponse({ ...consultation, completed_at: completedAt }),
            appointmentStatus: "COMPLETED",
            invoiceId: invoice.id,
            feeMinor: feeMinor.toString(),
        };
    });
};
