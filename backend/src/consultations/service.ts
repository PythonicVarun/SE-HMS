import type {
    AmendmentResponse,
    ConsultationDetailResponse,
    CreatePrescriptionRequest,
    PatientClinicalHistoryResponse,
    PrescriptionItemInput,
    PrescriptionResponse,
} from "@hms/shared";
import { Prisma, type PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

interface DoctorAccess {
    doctorId: number;
    doctorName: string;
}

/**
 * Resolves the doctor profile for the authenticated user. Throws 403 when the
 * user does not have a linked doctor row — the RBAC middleware already ensures
 * the role is DOCTOR, but the profile link must exist too.
 */
const resolveDoctorFromUser = async (
    prisma: PrismaClient,
    userId: number,
): Promise<DoctorAccess> => {
    const doctor = await prisma.doctors.findUnique({
        where: { user_id: userId },
        select: { id: true, users: { select: { name: true } } },
    });

    if (doctor === null) {
        throw new HttpError(403, "FORBIDDEN", "Your account is not linked to a doctor profile");
    }

    return { doctorId: doctor.id, doctorName: doctor.users.name };
};

// ---------------------------------------------------------------------------
// FR-CON-3 — Create prescription
// ---------------------------------------------------------------------------

/**
 * Attaches a prescription with one or more items to an active consultation.
 *
 * Guards:
 *  - the authenticated user must be the consultation's doctor
 *  - the consultation must not be completed (immutable after completion)
 *  - the consultation must not already have a prescription (one-to-one)
 */
export const createPrescription = async (
    prisma: PrismaClient,
    userId: number,
    consultationId: number,
    input: CreatePrescriptionRequest,
): Promise<PrescriptionResponse> => {
    const { doctorId } = await resolveDoctorFromUser(prisma, userId);

    const consultation = await prisma.consultations.findUnique({
        where: { id: consultationId, deleted_at: null },
        select: {
            id: true,
            completed_at: true,
            prescriptions: { select: { id: true } },
            appointments: { select: { doctor_id: true } },
        },
    });

    if (consultation === null) {
        throw new HttpError(404, "CONSULTATION_NOT_FOUND", "Consultation was not found");
    }

    if (consultation.appointments.doctor_id !== doctorId) {
        throw new HttpError(403, "FORBIDDEN", "You are not the doctor for this consultation");
    }

    if (consultation.completed_at !== null) {
        throw new HttpError(
            409,
            "CONSULTATION_COMPLETED",
            "Cannot prescribe on a completed consultation",
        );
    }

    if (consultation.prescriptions !== null) {
        throw new HttpError(
            409,
            "PRESCRIPTION_EXISTS",
            "This consultation already has a prescription",
        );
    }

    const now = new Date();

    try {
        const prescription = await prisma.$transaction(async (tx) => {
            const created = await tx.prescriptions.create({
                data: { consultation_id: consultationId, issued_at: now },
            });

            await tx.prescription_items.createMany({
                data: input.items.map((item: PrescriptionItemInput) => ({
                    prescription_id: created.id,
                    drug_name: item.drug_name,
                    strength: item.strength,
                    dose: item.dose,
                    frequency: item.frequency,
                    duration_days: item.duration_days,
                    instructions: item.instructions ?? null,
                    medicine_id: item.medicine_id ?? null,
                })),
            });

            return tx.prescriptions.findUniqueOrThrow({
                where: { id: created.id },
                select: {
                    id: true,
                    consultation_id: true,
                    issued_at: true,
                    prescription_items: {
                        select: {
                            id: true,
                            drug_name: true,
                            strength: true,
                            dose: true,
                            frequency: true,
                            duration_days: true,
                            instructions: true,
                            medicine_id: true,
                        },
                        orderBy: { id: "asc" },
                    },
                },
            });
        });

        return {
            id: prescription.id,
            consultation_id: prescription.consultation_id,
            issued_at: prescription.issued_at.toISOString(),
            items: prescription.prescription_items,
        };
    } catch (error) {
        // A non-existent medicine_id triggers a FK violation.
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
            throw new HttpError(400, "INVALID_MEDICINE", "One or more medicine IDs are invalid");
        }

        // The unique consultation constraint is the final guard against two
        // concurrent prescriptions being created for the same consultation.
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
            throw new HttpError(
                409,
                "PRESCRIPTION_EXISTS",
                "This consultation already has a prescription",
            );
        }

        throw error;
    }
};

// ---------------------------------------------------------------------------
// Consultation detail
// ---------------------------------------------------------------------------

/**
 * Returns a single consultation with its prescription items and amendments.
 */
export const getConsultationDetail = async (
    prisma: PrismaClient,
    userId: number,
    consultationId: number,
): Promise<ConsultationDetailResponse> => {
    const { doctorId } = await resolveDoctorFromUser(prisma, userId);

    const consultation = await prisma.consultations.findUnique({
        where: { id: consultationId, deleted_at: null },
        select: {
            id: true,
            appointment_id: true,
            chief_complaint: true,
            findings: true,
            diagnosis: true,
            advice: true,
            follow_up_date: true,
            completed_at: true,
            created_at: true,
            appointments: {
                select: {
                    doctor_id: true,
                    patient_id: true,
                    doctors: { select: { users: { select: { name: true } } } },
                    patients: { select: { name: true } },
                },
            },
            prescriptions: {
                select: {
                    id: true,
                    consultation_id: true,
                    issued_at: true,
                    deleted_at: true,
                    prescription_items: {
                        select: {
                            id: true,
                            drug_name: true,
                            strength: true,
                            dose: true,
                            frequency: true,
                            duration_days: true,
                            instructions: true,
                            medicine_id: true,
                        },
                        orderBy: { id: "asc" },
                    },
                },
            },
            consultation_amendments: {
                select: {
                    id: true,
                    text: true,
                    created_at: true,
                    users: { select: { name: true } },
                },
                orderBy: { created_at: "asc" },
            },
        },
    });

    if (consultation === null) {
        throw new HttpError(404, "CONSULTATION_NOT_FOUND", "Consultation was not found");
    }

    if (consultation.appointments.doctor_id !== doctorId) {
        throw new HttpError(403, "FORBIDDEN", "You are not the doctor for this consultation");
    }

    const rx = consultation.prescriptions;

    return {
        id: consultation.id,
        appointment_id: consultation.appointment_id,
        chief_complaint: consultation.chief_complaint,
        findings: consultation.findings,
        diagnosis: consultation.diagnosis,
        advice: consultation.advice,
        follow_up_date: consultation.follow_up_date?.toISOString().slice(0, 10) ?? null,
        completed_at: consultation.completed_at?.toISOString() ?? null,
        created_at: consultation.created_at.toISOString(),
        doctor_name: consultation.appointments.doctors.users.name,
        patient_id: consultation.appointments.patient_id,
        patient_name: consultation.appointments.patients.name,
        prescription:
            rx !== null && rx.deleted_at === null
                ? {
                      id: rx.id,
                      consultation_id: rx.consultation_id,
                      issued_at: rx.issued_at.toISOString(),
                      items: rx.prescription_items,
                  }
                : null,
        amendments: consultation.consultation_amendments.map((a) => ({
            id: a.id,
            author_name: a.users.name,
            text: a.text,
            created_at: a.created_at.toISOString(),
        })),
    };
};

// ---------------------------------------------------------------------------
// FR-CON-4 — Patient clinical history
// ---------------------------------------------------------------------------

/**
 * Returns the patient's previous consultations (excluding the current one),
 * each with their prescriptions and amendments, plus allergies and chronic
 * conditions. Intended for the doctor to review while writing a consultation.
 */
export const getPatientClinicalHistory = async (
    prisma: PrismaClient,
    userId: number,
    consultationId: number,
): Promise<PatientClinicalHistoryResponse> => {
    const { doctorId } = await resolveDoctorFromUser(prisma, userId);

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

    const patientId = consultation.appointments.patient_id;

    const [patient, previousConsultations] = await Promise.all([
        prisma.patients.findUnique({
            where: { id: patientId },
            select: { id: true, name: true, allergies: true, chronic_conditions: true },
        }),
        prisma.consultations.findMany({
            where: {
                id: { not: consultationId },
                deleted_at: null,
                appointments: { patient_id: patientId },
            },
            orderBy: { created_at: "desc" },
            select: {
                id: true,
                chief_complaint: true,
                findings: true,
                diagnosis: true,
                advice: true,
                follow_up_date: true,
                completed_at: true,
                created_at: true,
                appointments: {
                    select: {
                        doctors: { select: { users: { select: { name: true } } } },
                    },
                },
                prescriptions: {
                    select: {
                        id: true,
                        issued_at: true,
                        deleted_at: true,
                        prescription_items: {
                            select: {
                                id: true,
                                drug_name: true,
                                strength: true,
                                dose: true,
                                frequency: true,
                                duration_days: true,
                                instructions: true,
                                medicine_id: true,
                            },
                            orderBy: { id: "asc" },
                        },
                    },
                },
                consultation_amendments: {
                    select: {
                        id: true,
                        text: true,
                        created_at: true,
                        users: { select: { name: true } },
                    },
                    orderBy: { created_at: "asc" },
                },
            },
        }),
    ]);

    if (patient === null) {
        throw new HttpError(404, "PATIENT_NOT_FOUND", "Patient record was not found");
    }

    return {
        patient: {
            id: patient.id,
            name: patient.name,
            allergies: patient.allergies,
            chronic_conditions: patient.chronic_conditions,
        },
        consultations: previousConsultations.map((c) => ({
            id: c.id,
            chief_complaint: c.chief_complaint,
            findings: c.findings,
            diagnosis: c.diagnosis,
            advice: c.advice,
            follow_up_date: c.follow_up_date?.toISOString().slice(0, 10) ?? null,
            completed_at: c.completed_at?.toISOString() ?? null,
            created_at: c.created_at.toISOString(),
            doctor_name: c.appointments.doctors.users.name,
            prescription:
                c.prescriptions !== null && c.prescriptions.deleted_at === null
                    ? {
                          id: c.prescriptions.id,
                          issued_at: c.prescriptions.issued_at.toISOString(),
                          items: c.prescriptions.prescription_items,
                      }
                    : null,
            amendments: c.consultation_amendments.map((a) => ({
                id: a.id,
                author_name: a.users.name,
                text: a.text,
                created_at: a.created_at.toISOString(),
            })),
        })),
    };
};

// ---------------------------------------------------------------------------
// FR-CON-6 — Append amendment to a completed consultation
// ---------------------------------------------------------------------------

/**
 * Appends an immutable amendment to a completed consultation. The original
 * clinical record is never modified; corrections are recorded as new rows
 * with their own author and timestamp.
 *
 * Guards:
 *  - the authenticated user must be the consultation's doctor
 *  - the consultation must be completed (amendments only make sense after the
 *    record is finalised)
 */
export const createAmendment = async (
    prisma: PrismaClient,
    userId: number,
    consultationId: number,
    text: string,
): Promise<AmendmentResponse> => {
    const { doctorId, doctorName } = await resolveDoctorFromUser(prisma, userId);

    const consultation = await prisma.consultations.findUnique({
        where: { id: consultationId, deleted_at: null },
        select: {
            id: true,
            completed_at: true,
            appointments: { select: { doctor_id: true } },
        },
    });

    if (consultation === null) {
        throw new HttpError(404, "CONSULTATION_NOT_FOUND", "Consultation was not found");
    }

    if (consultation.appointments.doctor_id !== doctorId) {
        throw new HttpError(403, "FORBIDDEN", "You are not the doctor for this consultation");
    }

    if (consultation.completed_at === null) {
        throw new HttpError(
            409,
            "CONSULTATION_NOT_COMPLETED",
            "Amendments can only be added to completed consultations",
        );
    }

    const amendment = await prisma.consultation_amendments.create({
        data: {
            consultation_id: consultationId,
            author_user_id: userId,
            text,
        },
    });

    return {
        id: amendment.id,
        consultation_id: amendment.consultation_id,
        author_user_id: amendment.author_user_id,
        author_name: doctorName,
        text: amendment.text,
        created_at: amendment.created_at.toISOString(),
    };
};
